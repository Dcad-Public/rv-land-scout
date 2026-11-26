import { useContext, useMemo, useState } from 'react';
import type { Listing, Tier } from '../types';
import { TIER_ORDER, TIER_STYLE } from '../utils';
import { GeoContext, MAP_H, MAP_W, project, useCountyPaths } from './ParcelThumb';

export function CountyMap({
  listings,
  selected,
  onSelect,
  compact = false,
}: {
  listings: Listing[];
  selected: string | null;
  onSelect: (county: string | null) => void;
  compact?: boolean;
}) {
  const { rules } = useContext(GeoContext);
  const paths = useCountyPaths();
  const [hover, setHover] = useState<string | null>(null);
  const tierByFips = useMemo(() => new Map(rules?.counties.map((c) => [c.fips, c.tier as Tier]) ?? []), [rules]);
  const countByCounty = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of listings) m.set(l.county, (m.get(l.county) ?? 0) + 1);
    return m;
  }, [listings]);
  const hovered = paths.find((p) => p.name === hover);
  const hoveredRule = rules?.counties.find((c) => c.name === hover);

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="h-auto w-full" role="img" aria-label="Florida counties colored by RV land-use rules">
        {paths.map((p) => {
          const tier = tierByFips.get(p.fips) ?? 'unknown';
          const isSel = selected === p.name;
          return (
            <path
              key={p.fips}
              d={p.d}
              fill={TIER_STYLE[tier].fill}
              fillOpacity={selected && !isSel ? 0.45 : 0.9}
              stroke={isSel ? '#1c1917' : '#ffffff'}
              strokeWidth={isSel ? 3 : 1.2}
              className="cursor-pointer transition-[fill-opacity]"
              onMouseEnter={() => setHover(p.name)}
              onMouseLeave={() => setHover(null)}
              onClick={() => onSelect(isSel ? null : p.name)}
            >
              <title>{`${p.name} County — ${TIER_STYLE[tier].label}${countByCounty.get(p.name) ? ` · ${countByCounty.get(p.name)} listings` : ''}`}</title>
            </path>
          );
        })}
        {listings.map((l) => {
          const [x, y] = project(l.lng, l.lat);
          return <circle key={l.id} cx={x} cy={y} r={compact ? 5 : 6} fill={l.listingType === 'rv-lot' ? '#0369a1' : '#1c1917'} stroke="#fff" strokeWidth={1.5} pointerEvents="none" />;
        })}
      </svg>
      {!compact && hovered && hoveredRule && (
        <div className="pointer-events-none absolute left-2 top-2 max-w-[60%] rounded-md bg-white/95 px-3 py-2 text-xs shadow ring-1 ring-stone-200">
          <div className="font-semibold text-stone-900">{hovered.name} County</div>
          <div className="text-stone-600">{TIER_STYLE[hoveredRule.tier].label}</div>
          <div className="mt-1 text-stone-500">{hoveredRule.summary}</div>
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-stone-600">
        {TIER_ORDER.map((t) => (
          <span key={t} className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: TIER_STYLE[t].fill }} />
            {TIER_STYLE[t].label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-stone-900" />Raw land</span>
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-sky-700" />RV lot</span>
      </div>
    </div>
  );
}
