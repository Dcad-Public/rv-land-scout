/**
 * Map-based site checks, all from free public services (no keys):
 *  - Parcel outline: Florida statewide parcels (FDOR via FL Dept. of Agriculture GIS)
 *  - Road access:    US Census TIGER roads (fallback: OpenStreetMap Overpass)
 *  - Wetlands:       USFWS National Wetlands Inventory
 *  - Flood zone:     FEMA National Flood Hazard Layer
 *
 * Every check fails soft: if a service is down the field is "unknown" and
 * scoring treats it as uncertain rather than good or bad.
 */
import {
  boundaryToLineMeters,
  esriRingsToGeometry,
  geometryBbox,
  pointInGeometry,
  sampleGrid,
  squareParcel,
} from './geo.mjs';

const UA = 'rv-land-scout/1.0 (+https://github.com/; open-source land screening)';

export const ENDPOINTS = {
  parcels: 'https://gis.fdacs.gov/mapping/rest/services/GIO_Parcels_for_OAWP_Optimized/FeatureServer/0/query',
  tigerRoads: 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Transportation_LargeScale/MapServer',
  tigerPlaces: 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer',
  overpass: 'https://overpass-api.de/api/interpreter',
  overpassMirrors: ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'],
  wetlands: 'https://fwspublicservices.wim.usgs.gov/wetlandsmapservice/rest/services/Wetlands/MapServer/0/query',
  flood: 'https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28/query',
};

async function getJson(url, { method = 'GET', body, timeoutMs = 25000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      body,
      signal: ctrl.signal,
      headers: { 'User-Agent': UA, ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function envelope(geometry, padDeg = 0) {
  const b = geometryBbox(geometry);
  return `${b.xmin - padDeg},${b.ymin - padDeg},${b.xmax + padDeg},${b.ymax + padDeg}`;
}

function arcgisQueryUrl(base, params) {
  const q = new URLSearchParams({
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
    outSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    f: 'json',
    ...params,
  });
  return `${base}?${q}`;
}

/** Real parcel outline from the statewide parcel layer, or null. */
export async function fetchParcel(lat, lng) {
  const url = arcgisQueryUrl(ENDPOINTS.parcels, {
    geometry: `${lng},${lat}`,
    geometryType: 'esriGeometryPoint',
    outFields: 'PARCEL_ID',
    returnGeometry: 'true',
  });
  const json = await getJson(url);
  const feat = json?.features?.[0];
  const geometry = esriRingsToGeometry(feat?.geometry?.rings);
  if (!geometry) return null;
  return { parcelId: feat.attributes?.PARCEL_ID ?? null, geometry };
}

const ROAD_TYPES = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|track|road';
const PUBLIC_ROADS = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'road']);

/**
 * Road access from OpenStreetMap. "frontage" = a public road within ~25 m of
 * the parcel boundary; "nearby-private" = only tracks/service/private ways.
 */
export async function checkRoadAccessOsm(geometry) {
  const b = geometryBbox(geometry);
  const pad = 0.0025; // ~250 m
  const query = `[out:json][timeout:25];way["highway"~"^(${ROAD_TYPES})$"](${b.ymin - pad},${b.xmin - pad},${b.ymax + pad},${b.xmax + pad});out tags geom 80;`;
  // The public Overpass servers are often busy (502/timeouts), so try each mirror, twice.
  let json = null;
  let lastErr = null;
  for (let attempt = 0; attempt < 1 && !json; attempt++) {
    for (const url of ENDPOINTS.overpassMirrors) {
      try {
        json = await getJson(url, { method: 'POST', body: `data=${encodeURIComponent(query)}`, timeoutMs: 20000 });
        break;
      } catch (e) {
        lastErr = e;
      }
    }
  }
  if (!json) throw lastErr || new Error('all Overpass mirrors failed');
  let nearestPublic = Infinity;
  let nearestAny = Infinity;
  let nearestName = null;
  let nearestType = null;
  for (const el of json?.elements || []) {
    if (!Array.isArray(el.geometry) || el.geometry.length < 2) continue;
    const line = el.geometry.map((g) => [g.lon, g.lat]);
    const d = boundaryToLineMeters(geometry, line);
    const hw = el.tags?.highway;
    const access = el.tags?.access;
    const isPrivate = access === 'private' || access === 'no';
    const isPublic = !isPrivate && (PUBLIC_ROADS.has(hw) || (hw === 'service' && access === 'yes'));
    if (d < nearestAny) nearestAny = d;
    if (isPublic && d < nearestPublic) {
      nearestPublic = d;
      nearestName = el.tags?.name || el.tags?.ref || null;
      nearestType = hw;
    }
  }
  const round = (x) => (Number.isFinite(x) ? Math.round(x) : null);
  let status = 'no-road-found';
  if (nearestPublic <= 25) status = 'frontage';
  else if (nearestPublic <= 120) status = 'near-public-road';
  else if (nearestAny <= 25) status = 'private-or-track-only';
  return { status, nearestPublicRoadM: round(nearestPublic), nearestAnyRoadM: round(nearestAny), roadName: nearestName, roadType: nearestType };
}

/** Share of the parcel covered by any NWI wetland or deepwater polygon. */
export async function checkWetlands(geometry) {
  const url = arcgisQueryUrl(ENDPOINTS.wetlands, {
    geometry: envelope(geometry),
    outFields: 'WETLAND_TYPE,ATTRIBUTE',
    returnGeometry: 'true',
    resultRecordCount: '200',
  });
  const json = await getJson(url);
  const polys = (json?.features || [])
    .map((f) => ({ type: f.attributes?.WETLAND_TYPE || f.attributes?.ATTRIBUTE || 'Wetland', geom: esriRingsToGeometry(f.geometry?.rings) }))
    .filter((p) => p.geom);
  const grid = sampleGrid(geometry, 9);
  if (!grid.length) return { status: 'unknown', pct: null, types: [] };
  const types = new Set();
  let hits = 0;
  for (const pt of grid) {
    const hit = polys.find((p) => pointInGeometry(pt, p.geom));
    if (hit) {
      hits++;
      types.add(hit.type);
    }
  }
  const pct = Math.round((hits / grid.length) * 100);
  const status = pct === 0 ? 'none' : pct < 35 ? 'partial' : pct < 75 ? 'significant' : 'mostly';
  return { status, pct, types: [...types].slice(0, 4) };
}

const ZONE_RISK = { V: 4, VE: 4, A: 3, AE: 3, AH: 3, AO: 3, A99: 2, AR: 2, X500: 1, X: 0, D: 1 };

/** Worst FEMA flood zone on the parcel and the share inside the 1% (100-yr) floodplain. */
export async function checkFlood(geometry) {
  const url = arcgisQueryUrl(ENDPOINTS.flood, {
    geometry: envelope(geometry),
    outFields: 'FLD_ZONE,ZONE_SUBTY,SFHA_TF',
    returnGeometry: 'true',
    resultRecordCount: '100',
  });
  const json = await getJson(url);
  const polys = (json?.features || [])
    .map((f) => {
      const a = f.attributes || {};
      let zone = String(a.FLD_ZONE || '').toUpperCase();
      if (zone === 'X' && /0\.2/.test(String(a.ZONE_SUBTY || ''))) zone = 'X500';
      return { zone, sfha: a.SFHA_TF === 'T', geom: esriRingsToGeometry(f.geometry?.rings) };
    })
    .filter((p) => p.geom && p.zone);
  if (!polys.length) return { zone: 'unmapped', sfhaPct: null };
  const grid = sampleGrid(geometry, 9);
  let worst = null;
  let sfhaHits = 0;
  for (const pt of grid) {
    const hit = polys.find((p) => pointInGeometry(pt, p.geom));
    if (!hit) continue;
    if (hit.sfha) sfhaHits++;
    if (!worst || (ZONE_RISK[hit.zone] ?? 1) > (ZONE_RISK[worst] ?? 1)) worst = hit.zone;
  }
  return { zone: worst || 'unmapped', sfhaPct: grid.length ? Math.round((sfhaHits / grid.length) * 100) : null };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Census MTFCC road classes. S1740 private road, S1500 4WD trail, S1730 alley, S1780 parking lot are not public access.
const TIGER_PUBLIC = new Set(['S1100', 'S1200', 'S1400', 'S1640']);

/** Road access from US Census TIGER roads (primary, secondary and local layers). */
export async function checkRoadAccessTiger(geometry) {
  const pad = 0.0025; // ~250 m
  const b = geometryBbox(geometry);
  const env = `${b.xmin - pad},${b.ymin - pad},${b.xmax + pad},${b.ymax + pad}`;
  let nearestPublic = Infinity;
  let nearestAny = Infinity;
  let nearestName = null;
  let nearestType = null;
  for (const layer of [0, 1, 2]) {
    const url = arcgisQueryUrl(`${ENDPOINTS.tigerRoads}/${layer}/query`, {
      geometry: env,
      outFields: 'BASENAME,NAME,MTFCC',
      returnGeometry: 'true',
      resultRecordCount: '200',
    });
    const json = await getJson(url);
    if (json?.error) throw new Error(`TIGER layer ${layer}: ${json.error.message || 'error'}`);
    for (const f of json?.features || []) {
      const mtfcc = f.attributes?.MTFCC;
      for (const path of f.geometry?.paths || []) {
        if (path.length < 2) continue;
        const d = boundaryToLineMeters(geometry, path);
        if (d < nearestAny) nearestAny = d;
        if (TIGER_PUBLIC.has(mtfcc) && d < nearestPublic) {
          nearestPublic = d;
          nearestName = f.attributes?.NAME || f.attributes?.BASENAME || null;
          nearestType = mtfcc;
        }
      }
    }
  }
  const round = (x) => (Number.isFinite(x) ? Math.round(x) : null);
  // TIGER centrelines are drawn in the middle of the road, so allow ~15 m of right-of-way.
  let status = 'no-road-found';
  if (nearestPublic <= 35) status = 'frontage';
  else if (nearestPublic <= 130) status = 'near-public-road';
  else if (nearestAny <= 35) status = 'private-or-track-only';
  return { status, nearestPublicRoadM: round(nearestPublic), nearestAnyRoadM: round(nearestAny), roadName: nearestName, roadType: nearestType, source: 'census-tiger' };
}

/** Census TIGER first; OpenStreetMap only if TIGER is unavailable. */
export async function checkRoadAccess(geometry) {
  try {
    return await checkRoadAccessTiger(geometry);
  } catch (tigerErr) {
    try {
      return { ...(await checkRoadAccessOsm(geometry)), source: 'openstreetmap' };
    } catch {
      throw tigerErr;
    }
  }
}

let placesLayerId = null;

/**
 * Incorporated city/town containing the point, or null when it's in
 * unincorporated county land. County RV rules apply only outside city limits.
 * The layer id is looked up by name so a Census re-numbering doesn't break it.
 */
export async function checkCityLimits(lat, lng) {
  if (placesLayerId == null) {
    const meta = await getJson(`${ENDPOINTS.tigerPlaces}?f=json`);
    const layer = (meta?.layers || []).find((l) => /^incorporated places$/i.test(String(l.name).trim()));
    if (!layer) throw new Error('Incorporated Places layer not found');
    placesLayerId = layer.id;
  }
  const url = arcgisQueryUrl(`${ENDPOINTS.tigerPlaces}/${placesLayerId}/query`, {
    geometry: `${lng},${lat}`,
    geometryType: 'esriGeometryPoint',
    outFields: 'NAME,BASENAME',
    returnGeometry: 'false',
  });
  const json = await getJson(url);
  if (json?.error) throw new Error(json.error.message || 'places query error');
  const f = json?.features?.[0];
  const raw = f ? String(f.attributes?.BASENAME || f.attributes?.NAME || 'a city') : null;
  return { incorporated: Boolean(f), name: raw ? raw.replace(/ (city|town|village)$/i, '') : null };
}

/** Runs every map check for one listing. */
const failures = { parcel: 0, road: 0, wetlands: 0, flood: 0, city: 0 };
const BREAKER = 4; // after 4 failures in a row, skip that service for the rest of the run

export async function runSiteChecks(listing, { delayMs = 1200 } = {}) {
  const out = { checkedAt: new Date().toISOString(), parcelSource: 'approximate', errors: [] };
  let geometry = squareParcel(listing.lat, listing.lng, listing.acres || 1);
  if (failures.parcel >= BREAKER) out.errors.push('parcel: skipped (service down this run)');
  else try {
    const parcel = await fetchParcel(listing.lat, listing.lng);
    if (parcel && pointInGeometry([listing.lng, listing.lat], parcel.geometry)) {
      geometry = parcel.geometry;
      out.parcelSource = 'county-parcel';
      out.parcelId = parcel.parcelId;
    }
    failures.parcel = 0;
  } catch (e) {
    failures.parcel++;
    out.errors.push(`parcel: ${e.message}`);
  }
  const checks = [
    ['city', () => checkCityLimits(listing.lat, listing.lng)],
    ['road', checkRoadAccess],
    ['wetlands', checkWetlands],
    ['flood', checkFlood],
  ];
  for (const [key, fn] of checks) {
    if (failures[key] >= BREAKER) {
      out.errors.push(`${key}: skipped (service down this run)`);
      out[key] = null;
      continue;
    }
    try {
      out[key] = await fn(geometry);
      failures[key] = 0;
    } catch (e) {
      failures[key]++;
      out.errors.push(`${key}: ${e.message}`);
      out[key] = null;
    }
    await sleep(delayMs);
  }
  return out;
}

export function resetBreakers() {
  for (const k of Object.keys(failures)) failures[k] = 0;
}

export function resetPlacesCache() {
  placesLayerId = null;
}
