/**
 * RV-site suitability scoring.
 *
 * site score = 25% access + 20% wetlands/flood + 20% year-round climate
 *            + 15% utilities + 20% price vs. comps
 * overall    = site score × legality factor
 *   legality factor = 0.35 + 0.65 × (county legality score / 100), so a parcel
 *   where you can only stay a few weeks a year can't outrank one where RV
 *   living is allowed, however cheap or dry it is.
 *
 * Deal-breakers (hidden from the main feed, shown under "Excluded"):
 *  - raw land in a county that only allows RVs in licensed parks
 *  - landlocked / no legal access
 *  - parcel mostly wetland
 */
import { climateCheck } from './climate.mjs';

export const WEIGHTS = { access: 0.25, environment: 0.2, climate: 0.2, utilities: 0.15, deal: 0.2 };
export const legalFactor = (legalScore) => 0.35 + 0.65 * (legalScore / 100);

const clamp = (x, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(x)));

export function legalCheck(listing, rule, rules, city = null) {
  if (!rule) {
    return { tier: 'unknown', label: 'Unknown county', score: 20, summary: 'County not found in the rule table.', requires: [], source: null, confidence: 'none', viaRvLot: false };
  }
  const tier = rules.tiers[rule.tier];
  const base = {
    tier: rule.tier,
    label: tier.label,
    score: tier.score,
    summary: rule.summary,
    requires: rule.requires || [],
    maxDaysPerYear: rule.maxDaysPerYear ?? null,
    source: rule.source,
    confidence: rule.confidence,
    viaRvLot: false,
  };
  if (city?.incorporated && listing.listingType !== 'rv-lot') {
    return {
      ...base,
      tier: 'unknown',
      label: `Inside ${city.name} city limits`,
      score: 20,
      summary: `This parcel is inside the incorporated limits of ${city.name}, so ${rule.name} County's RV rules don't apply — the city's zoning code does, and most Florida cities only allow RVs in parks. Check with the city planning office.`,
      requires: ['City zoning approval'],
      inCity: city.name,
    };
  }
  const place = `${listing.title} ${listing.address} ${listing.city ?? ''}`.toLowerCase();
  if (listing.listingType !== 'rv-lot' && rule.excludedAreas?.some((rx) => new RegExp(rx).test(place))) {
    return { ...base, tier: 'prohibited', label: rules.tiers.prohibited.label, score: 0, summary: `${rule.excludedAreasNote}. ${rule.summary}` };
  }
  if (listing.listingType === 'rv-lot') {
    return { ...base, score: Math.max(tier.score, rules.rvLotOverride.score), viaRvLot: true, label: 'RV-zoned lot', lotNote: rules.rvLotOverride.note };
  }
  return base;
}

export function accessCheck(signals, road) {
  const notes = [];
  if (signals.landlocked) return { status: 'landlocked', score: 0, notes: ['Listing says no legal/road access'] };
  let status = 'unknown';
  let score = 45;
  if (road?.status === 'frontage') { status = 'frontage'; score = 95; notes.push(`Public road on the parcel line${road.roadName ? ` (${road.roadName})` : ''}`); }
  else if (road?.status === 'near-public-road') { status = 'near-road'; score = 70; notes.push(`Public road ~${road.nearestPublicRoadM} m from the boundary — confirm frontage or a recorded easement`); }
  else if (road?.status === 'private-or-track-only') { status = 'private-only'; score = 35; notes.push('Only private roads or tracks touch the parcel — needs a recorded easement'); }
  else if (road?.status === 'no-road-found') { status = 'no-road-found'; score = 15; notes.push('No mapped road within ~250 m — possible landlocked parcel'); }
  if (signals.frontage) { score = Math.max(score, 90); status = status === 'unknown' || status === 'no-road-found' ? 'frontage-claimed' : status; notes.push('Listing states road frontage / deeded access'); }
  if (signals.easementOnly) { score = Math.min(score, 55); notes.push('Access is by easement — get the recorded easement before buying'); }
  if (signals.dirtRoad) { score -= 5; notes.push('Unpaved road — check it handles a large RV in the wet season'); }
  return { status, score: clamp(score), notes };
}

export function utilitiesCheck(signals, listingType) {
  let power = signals.power, water = signals.water, wastewater = signals.wastewater;
  if (listingType === 'rv-lot') {
    // RV-community lots almost always have pedestal hookups; only downgrade if text says otherwise.
    if (power === 'unknown') power = 'likely';
    if (water === 'unknown') water = 'likely';
    if (wastewater === 'unknown') wastewater = 'likely';
  }
  const pts = { yes: 1, likely: 0.75, nearby: 0.6, unknown: 0.2, no: 0 };
  const score = clamp(pts[power] * 40 + pts[water] * 30 + pts[wastewater] * 30);
  return { power, water, wastewater, score };
}

export function environmentCheck(signals, wet, flood) {
  const notes = [];
  let wetScore = 60;
  let wetStatus = wet?.status ?? 'unknown';
  if (wet) {
    wetScore = { none: 100, partial: 70, significant: 35, mostly: 5 }[wet.status] ?? 60;
    if (wet.status !== 'none' && wet.pct != null) notes.push(`~${wet.pct}% of parcel mapped as wetland/water (NWI)`);
  } else if (signals.noWetlandsClaim) { wetScore = 80; wetStatus = 'claimed-none'; }
  else if (signals.wetlandsMentioned) { wetScore = 40; wetStatus = 'mentioned'; notes.push('Listing mentions wetlands — get a survey or wetland delineation'); }

  let floodScore = 70;
  const zone = flood?.zone ?? 'unknown';
  if (flood) {
    floodScore = { X: 100, X500: 85, D: 65, A99: 60, AR: 60, A: 40, AE: 40, AH: 45, AO: 45, V: 5, VE: 5, unmapped: 70 }[zone] ?? 70;
    if (['A', 'AE', 'AH', 'AO', 'V', 'VE'].includes(zone)) notes.push(`FEMA flood zone ${zone}${flood.sfhaPct != null ? ` on ~${flood.sfhaPct}% of parcel` : ''} — many counties restrict RVs here`);
  } else if (signals.dryClaim) floodScore = 85;
  else if (signals.floodMentioned) { floodScore = 45; notes.push('Listing mentions a flood zone'); }

  return { wetlands: { status: wetStatus, pct: wet?.pct ?? null, types: wet?.types ?? [] }, flood: { zone, sfhaPct: flood?.sfhaPct ?? null }, score: clamp(wetScore * 0.55 + floodScore * 0.45), notes };
}

export function dealCheck(listing, comps) {
  const { pricePerAcre } = listing;
  const median = listing.listingType === 'rv-lot' ? comps.rvLotMedianPrice : comps.medianPpaFor(listing);
  if (!median) return { median: null, deltaPct: null, score: 50 };
  const value = listing.listingType === 'rv-lot' ? listing.price : pricePerAcre;
  const deltaPct = Math.round(((value - median) / median) * 100);
  return { median: Math.round(median), basis: listing.listingType === 'rv-lot' ? 'per-lot' : 'per-acre', deltaPct, score: clamp(55 - deltaPct * 0.6) };
}

function median(nums) {
  const a = nums.filter((n) => Number.isFinite(n) && n > 0).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/**
 * Comparable medians from the current pool. Price per acre falls sharply with
 * size, so raw land is compared within the same county and size band, then
 * the same size band statewide.
 */
export function buildComps(listings) {
  const band = (ac) => (ac < 1 ? 'xs' : ac < 5 ? 's' : ac < 20 ? 'm' : 'l');
  const raw = listings.filter((l) => l.listingType === 'raw-land' && l.acres > 0);
  const byCountyBand = new Map();
  const byBand = new Map();
  for (const l of raw) {
    const k = `${l.countyFips}:${band(l.acres)}`;
    (byCountyBand.get(k) || byCountyBand.set(k, []).get(k)).push(l.pricePerAcre);
    (byBand.get(band(l.acres)) || byBand.set(band(l.acres), []).get(band(l.acres))).push(l.pricePerAcre);
  }
  return {
    rvLotMedianPrice: median(listings.filter((l) => l.listingType === 'rv-lot').map((l) => l.price)),
    medianPpaFor(l) {
      const local = byCountyBand.get(`${l.countyFips}:${band(l.acres)}`) || [];
      if (local.length >= 3) return median(local);
      return median(byBand.get(band(l.acres)) || []);
    },
  };
}

export function rankLabel(overall) {
  if (overall >= 80) return 'Top pick';
  if (overall >= 65) return 'Strong';
  if (overall >= 50) return 'Worth a look';
  return 'Long shot';
}

/** Scores one normalised listing. `site` is the cached map-check result (may be null). */
export function scoreListing(listing, { rule, rules, comps, signals, site }) {
  const legal = legalCheck(listing, rule, rules, site?.city);
  const access = accessCheck(signals, site?.road);
  const environment = environmentCheck(signals, site?.wetlands, site?.flood);
  const climate = climateCheck(listing.lat);
  const utilities = utilitiesCheck(signals, listing.listingType);
  const deal = dealCheck(listing, comps);

  const scores = {
    legal: legal.score,
    access: access.score,
    environment: environment.score,
    climate: climate.score,
    utilities: utilities.score,
    deal: deal.score,
  };
  const siteScore = Object.entries(WEIGHTS).reduce((sum, [k, w]) => sum + scores[k] * w, 0);
  let overall = clamp(siteScore * legalFactor(legal.score));

  const dealBreakers = [];
  if (legal.tier === 'prohibited' && !legal.viaRvLot) dealBreakers.push('County allows RV living only in licensed parks');
  if (access.status === 'landlocked') dealBreakers.push('No legal road access');
  if (environment.wetlands.status === 'mostly') dealBreakers.push('Parcel is mostly wetland');
  if (legal.inCity) dealBreakers.push(`Inside ${legal.inCity} city limits — check city RV rules`);
  if (signals.restrictions && !signals.noRestrictions) dealBreakers.push('Deed/HOA restrictions mentioned — check they allow RVs');

  const hardExclude = dealBreakers.some((d) => !d.startsWith('Deed/HOA') && !d.startsWith('Inside '));
  if (hardExclude) overall = Math.min(overall, 30);

  return {
    ...listing,
    checks: {
      legal,
      access,
      environment,
      climate,
      utilities,
      deal,
      parcelSource: site?.parcelSource ?? 'not-checked',
      parcelId: site?.parcelId ?? null,
      siteCheckedAt: site?.checkedAt ?? null,
    },
    scores: { overall, site: clamp(siteScore), ...scores },
    rank: hardExclude ? 'Excluded' : rankLabel(overall),
    dealBreakers,
    excluded: hardExclude,
  };
}

export function isUnderContract(status) {
  return /pending|contingent|under[_ ]contract|sold|off[_ ]market/i.test(String(status || ''));
}
