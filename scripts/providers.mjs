/**
 * Listing providers
 *
 * 1. rapidapi-zillow — Zillow "Lots/Land" search through RapidAPI
 *    (ZILLOW_API_KEY + ZILLOW_API_HOST, e.g. zillow-com1.p.rapidapi.com).
 *    Searches a few counties per run and rotates through the list daily so a
 *    free tier lasts the month.
 * 2. watchlist       — data/watchlist.json: parcels you add by hand from any
 *    site (LandWatch, Land.com, Facebook, county tax-deed sales, etc.).
 * 3. sample          — clearly labelled sample parcels so the site works
 *    before any key is set. Never mixed with live data.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { findCounty, loadCounties, loadCountyRules, pointInGeometry } from './lib/geo.mjs';

const ROOT = process.cwd();

async function readJson(rel, fallback) {
  try {
    return JSON.parse(await fs.readFile(path.join(ROOT, rel), 'utf8'));
  } catch {
    return fallback;
  }
}

/** Central-Florida counties with RV-zoned subdivisions/resorts where lots are sold. */
const RV_LOT_COUNTIES = ['Polk', 'Lake', 'Sumter', 'Highlands', 'Okeechobee', 'Glades', 'Osceola', 'Marion', 'Hernando', 'Citrus', 'Pasco', 'DeSoto', 'Hardee', 'Charlotte', 'Manatee', 'Levy', 'Putnam'];

export function searchCounties() {
  const env = process.env.SEARCH_COUNTIES;
  if (env) return env.split(';').map((s) => s.trim()).filter(Boolean);
  const rules = loadCountyRules();
  const friendly = rules.counties.filter((c) => c.tier !== 'prohibited').map((c) => c.name);
  return Array.from(new Set([...friendly, ...RV_LOT_COUNTIES]));
}

export function buildZillowSearch(host, location, page = 1) {
  const h = host.trim().toLowerCase();
  const loc = encodeURIComponent(location);
  if (h.includes('zillow56')) return `https://${h}/search?location=${loc}&status=forSale&isLotLand=true&page=${page}`;
  if (h.includes('real-time-zillow-data') || h.includes('real-time-real-estate-data')) {
    return `https://${h}/search?location=${loc}&home_status=FOR_SALE&home_type=LOTSLAND&sort=NEWEST&page=${page}`;
  }
  return `https://${h}/propertyExtendedSearch?location=${loc}&status_type=ForSale&home_type=LotsLand&sort=Newest&page=${page}`;
}

export function buildZillowDetail(host, zpid) {
  const h = host.trim().toLowerCase();
  if (h.includes('zillow56')) return `https://${h}/property?zpid=${zpid}`;
  if (h.includes('real-time')) return `https://${h}/property-details?zpid=${zpid}`;
  return `https://${h}/property?zpid=${zpid}`;
}

function extractArray(payload) {
  if (!payload || typeof payload !== 'object') return [];
  for (const c of [payload, payload.props, payload.results, payload.data, payload.data?.props, payload.data?.results]) {
    if (Array.isArray(c)) return c;
  }
  return [];
}

function lotAcres(p) {
  const v = Number(p.lotAreaValue ?? p.lotSize ?? p.lot_area_value ?? p.lotAreaSqFt ?? 0);
  if (!v) return 0;
  const unit = String(p.lotAreaUnit ?? p.lot_area_unit ?? 'sqft').toLowerCase();
  return Number((unit.includes('acre') ? v : v / 43560).toFixed(2));
}

export function normalizeZillow(p, countyHint) {
  const zpid = String(p.zpid ?? p.id ?? '');
  const home = p.hdpData?.homeInfo ?? {};
  const lat = Number(p.latitude ?? p.lat ?? p.latLong?.latitude ?? home.latitude);
  const lng = Number(p.longitude ?? p.lng ?? p.latLong?.longitude ?? home.longitude);
  const price = Number(p.unformattedPrice ?? home.price ?? (typeof p.price === 'number' ? p.price : String(p.price ?? '').replace(/[^0-9.]/g, '')) ?? p.listPrice ?? 0);
  if (!zpid || !Number.isFinite(lat) || !Number.isFinite(lng) || !price) return null;
  const detail = p.detailUrl || p.hdpUrl || p.url;
  const address = String(p.address ?? p.streetAddress ?? '').trim();
  return {
    id: `zillow-${zpid}`,
    source: 'zillow',
    sourceUrl: detail ? (String(detail).startsWith('http') ? detail : `https://www.zillow.com${detail}`) : `https://www.zillow.com/homedetails/${zpid}_zpid/`,
    title: address || `${lotAcres(p) || ''} ac lot`.trim(),
    address,
    city: p.city ?? null,
    zip: p.zipcode ?? p.zipCode ?? null,
    state: p.state ?? 'FL',
    countyHint,
    lat,
    lng,
    price,
    acres: lotAcres(p),
    description: String(p.description ?? p.statusText ?? ''),
    images: [p.imgSrc, ...(Array.isArray(p.carouselPhotos) ? p.carouselPhotos.map((c) => c?.url) : [])].filter((u) => typeof u === 'string' && u.startsWith('http')).slice(0, 5),
    daysOnMarket: Number(p.daysOnZillow ?? p.days_on_zillow ?? 0) || null,
    status: String(p.listingStatus ?? p.homeStatus ?? p.statusType ?? 'FOR_SALE'),
    isSample: false,
  };
}

async function getJson(url, headers) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export const OPENWEBNINJA_BASE = 'https://api.openwebninja.com/realtime-real-estate-data';

/** Builds the API client for whichever listing source is configured, or null. */
export function listingClient(env = process.env) {
  if (env.OPENWEBNINJA_API_KEY) {
    const headers = { 'x-api-key': env.OPENWEBNINJA_API_KEY };
    return {
      name: 'openwebninja',
      // Free tier is small: 2 county searches + 1 detail lookup a day ≈ 90 calls a month.
      batch: Number(env.ZILLOW_BATCH_SIZE || 2),
      detailLimit: Number(env.ZILLOW_DETAIL_LIMIT || 1),
      search: (county) =>
        getJson(`${OPENWEBNINJA_BASE}/zillow/search?${new URLSearchParams({ location: `${county} County, FL`, home_status: 'FOR_SALE', home_type: 'LOTSLAND', sort: 'NEWEST', page: '1' })}`, headers),
      detail: (zpid) => getJson(`${OPENWEBNINJA_BASE}/zillow/property-details?zpid=${encodeURIComponent(zpid)}`, headers),
    };
  }
  const key = env.ZILLOW_API_KEY;
  if (key && key !== 'your_rapidapi_key_here') {
    const host = (env.ZILLOW_API_HOST || 'zillow-com1.p.rapidapi.com').trim();
    const headers = { 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': host };
    return {
      name: 'rapidapi-zillow',
      batch: Number(env.ZILLOW_BATCH_SIZE || 3),
      detailLimit: Number(env.ZILLOW_DETAIL_LIMIT || 6),
      search: (county) => getJson(buildZillowSearch(host, `${county} County, FL`), headers),
      detail: (zpid) => getJson(buildZillowDetail(host, zpid), headers),
    };
  }
  return null;
}

function describeShape(payload) {
  if (!payload || typeof payload !== 'object') return typeof payload;
  const keys = Object.keys(payload).slice(0, 12).join(',');
  const first = extractArray(payload)[0];
  return `top-level keys [${keys}]${first ? `; first item keys [${Object.keys(first).slice(0, 25).join(',')}]` : ''}`;
}

async function fetchZillow(client, { dayIndex, knownIds }) {
  const batch = Math.max(1, client.batch);
  const detailLimit = Math.max(0, client.detailLimit);
  const counties = searchCounties();
  const start = (dayIndex * batch) % counties.length;
  const todays = Array.from({ length: Math.min(batch, counties.length) }, (_, i) => counties[(start + i) % counties.length]);

  const out = [];
  const searched = [];
  for (const county of todays) {
    try {
      const payload = await client.search(county);
      const raw = extractArray(payload);
      const items = raw.map((p) => normalizeZillow(p, county)).filter(Boolean);
      out.push(...items);
      searched.push(county);
      console.log(`[${client.name}] ${county}: ${items.length} lots/land`);
      if (items.length === 0) console.log(`[${client.name}] response shape: ${describeShape(payload)}`);
      else if (items.length < raw.length) console.log(`[${client.name}] skipped ${raw.length - items.length} results missing price/coordinates`);
    } catch (e) {
      console.warn(`[${client.name}] ${county} failed: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, 1100));
  }

  // Descriptions are only in the detail call — fetch them for a few new listings per run.
  let fetched = 0;
  for (const l of out) {
    if (fetched >= detailLimit || knownIds.has(l.id)) continue;
    try {
      const d = await client.detail(l.id.replace('zillow-', ''));
      const body = d?.data && !Array.isArray(d.data) ? d.data : d;
      if (body?.description) l.description = String(body.description);
      if (body?.county) l.countyHint = String(body.county).replace(/ county$/i, '');
      if (body?.homeStatus) l.status = body.homeStatus;
      fetched++;
    } catch (e) {
      console.warn(`[${client.name}] detail ${l.id} failed: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, 1100));
  }
  return { items: out, searchedCounties: searched };
}

async function fetchWatchlist() {
  const list = await readJson('data/watchlist.json', []);
  return list
    .filter((w) => w && Number.isFinite(Number(w.lat)) && Number.isFinite(Number(w.lng)) && Number(w.price) > 0)
    .map((w, i) => ({
      id: w.id || `watch-${i}-${Math.round(Number(w.lat) * 1e4)}-${Math.round(Number(w.lng) * 1e4)}`,
      source: w.source || 'watchlist',
      sourceUrl: w.url || null,
      title: w.title || `${w.acres} ac parcel`,
      address: w.address || '',
      city: w.city || null,
      zip: w.zip || null,
      state: 'FL',
      countyHint: w.county || null,
      lat: Number(w.lat),
      lng: Number(w.lng),
      price: Number(w.price),
      acres: Number(w.acres) || 0,
      description: w.description || '',
      images: Array.isArray(w.images) ? w.images : [],
      daysOnMarket: null,
      status: w.status || 'FOR_SALE',
      listingType: w.listingType,
      isSample: false,
    }));
}

/* ---------------- sample data (clearly labelled, deterministic) ---------------- */

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function randomPointIn(countyName, rand) {
  const f = loadCounties().features.find((c) => c.properties.name === countyName);
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  let xmin = 180, ymin = 90, xmax = -180, ymax = -90;
  for (const p of polys) for (const [x, y] of p[0]) { xmin = Math.min(xmin, x); ymin = Math.min(ymin, y); xmax = Math.max(xmax, x); ymax = Math.max(ymax, y); }
  for (let i = 0; i < 500; i++) {
    const pt = [xmin + rand() * (xmax - xmin), ymin + rand() * (ymax - ymin)];
    // keep a margin from the boundary so the county lookup is unambiguous
    const inner = [[0.01, 0], [-0.01, 0], [0, 0.01], [0, -0.01]].every(([dx, dy]) => pointInGeometry([pt[0] + dx, pt[1] + dy], f.geometry));
    if (inner) return { lat: Number(pt[1].toFixed(5)), lng: Number(pt[0].toFixed(5)) };
  }
  const [lng, lat] = f.properties.centroid;
  return { lat, lng };
}

const SAMPLE_SPECS = [
  // [county, type, acres, $/acre or lot price, traits]
  ['Taylor', 'raw-land', 5, 6200, 'frontage power well septic'],
  ['Taylor', 'raw-land', 10, 4300, 'frontage dirt powernear'],
  ['Taylor', 'raw-land', 2.5, 7800, 'frontage powernear'],
  ['Gulf', 'raw-land', 1.2, 21000, 'frontage power city'],
  ['Gulf', 'raw-land', 3, 14500, 'frontage powernear wetpartial'],
  ['Calhoun', 'raw-land', 4.6, 6800, 'frontage powernear dirt'],
  ['Calhoun', 'raw-land', 9.8, 4900, 'easement'],
  ['Madison', 'raw-land', 6, 5600, 'frontage powernear'],
  ['Suwannee', 'raw-land', 5, 8900, 'frontage power well septic'],
  ['Suwannee', 'raw-land', 2, 9900, 'frontage powernear floodA'],
  ['Alachua', 'raw-land', 10, 14800, 'frontage powernear ag'],
  ['Dixie', 'raw-land', 1.3, 9500, 'frontage power well septic'],
  ['Dixie', 'raw-land', 5, 5200, 'wetmostly'],
  ['Santa Rosa', 'raw-land', 5, 16500, 'frontage powernear ag'],
  ['Columbia', 'raw-land', 3.5, 11800, 'frontage power'],
  ['Gilchrist', 'raw-land', 4.2, 10900, 'frontage powernear'],
  ['Hernando', 'raw-land', 2.3, 21500, 'frontage power city'],
  ['Hernando', 'raw-land', 1.1, 26800, 'frontage powernear'],
  ['Walton', 'raw-land', 1.5, 31000, 'frontage power'],
  ['Washington', 'raw-land', 7, 6900, 'frontage dirt powernear'],
  ['Escambia', 'raw-land', 4, 13800, 'frontage powernear'],
  ['Jefferson', 'raw-land', 20, 4600, 'frontage dirt'],
  ['Holmes', 'raw-land', 5, 7400, 'frontage powernear'],
  ['Levy', 'raw-land', 1.25, 11000, 'frontage power'],
  ['Putnam', 'raw-land', 1.1, 9800, 'frontage powernear'],
  ['Union', 'raw-land', 5, 8100, 'frontage powernear'],
  ['Marion', 'raw-land', 1.0, 19000, 'frontage power'],
  ['Taylor', 'raw-land', 15, 2900, 'landlocked'],
  ['Polk', 'rv-lot', 0.12, 39000, 'rvlot full'],
  ['Polk', 'rv-lot', 0.15, 54000, 'rvlot full'],
  ['Polk', 'rv-lot', 0.1, 28500, 'rvlot full hoa'],
  ['Lake', 'rv-lot', 0.11, 62000, 'rvlot full'],
  ['Lake', 'rv-lot', 0.09, 48500, 'rvlot full'],
  ['Sumter', 'rv-lot', 0.1, 57000, 'rvlot full'],
  ['Highlands', 'rv-lot', 0.13, 33500, 'rvlot full'],
  ['Highlands', 'rv-lot', 0.18, 41000, 'rvlot full'],
  ['Okeechobee', 'rv-lot', 0.2, 36000, 'rvlot full'],
  ['Okeechobee', 'rv-lot', 0.14, 29900, 'rvlot full floodAE'],
  ['Glades', 'rv-lot', 0.16, 31500, 'rvlot full'],
  ['Osceola', 'rv-lot', 0.1, 69000, 'rvlot full'],
  ['Hernando', 'rv-lot', 0.12, 44000, 'rvlot full'],
  ['DeSoto', 'rv-lot', 0.17, 27500, 'rvlot full'],
  ['Citrus', 'rv-lot', 0.1, 38000, 'rvlot full'],
];

function sampleDescription(type, traits, acres, county) {
  const t = traits.split(' ');
  const parts = [];
  if (type === 'rv-lot') {
    parts.push(`SAMPLE LISTING — not a real property. Deeded RV lot in an RV resort community in ${county} County.`);
    if (t.includes('full')) parts.push('Concrete pad with full hookups: water, sewer and 50 amp electric.');
    if (t.includes('hoa')) parts.push('HOA dues apply; check the deed restrictions on stay length.');
    if (t.includes('floodAE')) parts.push('Lot sits in flood zone AE near the canal.');
  } else {
    parts.push(`SAMPLE LISTING — not a real property. ${acres} acres of ${t.includes('ag') ? 'agricultural-zoned pasture' : 'wooded land'} in ${county} County.`);
    if (t.includes('frontage')) parts.push(t.includes('dirt') ? '330 ft of frontage on a county-maintained limerock road.' : '250 ft of paved road frontage.');
    if (t.includes('easement')) parts.push('Access via an easement across the neighbouring tract.');
    if (t.includes('landlocked')) parts.push('Landlocked parcel — no road access. Priced accordingly.');
    if (t.includes('power')) parts.push('Power pole on site with 200 amp service.');
    if (t.includes('powernear')) parts.push('Power available at the road.');
    if (t.includes('well')) parts.push('Existing well and septic system in place.');
    if (t.includes('city')) parts.push('County water available at the road.');
    if (t.includes('wetmostly')) parts.push('Mostly cypress wetlands with a small upland area.');
    if (t.includes('wetpartial')) parts.push('A cypress pond covers the back corner.');
    if (t.includes('floodA')) parts.push('Rear of the property is in flood zone A near the creek.');
    if (!t.includes('wetmostly') && !t.includes('wetpartial')) parts.push('High and dry, no wetlands.');
  }
  return parts.join(' ');
}

function sampleSite(type, traits, acres) {
  const t = traits.split(' ');
  const road = t.includes('landlocked')
    ? { status: 'no-road-found', nearestPublicRoadM: null, nearestAnyRoadM: null }
    : t.includes('easement')
      ? { status: 'private-or-track-only', nearestPublicRoadM: 310, nearestAnyRoadM: 4 }
      : { status: 'frontage', nearestPublicRoadM: 3, nearestAnyRoadM: 3, roadType: t.includes('dirt') ? 'unclassified' : 'tertiary' };
  const wetlands = t.includes('wetmostly') ? { status: 'mostly', pct: 82, types: ['Freshwater Forested/Shrub Wetland'] }
    : t.includes('wetpartial') ? { status: 'partial', pct: 18, types: ['Freshwater Pond'] }
      : { status: 'none', pct: 0, types: [] };
  const flood = t.includes('floodAE') ? { zone: 'AE', sfhaPct: 100 } : t.includes('floodA') ? { zone: 'A', sfhaPct: 30 } : { zone: 'X', sfhaPct: 0 };
  return { checkedAt: null, parcelSource: 'sample', road, wetlands, flood, errors: [] };
}

export function generateSampleListings() {
  const rand = rng(20261126);
  return SAMPLE_SPECS.map(([county, type, acres, value, traits], i) => {
    const pt = randomPointIn(county, rand);
    const price = type === 'rv-lot' ? value : Math.round((value * acres) / 500) * 500;
    return {
      id: `sample-${String(i + 1).padStart(3, '0')}`,
      source: 'sample',
      sourceUrl: null,
      title: type === 'rv-lot' ? `Sample RV lot · ${county} County` : `Sample ${acres} ac tract · ${county} County`,
      address: '',
      city: null,
      zip: null,
      state: 'FL',
      countyHint: county,
      lat: pt.lat,
      lng: pt.lng,
      price,
      acres,
      description: sampleDescription(type, traits, acres, county),
      images: [],
      daysOnMarket: 3 + Math.floor(rand() * 120),
      status: 'FOR_SALE',
      isSample: true,
      sampleSite: sampleSite(type, traits, acres),
    };
  });
}

/** Resolve the county for a listing, preferring the point-in-polygon lookup. */
export function resolveCounty(listing) {
  return findCounty(listing.lat, listing.lng);
}

export async function fetchListings({ dayIndex = 0, knownIds = new Set() } = {}) {
  const watch = await fetchWatchlist();
  const client = listingClient();
  if (client) {
    const z = await fetchZillow(client, { dayIndex, knownIds });
    return { provider: client.name, items: [...z.items, ...watch], searchedCounties: z.searchedCounties };
  }
  if (watch.length) return { provider: 'watchlist', items: watch, searchedCounties: [] };
  return { provider: 'sample', items: generateSampleListings(), searchedCounties: [] };
}
