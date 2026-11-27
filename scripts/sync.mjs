/**
 * Daily sync: fetch → resolve county → map checks → score → prune → write.
 *
 *   npm run sync            normal run (sample data if no API key / watchlist)
 *   npm run sync -- --no-site-checks   skip the map services (offline runs)
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fetchListings, resolveCounty } from './providers.mjs';
import { findCountyByName, loadCountyRules } from './lib/geo.mjs';
import { readSignals } from './lib/signals.mjs';
import { runSiteChecks } from './lib/site-checks.mjs';
import { buildComps, isUnderContract, scoreListing } from './lib/scoring.mjs';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'public/data');
const LISTINGS = path.join(OUT_DIR, 'listings.json');
const CHANGELOG = path.join(OUT_DIR, 'changelog.json');
const SITE_CACHE = path.join(ROOT, 'data/site-checks-cache.json');
const RECHECK_DAYS = 45;

async function readJson(p, fallback) {
  try {
    return JSON.parse(await fs.readFile(p, 'utf8'));
  } catch {
    return fallback;
  }
}

async function writeJson(p, data, pretty = false) {
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, JSON.stringify(data, null, pretty ? 2 : 0) + '\n');
}

function detectType(raw, signals) {
  if (raw.listingType === 'rv-lot' || raw.listingType === 'raw-land') return raw.listingType;
  return signals.rvLot && (raw.acres || 0) < 1.5 ? 'rv-lot' : 'raw-land';
}

async function main() {
  if (typeof process.loadEnvFile === 'function') {
    try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* no .env */ }
  }
  if (process.argv.includes('--if-missing')) {
    try {
      await fs.access(LISTINGS);
      return; // data already present
    } catch { /* generate it */ }
  }
  const skipSiteChecks = process.argv.includes('--no-site-checks');
  const siteCheckLimit = Number(process.env.SITE_CHECK_LIMIT || 60);
  const now = new Date();
  const iso = now.toISOString();
  const dayIndex = Math.floor(now.getTime() / 86400000);

  const rules = loadCountyRules();
  const ruleByFips = new Map(rules.counties.map((c) => [c.fips, c]));
  const prevFeed = await readJson(LISTINGS, { listings: [], edition: 0 });
  const changelog = await readJson(CHANGELOG, { runs: [], removed: [] });
  const siteCache = await readJson(SITE_CACHE, {});

  const prevById = new Map((prevFeed.listings || []).filter((l) => !l.isSample).map((l) => [l.id, l]));
  // --checks-only re-runs map checks and scoring on the current listings without using the listing API quota.
  const checksOnly = process.argv.includes('--checks-only') || process.env.CHECKS_ONLY === 'true';
  const { provider, items, searchedCounties } = checksOnly
    ? { provider: prevFeed.provider, items: [...prevById.values()], searchedCounties: [] }
    : await fetchListings({ dayIndex, knownIds: new Set(prevById.keys()) });
  const isSample = provider === 'sample';
  console.log(`[sync] provider=${provider} fetched=${items.length}`);

  // --- normalise ---
  const removed = [];
  const fresh = new Map();
  for (const raw of items) {
    if (isUnderContract(raw.status)) {
      if (prevById.has(raw.id)) removed.push({ ...prevById.get(raw.id), removedReason: 'under-contract', removedAt: iso });
      continue;
    }
    const county = resolveCounty(raw) || findCountyByName(raw.countyHint);
    if (!county) continue; // outside Florida
    const signals = readSignals(`${raw.title} ${raw.description}`);
    if (signals.pendingText && /under contract|pending/i.test(raw.description.slice(0, 80))) continue;
    const listingType = detectType(raw, signals);
    if (listingType === 'raw-land' && !(raw.acres > 0)) continue;
    const prev = prevById.get(raw.id);
    fresh.set(raw.id, {
      ...raw,
      county: county.name,
      countyFips: county.fips,
      countyApproximate: county.approximate,
      listingType,
      pricePerAcre: raw.acres > 0 ? Math.round(raw.price / raw.acres) : null,
      firstSeenAt: prev?.firstSeenAt || iso,
      lastSeenAt: checksOnly ? prev?.lastSeenAt ?? iso : iso,
      previousPrice: prev && prev.price !== raw.price ? prev.price : prev?.previousPrice ?? null,
      _signals: signals,
    });
  }

  // --- carry over listings from counties not searched today; drop ones that vanished ---
  if (!isSample && !checksOnly && ['rapidapi-zillow', 'openwebninja'].includes(provider)) {
    const searched = new Set(searchedCounties);
    for (const [id, prev] of prevById) {
      if (fresh.has(id)) continue;
      const vanished = searched.has(prev.county) && prev.source === 'zillow';
      const stale = Date.now() - new Date(prev.lastSeenAt || prev.firstSeenAt).getTime() > 21 * 86400000;
      if (vanished || stale) {
        removed.push({ ...prev, removedReason: vanished ? 'no-longer-listed' : 'stale', removedAt: iso });
        continue;
      }
      fresh.set(id, { ...prev, _signals: readSignals(`${prev.title} ${prev.description}`) });
    }
  }

  // --- map checks (cached) ---
  let checked = 0;
  for (const l of fresh.values()) {
    if (l.isSample) { l._site = l.sampleSite; continue; }
    const cached = siteCache[l.id];
    const age = cached ? Date.now() - new Date(cached.checkedAt).getTime() : Infinity;
    // Results with a failed lookup are retried after a day; clean ones are kept for 45 days.
    // Entries from before the city-limits check existed are re-checked.
    const fresh_ = cached && 'city' in cached && age < (cached.errors?.length ? 86400000 : RECHECK_DAYS * 86400000);
    if (fresh_ || skipSiteChecks || checked >= siteCheckLimit) { l._site = cached || null; continue; }
    console.log(`[site] checking ${l.id} (${l.county})`);
    l._site = await runSiteChecks(l);
    siteCache[l.id] = l._site;
    checked++;
  }

  // --- score ---
  const pool = [...fresh.values()];
  const comps = buildComps(pool);
  const scored = pool
    .map((l) => {
      const { _signals, _site, sampleSite, ...clean } = l;
      return scoreListing(clean, { rule: ruleByFips.get(l.countyFips), rules, comps, signals: _signals, site: _site });
    })
    .sort((a, b) => b.scores.overall - a.scores.overall);

  const included = scored.filter((l) => !l.excluded);
  const feed = {
    generatedAt: iso,
    edition: (prevFeed.edition || 0) + 1,
    provider,
    isSample,
    counts: {
      total: scored.length,
      included: included.length,
      excluded: scored.length - included.length,
      rvLots: scored.filter((l) => l.listingType === 'rv-lot').length,
      rawLand: scored.filter((l) => l.listingType === 'raw-land').length,
      added: scored.filter((l) => l.firstSeenAt === iso).length,
      removed: removed.length,
      siteChecksRun: checked,
    },
    listings: scored,
  };

  changelog.runs = [{ at: iso, provider, ...feed.counts }, ...(changelog.runs || [])].slice(0, 60);
  changelog.removed = [...removed.map(({ checks, scores, ...r }) => ({ id: r.id, title: r.title, county: r.county, price: r.price, sourceUrl: r.sourceUrl, removedReason: r.removedReason, removedAt: r.removedAt })), ...(changelog.removed || [])].slice(0, 300);

  await writeJson(LISTINGS, feed);
  await writeJson(CHANGELOG, changelog, true);
  await writeJson(path.join(OUT_DIR, 'county-rules.json'), rules);
  await fs.copyFile(path.join(ROOT, 'data/fl-counties.geojson'), path.join(OUT_DIR, 'fl-counties.geojson'));
  if (!isSample) await writeJson(SITE_CACHE, siteCache);
  console.log(`[sync] wrote ${scored.length} listings (${included.length} shown, ${removed.length} removed, ${checked} site checks)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
