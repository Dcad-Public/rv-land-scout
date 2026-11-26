/**
 * Small geometry helpers: county lookup by point, point-in-polygon,
 * distances, and parcel sampling grids. No dependencies.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(HERE, '../../data');

let countiesCache = null;
export function loadCounties() {
  if (!countiesCache) {
    countiesCache = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'fl-counties.geojson'), 'utf8'));
  }
  return countiesCache;
}

let rulesCache = null;
export function loadCountyRules() {
  if (!rulesCache) {
    rulesCache = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'county-rules.json'), 'utf8'));
  }
  return rulesCache;
}

/** Ray-casting test for a [lng, lat] point against one ring. */
function pointInRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-15) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Polygon = array of rings (first is outer, rest are holes). */
export function pointInPolygon(pt, polygon) {
  if (!polygon.length || !pointInRing(pt, polygon[0])) return false;
  for (let k = 1; k < polygon.length; k++) if (pointInRing(pt, polygon[k])) return false;
  return true;
}

export function pointInGeometry(pt, geometry) {
  if (!geometry) return false;
  if (geometry.type === 'Polygon') return pointInPolygon(pt, geometry.coordinates);
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.some((p) => pointInPolygon(pt, p));
  return false;
}

export function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/**
 * Find the Florida county containing a point. Falls back to the nearest
 * county centroid (flagged `approximate`) for points just offshore or on a
 * boundary simplification gap.
 */
export function findCounty(lat, lng) {
  const fc = loadCounties();
  const pt = [lng, lat];
  for (const f of fc.features) {
    if (pointInGeometry(pt, f.geometry)) {
      return { fips: f.properties.fips, name: f.properties.name, approximate: false };
    }
  }
  let best = null;
  for (const f of fc.features) {
    const [clng, clat] = f.properties.centroid;
    const d = haversineMeters(lat, lng, clat, clng);
    if (!best || d < best.d) best = { d, f };
  }
  if (!best || best.d > 80000) return null;
  return { fips: best.f.properties.fips, name: best.f.properties.name, approximate: true };
}

export function findCountyByName(name) {
  if (!name) return null;
  const clean = String(name).toLowerCase().replace(/county/g, '').replace(/[^a-z]/g, '');
  const f = loadCounties().features.find(
    (c) => c.properties.name.toLowerCase().replace(/[^a-z]/g, '') === clean
  );
  return f ? { fips: f.properties.fips, name: f.properties.name, approximate: false } : null;
}

/** Approximate a parcel as a square of the given acreage centred on the point. */
export function squareParcel(lat, lng, acres) {
  const sideM = Math.sqrt(Math.max(acres, 0.05) * 4046.86);
  const half = sideM / 2;
  const dLat = half / 111320;
  const dLng = half / (111320 * Math.cos((lat * Math.PI) / 180));
  const ring = [
    [lng - dLng, lat - dLat],
    [lng + dLng, lat - dLat],
    [lng + dLng, lat + dLat],
    [lng - dLng, lat + dLat],
    [lng - dLng, lat - dLat],
  ];
  return { type: 'Polygon', coordinates: [ring] };
}

export function geometryBbox(geometry) {
  let xmin = Infinity, ymin = Infinity, xmax = -Infinity, ymax = -Infinity;
  const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  for (const poly of polys) for (const [x, y] of poly[0]) {
    if (x < xmin) xmin = x;
    if (y < ymin) ymin = y;
    if (x > xmax) xmax = x;
    if (y > ymax) ymax = y;
  }
  return { xmin, ymin, xmax, ymax };
}

/** Evenly spaced sample points that fall inside the parcel geometry. */
export function sampleGrid(geometry, n = 7) {
  const { xmin, ymin, xmax, ymax } = geometryBbox(geometry);
  const pts = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const p = [xmin + ((i + 0.5) / n) * (xmax - xmin), ymin + ((j + 0.5) / n) * (ymax - ymin)];
      if (pointInGeometry(p, geometry)) pts.push(p);
    }
  }
  return pts;
}

/** Distance in metres from point p to segment a-b (all [lng, lat]), using a local flat projection. */
export function pointToSegmentMeters(p, a, b) {
  const kx = 111320 * Math.cos((p[1] * Math.PI) / 180);
  const ky = 110540;
  const ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * ky;
  const bx = (b[0] - p[0]) * kx, by = (b[1] - p[1]) * ky;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? -(ax * dx + ay * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx, cy = ay + t * dy;
  return Math.sqrt(cx * cx + cy * cy);
}

/** Minimum distance between a parcel boundary and a polyline (both [lng, lat] arrays). */
export function boundaryToLineMeters(geometry, line) {
  const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  let best = Infinity;
  for (const poly of polys) {
    const ring = poly[0];
    for (const v of ring) {
      for (let k = 0; k < line.length - 1; k++) best = Math.min(best, pointToSegmentMeters(v, line[k], line[k + 1]));
    }
    for (const v of line) {
      for (let k = 0; k < ring.length - 1; k++) best = Math.min(best, pointToSegmentMeters(v, ring[k], ring[k + 1]));
    }
  }
  return best;
}

function signedArea(ring) {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return a / 2;
}

/**
 * Converts Esri JSON polygon rings to GeoJSON. Esri outer rings are clockwise
 * (negative signed area); counter-clockwise rings are holes in the preceding outer ring.
 */
export function esriRingsToGeometry(rings) {
  if (!Array.isArray(rings) || !rings.length) return null;
  const polys = [];
  for (const ring of rings) {
    if (signedArea(ring) <= 0 || !polys.length) polys.push([ring]);
    else polys[polys.length - 1].push(ring);
  }
  return { type: 'MultiPolygon', coordinates: polys };
}
