/**
 * Reads listing descriptions for land-specific signals: road access,
 * utilities, wetlands, RV-lot status and deed/HOA restrictions.
 * Text signals are combined with map checks in scoring; a negative
 * statement in the listing (e.g. "landlocked") always wins.
 */

const has = (text, patterns) => patterns.some((re) => re.test(text));

const RX = {
  landlocked: [/\bland[- ]?locked\b/, /\bno (legal |deeded |road )?access\b/, /\baccess (is )?not (guaranteed|available)\b/, /\bno road frontage\b/],
  easementOnly: [/\baccess (via|by|through) (an? )?(easement|private road|neighbou?r)/, /\bingress[\/ -]?egress easement\b/, /\beasement access\b/],
  frontage: [/\b(paved|county|state|maintained|public) road frontage\b/, /\bfrontage on\b/, /\bfronts? (on )?(a )?(paved|county|state|public)\b/, /\b\d{2,5} ?(ft|feet|')( of)? (road )?frontage\b/, /\bcounty[- ]maintained\b/, /\bpaved road\b/, /\bdeeded access\b/],
  dirtRoad: [/\b(dirt|limerock|lime rock|clay|unpaved|graded) road\b/],
  powerOnSite: [/\bpower (is )?(on (the )?(site|property|lot)|installed|pole on)\b/, /\belectric (is )?(on (the )?(site|property|lot)|installed)\b/, /\b(200|100|50|30) ?amp\b/, /\belectric service (installed|in place)\b/],
  powerNearby: [/\bpower (is )?(at|on|along|available (at|on)|near) (the )?road\b/, /\belectric (is )?(available|at the road|nearby)\b/, /\butilities (are )?(available|nearby|at the road)\b/, /\bpower available\b/],
  noPower: [/\bno (power|electric(ity)?)\b/, /\boff[- ]grid\b/],
  well: [/\b(existing|private|drilled|deep|shallow|water|irrigation) well\b/, /\bwell (and|&|\/) septic\b/, /\bwell on (the )?(property|site|lot)\b/, /\bwell water\b/, /\bwell (is )?(installed|in place)\b/],
  cityWater: [/\b(city|county|public|municipal) water\b/, /\bwater (is )?(available|at the road|hookup)\b/],
  septic: [/\bseptic\b(?! (not|is not) (permitted|allowed|approved))/],
  sewer: [/\b(city|county|public|municipal) sewer\b/, /\bsewer (hook ?up|available|connection)\b/],
  fullHookups: [/\bfull hook ?ups?\b/, /\b(water|w),? (sewer|s),? (and |& )?(electric|e)\b/, /\b50 ?amp\b.*\bsewer\b/],
  noSeptic: [/\bwill not perc\b/, /\bdoes not perc\b/, /\bseptic (is )?not (permitted|allowed|approved)\b/],
  wetlands: [/\bwetlands?\b/, /\bmarsh\b/, /\bswamp\b/, /\bcypress (head|dome|pond)\b/, /\bsubmerged\b/, /\bjurisdictional\b/],
  noWetlands: [/\bno wetlands\b/, /\bhigh (and|&) dry\b/, /\ball upland\b/, /\bwetlands? free\b/],
  floodRisk: [/\bflood ?zone (a|ae|ah|ao|v|ve)\b/, /\bfloodway\b/, /\bfloods\b/, /\bfloodplain\b/],
  dryLand: [/\bflood ?zone x\b/, /\bnot in (a )?flood ?zone\b/, /\bhigh ground\b/, /\bhigh (and|&) dry\b/],
  rvLot: [/\brv (lot|site|pad|resort|park lot|community|subdivision|campground)\b/, /\bmotor ?coach (resort|lot|site)\b/, /\b(deeded|owned|own your own) (rv )?(site|lot)\b/, /\bcamp(ground|site) lot\b/, /\brv[- ]zoned\b/, /\brv friendly\b/, /\brvs? (allowed|permitted|welcome)\b/],
  rvAllowedClaim: [/\brvs? (are )?(allowed|permitted|welcome)\b/, /\brv friendly\b/, /\blive in (your |an )?rv\b/, /\bno (deed )?restrictions\b/],
  restrictions: [/\bdeed restrict(ed|ions)\b(?! ?:? ?none)/, /\bno rvs?\b/, /\brvs? (are )?not (allowed|permitted)\b/, /\bno campers?\b/, /\bhoa\b/, /\bpoa\b/],
  noRestrictions: [/\bno (deed )?restrictions\b/, /\bunrestricted\b/, /\bno hoa\b/],
  pending: [/\bunder contract\b/, /\bpending\b/, /\bcontingent\b/],
};

/**
 * @param {string} rawText title + description
 * @returns {object} signal flags
 */
export function readSignals(rawText = '') {
  const t = ` ${String(rawText).toLowerCase().replace(/\s+/g, ' ')} `;
  const fullHookups = has(t, RX.fullHookups);
  const noRestrictions = has(t, RX.noRestrictions);
  return {
    landlocked: has(t, RX.landlocked),
    easementOnly: has(t, RX.easementOnly),
    frontage: has(t, RX.frontage),
    dirtRoad: has(t, RX.dirtRoad),
    power: has(t, RX.noPower) && !has(t, RX.powerOnSite) ? 'no' : has(t, RX.powerOnSite) || fullHookups ? 'yes' : has(t, RX.powerNearby) ? 'nearby' : 'unknown',
    water: has(t, RX.well) || fullHookups ? 'yes' : has(t, RX.cityWater) ? 'nearby' : 'unknown',
    wastewater: has(t, RX.noSeptic) ? 'no' : has(t, RX.sewer) || has(t, RX.septic) || fullHookups ? 'yes' : 'unknown',
    wetlandsMentioned: has(t, RX.wetlands) && !has(t, RX.noWetlands),
    noWetlandsClaim: has(t, RX.noWetlands),
    floodMentioned: has(t, RX.floodRisk),
    dryClaim: has(t, RX.dryLand),
    rvLot: has(t, RX.rvLot),
    rvAllowedClaim: has(t, RX.rvAllowedClaim),
    restrictions: has(t, RX.restrictions) && !noRestrictions,
    noRestrictions,
    pendingText: has(t, RX.pending),
  };
}
