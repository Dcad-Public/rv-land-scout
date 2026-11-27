import { Bookmark, BookmarkCheck, Droplets, MapPin, Plug, Route, Snowflake, TriangleAlert, Waves } from 'lucide-react';
import type { Listing } from '../types';
import { ACCESS_LABEL, TIER_STYLE, UTIL_LABEL, WETLAND_LABEL, acresLabel, floodLabel, isFloodRisk, money, scoreColor } from '../utils';
import { ParcelThumb } from './ParcelThumb';

export function ScoreRing({ score, size = 52 }: { score: number; size?: number }) {
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} aria-label={`Score ${score} of 100`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#e7e5e4" strokeWidth="4" fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={scoreColor(score)} strokeWidth="4" fill="none" strokeLinecap="round" strokeDasharray={`${(score / 100) * c} ${c}`} />
      </svg>
      <span className="absolute inset-0 grid place-items-center font-brand text-[15px] font-semibold text-stone-900">{score}</span>
    </div>
  );
}

function Chip({ icon: Icon, text, tone = 'neutral' }: { icon: typeof Route; text: string; tone?: 'good' | 'warn' | 'bad' | 'neutral' }) {
  const toneCls = { good: 'text-emerald-800 bg-emerald-50', warn: 'text-amber-800 bg-amber-50', bad: 'text-red-800 bg-red-50', neutral: 'text-stone-600 bg-stone-100' }[tone];
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium ${toneCls}`}>
      <Icon className="h-3 w-3" aria-hidden />
      {text}
    </span>
  );
}

export function ListingCard({ listing, saved, onToggleSave, onOpen }: { listing: Listing; saved: boolean; onToggleSave: () => void; onOpen: () => void }) {
  const { checks: c } = listing;
  const tier = TIER_STYLE[c.legal.tier];
  const accessTone = ['frontage', 'frontage-claimed'].includes(c.access.status) ? 'good' : c.access.status === 'landlocked' || c.access.status === 'no-road-found' ? 'bad' : 'warn';
  const wetTone = ['none', 'claimed-none'].includes(c.environment.wetlands.status) ? 'good' : c.environment.wetlands.status === 'unknown' ? 'neutral' : c.environment.wetlands.status === 'partial' ? 'warn' : 'bad';
  const power = c.utilities.power;
  const deal = c.deal.deltaPct;

  return (
    <article className={`group relative flex flex-col overflow-hidden rounded-xl border bg-white shadow-sm transition hover:shadow-md ${listing.excluded ? 'border-red-200 opacity-80' : 'border-stone-200'}`}>
      <button onClick={onOpen} className="text-left" aria-label={`Open details for ${listing.title}`}>
        <div className="relative h-36 bg-stone-100">
          {listing.images[0] ? (
            <img src={listing.images[0]} alt="" loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <ParcelThumb listing={listing} />
          )}
          <span className={`absolute left-2 top-2 rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${listing.listingType === 'rv-lot' ? 'bg-sky-700 text-white' : 'bg-stone-900/80 text-white'}`}>
            {listing.listingType === 'rv-lot' ? 'RV lot' : 'Raw land'}
          </span>
          {listing.isSample && <span className="absolute bottom-2 left-2 rounded bg-amber-300 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-950">Sample</span>}
        </div>
        <div className="flex gap-3 p-3 pb-2">
          <ScoreRing score={listing.scores.overall} />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-brand text-lg font-semibold text-stone-900">{money(listing.price)}</span>
              <span className="text-xs font-medium" style={{ color: scoreColor(listing.scores.overall) }}>{listing.rank}</span>
            </div>
            <div className="text-[13px] text-stone-600">
              {acresLabel(listing.acres)}
              {listing.listingType === 'raw-land' && listing.pricePerAcre ? ` · ${money(listing.pricePerAcre)}/ac` : ''}
              {deal != null && (
                <span className={deal <= -10 ? 'font-medium text-emerald-700' : deal >= 20 ? 'text-stone-500' : ''}>
                  {' '}· {deal <= 0 ? `${Math.abs(deal)}% below` : `${deal}% above`} comps
                </span>
              )}
            </div>
            <div className="mt-0.5 flex items-center gap-1 truncate text-[13px] text-stone-500">
              <MapPin className="h-3 w-3 shrink-0" aria-hidden />
              <span className="truncate">{listing.city ? `${listing.city}, ` : ''}{listing.county} County</span>
            </div>
          </div>
        </div>
        <div className="px-3">
          {c.legal.viaRvLot ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2 py-0.5 text-[11.5px] font-medium text-sky-800 ring-1 ring-sky-200" title={`Raw land in ${listing.county} County: ${tier.label.toLowerCase()}`}>
              <span className="h-1.5 w-1.5 rounded-full bg-sky-600" />
              RV-zoned community lot
            </span>
          ) : (
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11.5px] font-medium ring-1 ${tier.chip}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${tier.dot}`} />
              {c.legal.inCity ? `In ${c.legal.inCity} · city rules` : c.legal.label}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-1 px-3 pb-3 pt-2">
          <Chip icon={Route} text={ACCESS_LABEL[c.access.status] ?? c.access.status} tone={accessTone} />
          <Chip icon={Plug} text={`Power: ${UTIL_LABEL[power]}`} tone={power === 'yes' || power === 'likely' ? 'good' : power === 'nearby' ? 'neutral' : 'warn'} />
          <Chip icon={Droplets} text={WETLAND_LABEL[c.environment.wetlands.status] ?? 'Wetlands?'} tone={wetTone} />
          <Chip icon={Waves} text={floodLabel(c.environment.flood.zone)} tone={isFloodRisk(c.environment.flood.zone) ? 'bad' : c.environment.flood.zone === 'X' ? 'good' : 'neutral'} />
          <Chip icon={Snowflake} text={`~${c.climate.usableMonths} mo/yr`} tone={c.climate.usableMonths >= 11 ? 'good' : 'neutral'} />
        </div>
        {listing.dealBreakers.length > 0 && (
          <div className="mx-3 mb-3 flex items-start gap-1.5 rounded-md bg-red-50 px-2 py-1.5 text-[12px] text-red-800">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>{listing.dealBreakers.join(' · ')}</span>
          </div>
        )}
      </button>
      <button
        onClick={onToggleSave}
        className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-white/90 text-stone-700 shadow hover:bg-white"
        aria-label={saved ? 'Remove from saved' : 'Save listing'}
      >
        {saved ? <BookmarkCheck className="h-4 w-4 text-emerald-700" /> : <Bookmark className="h-4 w-4" />}
      </button>
    </article>
  );
}
