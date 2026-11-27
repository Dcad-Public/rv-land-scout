import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readSignals } from '../lib/signals.mjs';
import { findCounty, esriRingsToGeometry, pointInGeometry, squareParcel, boundaryToLineMeters } from '../lib/geo.mjs';
import { climateCheck } from '../lib/climate.mjs';
import { accessCheck, legalFactor, scoreListing, buildComps } from '../lib/scoring.mjs';
import { loadCountyRules } from '../lib/geo.mjs';

test('county lookup by point', () => {
  assert.equal(findCounty(28.54, -81.38).name, 'Orange'); // Orlando
  assert.equal(findCounty(30.12, -83.58).name, 'Taylor'); // Perry
  assert.equal(findCounty(29.65, -82.32).name, 'Alachua'); // Gainesville
  assert.equal(findCounty(27.95, -81.6).name, 'Polk');
  assert.equal(findCounty(40.7, -74.0), null); // New York
});

test('every county has a rule', () => {
  const rules = loadCountyRules();
  assert.equal(rules.counties.length, 67);
  for (const c of rules.counties) assert.ok(rules.tiers[c.tier], `${c.name} has unknown tier ${c.tier}`);
});

test('text signals', () => {
  const s = readSignals('Landlocked parcel with no road access. Power available at the road.');
  assert.equal(s.landlocked, true);
  assert.equal(s.power, 'nearby');
  assert.equal(readSignals('Beautiful lot, as well as a pond. Well-maintained trails.').water, 'unknown');
  assert.equal(readSignals('Existing well and septic, 200 amp power pole').wastewater, 'yes');
  assert.equal(readSignals('Deeded RV lot with full hookups').rvLot, true);
  assert.equal(readSignals('Deeded RV lot with full hookups').power, 'yes');
  assert.equal(readSignals('No HOA and no deed restrictions').restrictions, false);
  assert.equal(readSignals('HOA approval required, no RVs').restrictions, true);
});

test('climate prefers central over north Florida', () => {
  assert.ok(climateCheck(28.5).score > climateCheck(30.6).score);
  assert.equal(climateCheck(26.5).freezeNightsEst, 0);
});

test('landlocked text overrides a mapped road', () => {
  const a = accessCheck(readSignals('landlocked'), { status: 'frontage', nearestPublicRoadM: 2 });
  assert.equal(a.status, 'landlocked');
  assert.equal(a.score, 0);
});

test('esri rings: holes are not counted as inside', () => {
  // outer clockwise square, inner counter-clockwise hole
  const outer = [[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]];
  const hole = [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]];
  const g = esriRingsToGeometry([outer, hole]);
  assert.equal(pointInGeometry([2, 2], g), true);
  assert.equal(pointInGeometry([5, 5], g), false);
});

test('road distance to parcel edge', () => {
  const g = squareParcel(29.5, -82.5, 1); // ~63.6 m square
  const roadAlongEdge = [[-82.51, 29.5 - 31.8 / 110540 - 0.00001], [-82.49, 29.5 - 31.8 / 110540 - 0.00001]];
  assert.ok(boundaryToLineMeters(g, roadAlongEdge) < 5);
});

test('legality multiplier keeps short-stay counties below allowed ones', () => {
  assert.equal(legalFactor(100), 1);
  assert.ok(legalFactor(30) < 0.6);
  const rules = loadCountyRules();
  const base = { id: 'x', lat: 29.5, lng: -83.2, price: 30000, acres: 5, pricePerAcre: 6000, listingType: 'raw-land', countyFips: '12029' };
  const signals = readSignals('paved road frontage, power on site, well and septic');
  const site = { road: { status: 'frontage' }, wetlands: { status: 'none', pct: 0 }, flood: { zone: 'X' } };
  const comps = buildComps([base]);
  const allowed = scoreListing(base, { rule: rules.counties.find((c) => c.name === 'Dixie'), rules, comps, signals, site });
  const short = scoreListing({ ...base, countyFips: '12075' }, { rule: rules.counties.find((c) => c.name === 'Levy'), rules, comps, signals, site });
  const banned = scoreListing({ ...base, countyFips: '12083' }, { rule: rules.counties.find((c) => c.name === 'Marion'), rules, comps, signals, site });
  assert.ok(allowed.scores.overall > short.scores.overall);
  assert.equal(banned.excluded, true);
  const lot = scoreListing({ ...base, listingType: 'rv-lot', acres: 0.1 }, { rule: rules.counties.find((c) => c.name === 'Marion'), rules, comps, signals, site });
  assert.equal(lot.excluded, false);
  assert.equal(lot.checks.legal.viaRvLot, true);
});

test('Gulf coastal RV-excluded area overrides the county tier', () => {
  const rules = loadCountyRules();
  const gulf = rules.counties.find((c) => c.name === 'Gulf');
  const base = { id: 'g', lat: 29.7, lng: -85.3, price: 90000, acres: 0.3, pricePerAcre: 300000, listingType: 'raw-land', countyFips: '12045', title: '123 Cape San Blas Rd', address: '123 Cape San Blas Rd, Port St Joe, FL', city: 'Port St Joe' };
  const r = scoreListing(base, { rule: gulf, rules, comps: buildComps([base]), signals: readSignals(''), site: null });
  assert.equal(r.checks.legal.tier, 'prohibited');
  assert.equal(r.excluded, true);
  const inland = scoreListing({ ...base, title: 'LOT 1 Old Bay City Rd', address: 'LOT 1 Old Bay City Rd, Wewahitchka, FL', city: 'Wewahitchka' }, { rule: gulf, rules, comps: buildComps([base]), signals: readSignals(''), site: null });
  assert.equal(inland.checks.legal.tier, 'allowed');
});

test('parcels inside city limits are flagged, not scored on county rules', () => {
  const rules = loadCountyRules();
  const gulf = rules.counties.find((c) => c.name === 'Gulf');
  const base = { id: 'w', lat: 30.11, lng: -85.2, price: 15000, acres: 0.2, pricePerAcre: 75000, listingType: 'raw-land', countyFips: '12045', title: 'LOT 4 Knollwood St', address: '', city: 'Wewahitchka' };
  const r = scoreListing(base, { rule: gulf, rules, comps: buildComps([base]), signals: readSignals(''), site: { city: { incorporated: true, name: 'Wewahitchka city' } } });
  assert.equal(r.checks.legal.inCity, 'Wewahitchka city');
  assert.ok(r.scores.overall < 60);
  assert.equal(r.excluded, false);
  assert.ok(r.dealBreakers.some((d) => d.includes('city limits')));
});
