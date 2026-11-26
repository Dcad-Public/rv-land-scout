import { Search, X } from 'lucide-react';
import type { Filters, LegalFilter, SortKey } from '../types';

const LEGAL_OPTS: { v: LegalFilter; label: string }[] = [
  { v: 'allowed', label: 'RV living allowed' },
  { v: 'seasonal', label: '+ Seasonal permits' },
  { v: 'any', label: 'Any county' },
];

const SORTS: { v: SortKey; label: string }[] = [
  { v: 'overall', label: 'Best match' },
  { v: 'climate', label: 'Most year-round' },
  { v: 'price-asc', label: 'Lowest price' },
  { v: 'ppa-asc', label: 'Lowest $/acre' },
  { v: 'acres-desc', label: 'Most acres' },
  { v: 'newest', label: 'Newest' },
];

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={on} className={`h-8 rounded-full px-3 text-[13px] font-medium transition ${on ? 'bg-emerald-800 text-white' : 'bg-white text-stone-700 ring-1 ring-stone-200 hover:ring-stone-300'}`}>
      {children}
    </button>
  );
}

export function FiltersBar({ f, set, savedCount }: { f: Filters; set: (p: Partial<Filters>) => void; savedCount: number }) {
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-stone-400" aria-hidden />
          <input
            value={f.query}
            onChange={(e) => set({ query: e.target.value })}
            placeholder="County, city or ZIP"
            className="h-9 w-full rounded-md border border-stone-300 bg-white pl-8 pr-3 text-sm"
            aria-label="Search by county, city or ZIP"
          />
        </div>
        <div className="inline-flex overflow-hidden rounded-md ring-1 ring-stone-300" role="group" aria-label="Listing type">
          {(['all', 'raw-land', 'rv-lot'] as const).map((t) => (
            <button key={t} onClick={() => set({ type: t })} className={`h-9 px-3 text-sm ${f.type === t ? 'bg-stone-900 text-white' : 'bg-white text-stone-700'}`}>
              {t === 'all' ? 'All' : t === 'raw-land' ? 'Raw land' : 'RV lots'}
            </button>
          ))}
        </div>
        <select value={f.legal} onChange={(e) => set({ legal: e.target.value as LegalFilter })} className="h-9 rounded-md border border-stone-300 bg-white px-2 text-sm" aria-label="County rules">
          {LEGAL_OPTS.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
        </select>
        <select value={f.maxPrice} onChange={(e) => set({ maxPrice: Number(e.target.value) })} className="h-9 rounded-md border border-stone-300 bg-white px-2 text-sm" aria-label="Maximum price">
          {[0, 25000, 50000, 75000, 100000, 150000, 250000].map((p) => <option key={p} value={p}>{p ? `Up to $${p / 1000}k` : 'Any price'}</option>)}
        </select>
        <select value={f.minAcres} onChange={(e) => set({ minAcres: Number(e.target.value) })} className="h-9 rounded-md border border-stone-300 bg-white px-2 text-sm" aria-label="Minimum acres">
          {[0, 1, 2, 5, 10, 20].map((a) => <option key={a} value={a}>{a ? `${a}+ acres` : 'Any size'}</option>)}
        </select>
        <select value={f.sort} onChange={(e) => set({ sort: e.target.value as SortKey })} className="h-9 rounded-md border border-stone-300 bg-white px-2 text-sm sm:ml-auto" aria-label="Sort">
          {SORTS.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Toggle on={f.frontageOnly} onClick={() => set({ frontageOnly: !f.frontageOnly })}>Road frontage</Toggle>
        <Toggle on={f.powerOnly} onClick={() => set({ powerOnly: !f.powerOnly })}>Power on site / at road</Toggle>
        <Toggle on={f.dryOnly} onClick={() => set({ dryOnly: !f.dryOnly })}>No wetlands or flood zone</Toggle>
        <Toggle on={f.savedOnly} onClick={() => set({ savedOnly: !f.savedOnly })}>Saved ({savedCount})</Toggle>
        <Toggle on={f.showExcluded} onClick={() => set({ showExcluded: !f.showExcluded })}>Show deal-breakers</Toggle>
        {f.county && (
          <button onClick={() => set({ county: null })} className="inline-flex h-8 items-center gap-1 rounded-full bg-stone-900 px-3 text-[13px] font-medium text-white">
            {f.county} County <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
