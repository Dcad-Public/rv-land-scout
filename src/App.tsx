import { useCallback, useEffect, useMemo, useState } from 'react';
import { Info, Map as MapIcon, Rows3, Scale } from 'lucide-react';
import type { CountyFeature, CountyRules as Rules, Feed, Filters, Listing } from './types';
import { daysAgo, loadSet, saveSet } from './utils';
import { GeoContext } from './components/ParcelThumb';
import { ListingCard } from './components/ListingCard';
import { ListingDetail } from './components/ListingDetail';
import { FiltersBar } from './components/FiltersBar';
import { CountyMap } from './components/CountyMap';
import { CountyRules } from './components/CountyRules';
import { HowItWorks } from './components/HowItWorks';

const SAVED_KEY = 'rv-land-scout:saved:v1';
const DEFAULTS: Filters = {
  query: '',
  type: 'all',
  legal: 'seasonal',
  county: null,
  maxPrice: 0,
  minAcres: 0,
  frontageOnly: false,
  powerOnly: false,
  dryOnly: false,
  savedOnly: false,
  showExcluded: false,
  sort: 'overall',
};

type Tab = 'listings' | 'counties' | 'how';

function applyFilters(all: Listing[], f: Filters, saved: Set<string>) {
  const q = f.query.trim().toLowerCase();
  const out = all.filter((l) => {
    const c = l.checks;
    if (!f.showExcluded && l.excluded) return false;
    if (f.savedOnly && !saved.has(l.id)) return false;
    if (f.type !== 'all' && l.listingType !== f.type) return false;
    if (f.county && l.county !== f.county) return false;
    if (q && !`${l.county} county ${l.city ?? ''} ${l.zip ?? ''} ${l.title}`.toLowerCase().includes(q)) return false;
    if (f.maxPrice && l.price > f.maxPrice) return false;
    if (f.minAcres && l.acres < f.minAcres) return false;
    if (!f.showExcluded) {
      if (f.legal === 'allowed' && !(c.legal.tier === 'allowed' || c.legal.viaRvLot)) return false;
      if (f.legal === 'seasonal' && !(['allowed', 'seasonal'].includes(c.legal.tier) || c.legal.viaRvLot)) return false;
    }
    if (f.frontageOnly && !['frontage', 'frontage-claimed'].includes(c.access.status)) return false;
    if (f.powerOnly && !['yes', 'likely', 'nearby'].includes(c.utilities.power)) return false;
    if (f.dryOnly && (!['none', 'claimed-none'].includes(c.environment.wetlands.status) || !['X', 'X500'].includes(c.environment.flood.zone))) return false;
    return true;
  });
  const by: Record<Filters['sort'], (a: Listing, b: Listing) => number> = {
    overall: (a, b) => b.scores.overall - a.scores.overall,
    climate: (a, b) => b.scores.climate - a.scores.climate || b.scores.overall - a.scores.overall,
    'price-asc': (a, b) => a.price - b.price,
    'ppa-asc': (a, b) => (a.pricePerAcre ?? Infinity) - (b.pricePerAcre ?? Infinity),
    'acres-desc': (a, b) => b.acres - a.acres,
    newest: (a, b) => b.firstSeenAt.localeCompare(a.firstSeenAt),
  };
  return out.sort(by[f.sort]);
}

export function App() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [rules, setRules] = useState<Rules | null>(null);
  const [counties, setCounties] = useState<CountyFeature[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>(DEFAULTS);
  const [saved, setSaved] = useState<Set<string>>(() => loadSet(SAVED_KEY));
  const [openId, setOpenId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('listings');
  const [showMap, setShowMap] = useState(() => typeof window === 'undefined' || window.innerWidth >= 1024);

  useEffect(() => {
    Promise.all([
      fetch('./data/listings.json').then((r) => r.json()),
      fetch('./data/county-rules.json').then((r) => r.json()),
      fetch('./data/fl-counties.geojson').then((r) => r.json()),
    ])
      .then(([f, r, g]) => {
        setFeed(f);
        setRules(r);
        setCounties(g.features);
      })
      .catch(() => setError('Could not load the listing data. Run "npm run sync" to generate it.'));
  }, []);

  const set = useCallback((p: Partial<Filters>) => setFilters((f) => ({ ...f, ...p })), []);
  const toggleSave = (id: string) =>
    setSaved((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      saveSet(SAVED_KEY, n);
      return n;
    });

  const listings = feed?.listings ?? [];
  const visible = useMemo(() => applyFilters(listings, filters, saved), [listings, filters, saved]);
  const open = listings.find((l) => l.id === openId) ?? null;
  const geo = useMemo(() => ({ counties, rules }), [counties, rules]);

  const tabs: { id: Tab; label: string; icon: typeof Rows3 }[] = [
    { id: 'listings', label: 'Listings', icon: Rows3 },
    { id: 'counties', label: 'County rules', icon: Scale },
    { id: 'how', label: 'Scoring', icon: Info },
  ];

  return (
    <GeoContext.Provider value={geo}>
      <div className="min-h-screen bg-[#f6f4ee] text-stone-900">
        <header className="sticky top-0 z-40 border-b border-stone-200 bg-[#f6f4ee]/95 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
            <img src="./favicon.svg" alt="" className="h-8 w-8" />
            <div className="min-w-0">
              <h1 className="font-brand text-lg font-semibold leading-tight">RV Land Scout <span className="hidden font-normal text-stone-500 sm:inline">· Florida</span></h1>
              {feed && (
                <p className="truncate text-xs text-stone-500">
                  Updated {daysAgo(feed.generatedAt)} · {feed.counts.included} usable of {feed.counts.total} parcels · {feed.counts.rvLots} RV lots
                </p>
              )}
            </div>
            <nav className="ml-auto flex gap-1" aria-label="Sections">
              {tabs.map((t) => (
                <button key={t.id} onClick={() => setTab(t.id)} aria-current={tab === t.id} className={`inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium sm:px-3 ${tab === t.id ? 'bg-stone-900 text-white' : 'text-stone-700 hover:bg-stone-200/60'}`}>
                  <t.icon className="h-4 w-4" aria-hidden />
                  <span className="hidden sm:inline">{t.label}</span>
                </button>
              ))}
            </nav>
          </div>
        </header>

        {feed?.isSample && (
          <div className="border-b border-amber-200 bg-amber-50">
            <p className="mx-auto max-w-7xl px-4 py-2 text-sm text-amber-900">
              <strong>Sample data.</strong> These parcels are made up so you can try the app<span className="hidden sm:inline">. Add a RapidAPI Zillow key (or parcels in <code>data/watchlist.json</code>) and the daily sync loads live Florida land and RV-lot listings</span>.
            </p>
          </div>
        )}

        <main className="mx-auto max-w-7xl px-4 py-5">
          {error && <p className="rounded-md bg-red-50 p-4 text-red-800">{error}</p>}

          {tab === 'listings' && feed && (
            <>
              <FiltersBar f={filters} set={set} savedCount={saved.size} />
              <div className="mt-4 grid gap-5 lg:grid-cols-[340px_1fr]">
                <aside className={`${showMap ? '' : 'hidden'} lg:block`}>
                  <div className="rounded-xl border border-stone-200 bg-white p-3 lg:sticky lg:top-20">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-sm font-semibold text-stone-800">Tap a county to filter</span>
                      <button onClick={() => setShowMap(false)} className="text-xs text-stone-500 lg:hidden">Hide</button>
                    </div>
                    <CountyMap listings={visible} selected={filters.county} onSelect={(c) => set({ county: c })} compact />
                  </div>
                </aside>
                <section>
                  <div className="mb-3 flex items-center justify-between text-sm text-stone-600">
                    <span>{visible.length} parcel{visible.length === 1 ? '' : 's'}</span>
                    <div className="flex items-center gap-3">
                      {!showMap && (
                        <button onClick={() => setShowMap(true)} className="inline-flex items-center gap-1 text-stone-700 lg:hidden">
                          <MapIcon className="h-4 w-4" /> Map
                        </button>
                      )}
                      {JSON.stringify(filters) !== JSON.stringify(DEFAULTS) && (
                        <button onClick={() => setFilters(DEFAULTS)} className="font-medium text-emerald-800 hover:underline">Reset filters</button>
                      )}
                    </div>
                  </div>
                  {visible.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-stone-300 p-10 text-center text-stone-600">
                      No parcels match. Try <button className="font-medium text-emerald-800 underline" onClick={() => set({ legal: 'any' })}>any county</button> or loosen the filters.
                    </div>
                  ) : (
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                      {visible.map((l) => (
                        <ListingCard key={l.id} listing={l} saved={saved.has(l.id)} onToggleSave={() => toggleSave(l.id)} onOpen={() => setOpenId(l.id)} />
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </>
          )}

          {tab === 'counties' && (
            <CountyRules
              listings={listings.filter((l) => !l.excluded)}
              onPickCounty={(name) => {
                setFilters({ ...DEFAULTS, county: name, legal: 'any' });
                setTab('listings');
              }}
            />
          )}

          {tab === 'how' && <HowItWorks />}
        </main>

        <footer className="mx-auto max-w-7xl px-4 pb-10 pt-4 text-xs text-stone-500">
          Screening tool, not legal advice — confirm zoning, access and septic with the county before buying. Map data © OpenStreetMap contributors, USFWS NWI, FEMA NFHL, FL Dept. of Revenue parcels.
        </footer>

        {open && <ListingDetail listing={open} onClose={() => setOpenId(null)} />}
      </div>
    </GeoContext.Provider>
  );
}
