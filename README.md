# RV Land Scout · Florida

A free, self-updating website that finds **raw land and RV lots in Florida** and scores each parcel for RV use:

| Check | How | Weight |
|---|---|---|
| **County RV rules** | All 67 counties rated from their land-development codes (`data/county-rules.json`) | Multiplier |
| **Road access** | OpenStreetMap roads vs. the county parcel outline; "landlocked" in the listing is a deal-breaker | 25% |
| **Wetlands & flood** | USFWS National Wetlands Inventory + FEMA flood zones sampled across the parcel | 20% |
| **Year-round use** | Estimated freeze nights by latitude (Central FL ≈ 12 months, Panhandle ≈ 10) | 20% |
| **Utilities** | Power, water, septic/sewer read from the listing | 15% |
| **Price** | $/acre vs. similar-sized parcels in the same county; RV lots vs. other lots | 20% |

`overall = site score × (0.35 + 0.65 × county legality)`, so a parcel where you can only stay a few weeks a year never outranks one where RV living is allowed.

**Deal-breakers** (hidden unless you tap *Show deal-breakers*): raw land in a parks-only county, landlocked parcels, parcels that are mostly wetland.

**RV lots**: most Central Florida counties ban RV living on raw land but allow it in RV-zoned subdivisions and resorts. Listings that describe a deeded RV lot/site are tagged *RV lot* and rated on their own.

Forked in spirit from [CurbSteals](https://github.com/awerds/pennylane) (MIT): same zero-cost model of GitHub Pages hosting plus a daily GitHub Actions sync.

---

## Quick start

```bash
npm install
npm run sync      # builds public/data from sample parcels (no key needed)
npm run dev       # http://localhost:5173
npm test
```

## Going live (all free)

1. **Push this folder to a new GitHub repo.**
2. **Settings → Pages → Source: GitHub Actions.**
3. **Get listings.** Pick one or both:
   - **OpenWeb Ninja (recommended):** get a free key at [app.openwebninja.com](https://app.openwebninja.com/api/realtime-real-estate-data) and add it as the repo secret `OPENWEBNINJA_API_KEY`. Defaults (2 counties + 1 detail lookup a day ≈ 90 calls/month) fit the free tier.
   - **Zillow via RapidAPI:** subscribe to a Zillow API on RapidAPI (e.g. `zillow-com1`, free tier). Add repo secrets `ZILLOW_API_KEY` and `ZILLOW_API_HOST`. Each run searches `ZILLOW_BATCH_SIZE` counties for *Lots/Land* and rotates through the list daily.
   - **Watchlist:** add parcels you find anywhere (LandWatch, Land.com, Facebook, county tax-deed sales) to `data/watchlist.json`:
     ```json
     [{ "title": "5 ac off CR 361", "url": "https://...", "price": 32000, "acres": 5,
        "lat": 30.01, "lng": -83.61, "description": "paved road frontage, power at road",
        "listingType": "raw-land" }]
     ```
4. **Actions → Daily land sync → Run workflow.** After that it runs every morning and redeploys the site.

Optional repo **variables**: `ZILLOW_BATCH_SIZE` (3), `ZILLOW_DETAIL_LIMIT` (6), `SITE_CHECK_LIMIT` (25), `SEARCH_COUNTIES` (e.g. `Taylor;Gulf;Polk;Highlands`).

## Data sources

| Data | Source | Key? |
|---|---|---|
| Listings | Zillow via RapidAPI, or your watchlist | RapidAPI key |
| Parcel outlines | FL Dept. of Revenue statewide parcels (via FDACS GIS) | No |
| Roads | OpenStreetMap Overpass API | No |
| Wetlands | USFWS National Wetlands Inventory | No |
| Flood zones | FEMA National Flood Hazard Layer | No |
| County boundaries | US Census via `us-atlas` | No |

Map checks are cached in `data/site-checks-cache.json` for 45 days so the free services aren't hammered.

## Keeping county rules current

`data/county-rules.json` holds one entry per county: `tier` (`allowed`, `seasonal`, `short`, `moratorium`, `prohibited`), a plain-English summary, what's required, and a source link. Confidence is marked `official` (county document), `secondary` (code link via a land-company guide) or `news`. **Review it a few times a year**: Hamilton, Union and Hendry were all mid-change in 2025–26. Reviewed 2026-11-26.

## Project layout

```
data/                county rules, FL county boundaries, watchlist, site-check cache
scripts/sync.mjs     daily pipeline: fetch → county → map checks → score → prune → write
scripts/providers.mjs Zillow / watchlist / sample providers
scripts/lib/         geo, text signals, climate, site checks, scoring
src/                 React + Tailwind site (Vite)
.github/workflows/   daily sync + Pages deploy
```

## Limits

This is a screening tool, not due diligence or legal advice. Rules apply to unincorporated areas (cities set their own), map layers are approximate, and access found on a map is physical, not legal. Before buying: call county zoning with the parcel ID, get a title search, and have the health department evaluate the septic site.

## Ideas for later

- Other states (replace the latitude climate model with NOAA freeze-day normals by county).
- County tax-deed and surplus-land sales as a listing source.
- Daily email or Telegram alert for new parcels scoring 80+.
