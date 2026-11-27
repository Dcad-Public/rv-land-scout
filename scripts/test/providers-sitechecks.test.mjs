import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildZillowSearch, listingClient, normalizeZillow } from '../providers.mjs';
import { resetBreakers, resetPlacesCache, runSiteChecks } from '../lib/site-checks.mjs';

test('zillow search asks for lots/land', () => {
  assert.match(buildZillowSearch('zillow-com1.p.rapidapi.com', 'Taylor County, FL'), /home_type=LotsLand/);
  assert.match(buildZillowSearch('real-time-zillow-data.p.rapidapi.com', 'Taylor County, FL'), /home_type=LOTSLAND/);
});

test('zillow result normalises acres and urls', () => {
  const l = normalizeZillow({ zpid: 123, latitude: 30.1, longitude: -83.6, price: 25000, lotAreaValue: 5, lotAreaUnit: 'acres', detailUrl: '/homedetails/x/123_zpid/', address: 'CR 361, Perry, FL' }, 'Taylor');
  assert.equal(l.acres, 5);
  assert.equal(l.sourceUrl, 'https://www.zillow.com/homedetails/x/123_zpid/');
  const sq = normalizeZillow({ zpid: 9, latitude: 30.1, longitude: -83.6, price: 9000, lotAreaValue: 43560, lotAreaUnit: 'sqft' });
  assert.equal(sq.acres, 1);
  assert.equal(normalizeZillow({ zpid: 9, price: 9000 }), null);
});

test('site checks parse parcel, roads, wetlands and flood responses', async () => {
  const lat = 30.0, lng = -83.5;
  const d = 0.001; // ~100 m half-width parcel, clockwise (Esri outer ring)
  const parcelRing = [[lng - d, lat - d], [lng - d, lat + d], [lng + d, lat + d], [lng + d, lat - d], [lng - d, lat - d]];
  // wetland covering the east half of the parcel
  const wetRing = [[lng, lat - 2 * d], [lng, lat + 2 * d], [lng + 2 * d, lat + 2 * d], [lng + 2 * d, lat - 2 * d], [lng, lat - 2 * d]];
  const floodRing = [[lng - 5 * d, lat - 5 * d], [lng - 5 * d, lat + 5 * d], [lng + 5 * d, lat + 5 * d], [lng + 5 * d, lat - 5 * d], [lng - 5 * d, lat - 5 * d]];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    const body = u.includes('fdacs')
      ? { features: [{ attributes: { PARCEL_ID: 'P-1' }, geometry: { rings: [parcelRing] } }] }
      : u.includes('Places_CouSub') && u.includes('?f=json')
        ? { layers: [{ id: 0, name: 'Census Designated Places' }, { id: 4, name: 'Incorporated Places' }] }
      : u.includes('Places_CouSub')
        ? (assert.match(u, /MapServer\/4\/query/), { features: [{ attributes: { NAME: 'Wewahitchka city' } }] })
      : u.includes('tigerweb')
        ? (u.includes('/2/query') ? { features: [{ attributes: { NAME: 'CR 361', MTFCC: 'S1400' }, geometry: { paths: [[[lng - 0.01, lat - d - 0.0001], [lng + 0.01, lat - d - 0.0001]]] } }] } : { features: [] })
        : u.includes('wetlands')
          ? { features: [{ attributes: { WETLAND_TYPE: 'Freshwater Forested/Shrub Wetland' }, geometry: { rings: [wetRing] } }] }
          : { features: [{ attributes: { FLD_ZONE: 'X', ZONE_SUBTY: 'AREA OF MINIMAL FLOOD HAZARD', SFHA_TF: 'F' }, geometry: { rings: [floodRing] } }] };
    return { ok: true, json: async () => body };
  };
  resetBreakers();
  resetPlacesCache();
  try {
    const r = await runSiteChecks({ lat, lng, acres: 10 }, { delayMs: 0 });
    assert.equal(r.parcelSource, 'county-parcel');
    assert.equal(r.parcelId, 'P-1');
    assert.equal(r.road.status, 'frontage');
    assert.equal(r.road.roadName, 'CR 361');
    assert.equal(r.road.source, 'census-tiger');
    assert.equal(r.wetlands.status, 'significant');
    assert.ok(r.wetlands.pct > 35 && r.wetlands.pct < 65, `pct ${r.wetlands.pct}`);
    assert.equal(r.flood.zone, 'X');
    assert.deepEqual(r.city, { incorporated: true, name: 'Wewahitchka' });
    assert.deepEqual(r.errors, []);
  } finally {
    globalThis.fetch = real;
  }
});

test('site checks fail soft when services are down', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
  resetBreakers();
  try {
    const r = await runSiteChecks({ lat: 30, lng: -83.5, acres: 2 }, { delayMs: 0 });
    assert.equal(r.parcelSource, 'approximate');
    assert.equal(r.road, null);
    assert.equal(r.errors.length, 5);
  } finally {
    globalThis.fetch = real;
  }
});

test('openwebninja client searches lots/land with the x-api-key header', async () => {
  const c = listingClient({ OPENWEBNINJA_API_KEY: 'k' });
  assert.equal(c.name, 'openwebninja');
  assert.equal(c.batch, 2);
  assert.equal(c.detailLimit, 1);
  const real = globalThis.fetch;
  let seen;
  globalThis.fetch = async (url, opts) => { seen = { url: String(url), headers: opts.headers }; return { ok: true, json: async () => ({ status: 'OK', data: [] }) }; };
  try {
    await c.search('Taylor');
    assert.match(seen.url, /^https:\/\/api\.openwebninja\.com\/realtime-real-estate-data\/zillow\/search\?/);
    assert.match(seen.url, /home_type=LOTSLAND/);
    assert.match(seen.url, /location=Taylor\+County%2C\+FL/);
    assert.equal(seen.headers['x-api-key'], 'k');
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(listingClient({}), null);
});

test('normaliser handles formatted prices and nested homeInfo', () => {
  const l = normalizeZillow({ zpid: 5, price: '$24,900', hdpData: { homeInfo: { latitude: 30.1, longitude: -83.6 } }, lotAreaValue: 2.5, lotAreaUnit: 'acres' });
  assert.equal(l.price, 24900);
  assert.equal(l.lat, 30.1);
});

test('a service that keeps failing is skipped for the rest of the run', async () => {
  resetBreakers();
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return { ok: false, status: 502, json: async () => ({}) }; };
  try {
    for (let i = 0; i < 6; i++) await runSiteChecks({ lat: 30, lng: -83.5, acres: 2 }, { delayMs: 0 });
    const before = calls;
    const r = await runSiteChecks({ lat: 30, lng: -83.5, acres: 2 }, { delayMs: 0 });
    assert.equal(calls, before);
    assert.ok(r.errors.every((e) => e.includes('skipped')));
  } finally {
    globalThis.fetch = real;
    resetBreakers();
  }
});
