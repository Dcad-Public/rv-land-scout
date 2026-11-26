import { useContext, useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { Listing, Tier } from '../types';
import { TIER_ORDER, TIER_STYLE } from '../utils';
import { CountyMap } from './CountyMap';
import { GeoContext } from './ParcelThumb';

export function CountyRules({ listings, onPickCounty }: { listings: Listing[]; onPickCounty: (name: string) => void }) {
  const { rules } = useContext(GeoContext);
  const [tier, setTier] = useState<Tier | 'all'>('all');
  const [q, setQ] = useState('');
  const counties = useMemo(
    () =>
      (rules?.counties ?? [])
        .filter((c) => (tier === 'all' || c.tier === tier) && c.name.toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier) || a.name.localeCompare(b.name)),
    [rules, tier, q]
  );
  if (!rules) return null;
  const counts = TIER_ORDER.map((t) => ({ t, n: rules.counties.filter((c) => c.tier === t).length }));

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
      <div className="lg:sticky lg:top-20 lg:self-start">
        <CountyMap listings={listings} selected={null} onSelect={(c) => c && onPickCounty(c)} />
        <p className="mt-3 text-xs leading-relaxed text-stone-500">{rules.disclaimer} Last reviewed {rules.lastReviewed}.</p>
        <p className="mt-2 rounded-md bg-sky-50 px-3 py-2 text-xs leading-relaxed text-sky-900">
          <strong>Central Florida tip:</strong> nearly every county from Ocala to Lake Okeechobee bans RV living on raw land. The legal way in is a deeded lot inside an RV-zoned community or resort — those are tagged <em>RV lot</em> and scored separately.
        </p>
      </div>
      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a county" className="h-9 w-44 rounded-md border border-stone-300 px-3 text-sm" />
          <button onClick={() => setTier('all')} className={`h-9 rounded-md px-3 text-sm ${tier === 'all' ? 'bg-stone-900 text-white' : 'bg-white ring-1 ring-stone-200'}`}>All 67</button>
          {counts.map(({ t, n }) => (
            <button key={t} onClick={() => setTier(t)} className={`inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm ${tier === t ? 'bg-stone-900 text-white' : 'bg-white ring-1 ring-stone-200'}`}>
              <span className={`h-2 w-2 rounded-full ${TIER_STYLE[t].dot}`} />
              {TIER_STYLE[t].label} ({n})
            </button>
          ))}
        </div>
        <ul className="divide-y divide-stone-100 overflow-hidden rounded-xl border border-stone-200 bg-white">
          {counties.map((c) => {
            const n = listings.filter((l) => l.county === c.name).length;
            return (
              <li key={c.fips} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`h-2.5 w-2.5 rounded-full ${TIER_STYLE[c.tier].dot}`} />
                    <span className="font-semibold text-stone-900">{c.name}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${TIER_STYLE[c.tier].chip}`}>{TIER_STYLE[c.tier].label}</span>
                    {c.maxDaysPerYear ? <span className="text-xs text-stone-500">≈{c.maxDaysPerYear} days/yr</span> : null}
                  </div>
                  {n > 0 && (
                    <button onClick={() => onPickCounty(c.name)} className="text-sm font-medium text-emerald-800 hover:underline">
                      {n} listing{n > 1 ? 's' : ''} →
                    </button>
                  )}
                </div>
                <p className="mt-1 text-sm text-stone-700">{c.summary}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  {c.requires.map((r) => <span key={r} className="rounded bg-stone-100 px-1.5 py-0.5 text-xs text-stone-700">{r}</span>)}
                  <a href={c.source} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs text-stone-500 hover:text-stone-800">
                    {c.confidence === 'official' ? 'County document' : c.confidence === 'news' ? 'News report' : 'Code / guide'} <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
