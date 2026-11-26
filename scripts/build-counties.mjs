/**
 * Builds data/fl-counties.geojson (Florida county outlines + centroids)
 * from the US Census-derived `us-atlas` package. Runs automatically before
 * sync/build when the file is missing: `npm run counties`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const OUT = path.join(process.cwd(), 'data/fl-counties.geojson');
if (fs.existsSync(OUT) && !process.argv.includes('--force')) process.exit(0);

const { feature } = await import('topojson-client');
const topo = require('us-atlas/counties-10m.json');
const fl = feature(topo, topo.objects.counties).features.filter((f) => String(f.id).startsWith('12'));
const round = (c) => (Array.isArray(c[0]) ? c.map(round) : [Math.round(c[0] * 1e4) / 1e4, Math.round(c[1] * 1e4) / 1e4]);

function centroid(geom) {
  let A = 0, cx = 0, cy = 0;
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  for (const p of polys) {
    const r = p[0];
    for (let i = 0; i < r.length - 1; i++) {
      const [x0, y0] = r[i], [x1, y1] = r[i + 1];
      const a = x0 * y1 - x1 * y0;
      A += a; cx += (x0 + x1) * a; cy += (y0 + y1) * a;
    }
  }
  A /= 2;
  return [Math.round((cx / (6 * A)) * 1e4) / 1e4, Math.round((cy / (6 * A)) * 1e4) / 1e4];
}

const out = {
  type: 'FeatureCollection',
  features: fl.map((f) => ({
    type: 'Feature',
    id: String(f.id),
    properties: { fips: String(f.id), name: f.properties.name, centroid: centroid(f.geometry) },
    geometry: { type: f.geometry.type, coordinates: round(f.geometry.coordinates) },
  })),
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out));
console.log(`[counties] wrote ${out.features.length} Florida counties`);
