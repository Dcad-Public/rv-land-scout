import { useEffect } from 'react';
import { CheckCircle2, CircleHelp, ExternalLink, TriangleAlert, X, XCircle } from 'lucide-react';
import type { Listing } from '../types';
import { ACCESS_LABEL, TIER_STYLE, UTIL_LABEL, WETLAND_LABEL, acresLabel, floodLabel, isFloodRisk, money, scoreColor } from '../utils';
import { ScoreRing } from './ListingCard';
import { ParcelThumb } from './ParcelThumb';

const FACTORS: { key: keyof Listing['scores']; label: string; weight: string }[] = [
  { key: 'access', label: 'Road access', weight: '25%' },
  { key: 'environment', label: 'Wetlands & flood', weight: '20%' },
  { key: 'climate', label: 'Year-round use', weight: '20%' },
  { key: 'utilities', label: 'Utilities', weight: '15%' },
  { key: 'deal', label: 'Price vs. comps', weight: '20%' },
];

function Bar({ label, weight, value }: { label: string; weight: string; value: number }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-sm">
      <span className="text-stone-700">{label} <span className="text-stone-400">· {weight}</span></span>
      <span className="font-medium tabular-nums text-stone-900">{value}</span>
      <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-stone-100">
        <div className="h-full rounded-full" style={{ width: `${value}%`, background: scoreColor(value) }} />
      </div>
    </div>
  );
}

function Status({ ok, text }: { ok: boolean | null; text: string }) {
  const Icon = ok === true ? CheckCircle2 : ok === false ? XCircle : CircleHelp;
  const cls = ok === true ? 'text-emerald-700' : ok === false ? 'text-red-700' : 'text-amber-600';
  return (
    <li className="flex items-start gap-2 text-sm text-stone-700">
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${cls}`} aria-hidden />
      <span>{text}</span>
    </li>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-stone-100 px-5 py-4">
      <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-stone-500">{title}</h3>
      {children}
    </section>
  );
}

export function ListingDetail({ listing, onClose }: { listing: Listing; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const c = listing.checks;
  const tier = TIER_STYLE[c.legal.tier];
  const { lat, lng } = listing;
  const u = c.utilities;
  const mapLinks = [
    { label: 'Satellite (Google Maps)', href: `https://www.google.com/maps/@${lat},${lng},600m/data=!3m1!1e3` },
    { label: 'FEMA flood map', href: `https://hazards-fema.maps.arcgis.com/apps/webappviewer/index.html?id=8b0adb51996444d4879338b5529aa9cd&center=${lng},${lat}&level=16` },
    { label: 'NWI wetlands mapper', href: 'https://fwsprimary.wim.usgs.gov/wetlands/apps/wetlands-mapper/' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-stone-950/40" onClick={onClose} role="dialog" aria-modal="true" aria-label={listing.title}>
      <div className="flex h-full w-full max-w-xl flex-col overflow-y-auto bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-stone-100 bg-white/95 px-5 py-3 backdrop-blur">
          <span className="truncate font-medium text-stone-900">{listing.title}</span>
          <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full hover:bg-stone-100" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="h-52 shrink-0 bg-stone-100">
          {listing.images[0] ? <img src={listing.images[0]} alt="" className="h-full w-full object-cover" /> : <ParcelThumb listing={listing} />}
        </div>

        {listing.isSample && (
          <div className="mx-5 mt-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
            Sample listing for demonstration — not a real property for sale.
          </div>
        )}

        <div className="flex items-center gap-4 px-5 py-4">
          <ScoreRing score={listing.scores.overall} size={64} />
          <div>
            <div className="font-brand text-2xl font-semibold text-stone-900">{money(listing.price)}</div>
            <div className="text-sm text-stone-600">
              {acresLabel(listing.acres)} · {listing.listingType === 'rv-lot' ? 'RV lot' : 'Raw land'} · {listing.county} County
              {listing.previousPrice && listing.previousPrice > listing.price ? <span className="ml-1 font-medium text-emerald-700">↓ from {money(listing.previousPrice)}</span> : null}
            </div>
            <div className="text-sm font-medium" style={{ color: scoreColor(listing.scores.overall) }}>{listing.rank}</div>
          </div>
        </div>

        {listing.dealBreakers.length > 0 && (
          <div className="mx-5 mb-3 space-y-1 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
            {listing.dealBreakers.map((d) => (
              <div key={d} className="flex gap-2"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{d}</div>
            ))}
          </div>
        )}

        <Section title="County RV rules">
          <div className={`mb-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${tier.chip}`}>
            <span className={`h-2 w-2 rounded-full ${tier.dot}`} />
            {c.legal.inCity ? `Inside ${c.legal.inCity} city limits` : `${listing.county} County: ${TIER_STYLE[c.legal.tier].label}`}
          </div>
          {c.legal.viaRvLot && (
            <p className="mb-2 rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900">
              <strong>RV-zoned lot.</strong> {c.legal.lotNote}
            </p>
          )}
          <p className="text-sm text-stone-700">{c.legal.summary}</p>
          {c.legal.requires.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {c.legal.requires.map((r) => (
                <span key={r} className="rounded bg-stone-100 px-1.5 py-0.5 text-xs text-stone-700">{r}</span>
              ))}
            </div>
          )}
          {c.legal.source && (
            <a href={c.legal.source} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-emerald-800 hover:underline">
              County source ({c.legal.confidence}) <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          <p className="mt-2 text-xs text-stone-500">Rules apply to unincorporated land; cities set their own. Call the county zoning office with the parcel ID before buying.</p>
        </Section>

        <Section title={`Site score ${listing.scores.site} × county factor = ${listing.scores.overall}`}>
          <div className="space-y-3">
            {FACTORS.map((f) => <Bar key={f.key} label={f.label} weight={f.weight} value={listing.scores[f.key]} />)}
          </div>
        </Section>

        <Section title="Site checks">
          <ul className="space-y-1.5">
            <Status ok={['frontage', 'frontage-claimed'].includes(c.access.status) ? true : ['landlocked', 'no-road-found'].includes(c.access.status) ? false : null} text={`${ACCESS_LABEL[c.access.status] ?? c.access.status}${c.access.notes.length ? ` — ${c.access.notes.join('; ')}` : ''}`} />
            <Status ok={['none', 'claimed-none'].includes(c.environment.wetlands.status) ? true : ['significant', 'mostly'].includes(c.environment.wetlands.status) ? false : null} text={`${WETLAND_LABEL[c.environment.wetlands.status] ?? 'Wetlands'}${c.environment.wetlands.pct ? ` (~${c.environment.wetlands.pct}% of parcel${c.environment.wetlands.types.length ? `: ${c.environment.wetlands.types.join(', ')}` : ''})` : ''}`} />
            <Status ok={c.environment.flood.zone === 'X' || c.environment.flood.zone === 'X500' ? true : isFloodRisk(c.environment.flood.zone) ? false : null} text={`${floodLabel(c.environment.flood.zone)}${isFloodRisk(c.environment.flood.zone) ? ' — 1% annual-chance floodplain; RV placement often restricted, flood insurance likely' : ''}`} />
            <Status ok={u.power === 'yes' || u.power === 'likely' ? true : u.power === 'no' ? false : null} text={`Power: ${UTIL_LABEL[u.power]}`} />
            <Status ok={u.water === 'yes' || u.water === 'likely' ? true : u.water === 'no' ? false : null} text={`Water: ${UTIL_LABEL[u.water]}${u.water === 'unknown' ? ' — budget for a well' : ''}`} />
            <Status ok={u.wastewater === 'yes' || u.wastewater === 'likely' ? true : u.wastewater === 'no' ? false : null} text={`Septic / sewer: ${UTIL_LABEL[u.wastewater]}${u.wastewater === 'unknown' ? ' — most counties that allow RV living require a permitted septic' : ''}`} />
            <Status ok={c.climate.usableMonths >= 11} text={`${c.climate.band}: ~${c.climate.freezeNightsEst} freeze nights a year (est.), usable ~${c.climate.usableMonths} months`} />
          </ul>
          <p className="mt-2 text-xs text-stone-500">
            Parcel outline: {c.parcelSource === 'county-parcel' ? `county parcel ${c.parcelId ?? ''}` : c.parcelSource === 'sample' ? 'sample' : 'approximated from acreage'}. Map data from OpenStreetMap, USFWS NWI and FEMA NFHL.
          </p>
        </Section>

        <Section title="Price">
          <p className="text-sm text-stone-700">
            {c.deal.median
              ? <>{c.deal.basis === 'per-lot' ? `Median RV-lot price in the feed is ${money(c.deal.median)}.` : `Comparable land of similar size runs about ${money(c.deal.median)}/acre.`} This one is <strong>{Math.abs(c.deal.deltaPct ?? 0)}% {(c.deal.deltaPct ?? 0) <= 0 ? 'below' : 'above'}</strong>.</>
              : 'Not enough comparable listings yet.'}
          </p>
        </Section>

        {listing.description && (
          <Section title="Listing description">
            <p className="whitespace-pre-line text-sm leading-relaxed text-stone-700">{listing.description}</p>
          </Section>
        )}

        <Section title="Check it yourself">
          <div className="flex flex-wrap gap-2">
            {listing.sourceUrl && (
              <a href={listing.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md bg-emerald-800 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-900">
                View listing <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            {mapLinks.map((m) => (
              <a key={m.label} href={m.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md bg-stone-100 px-3 py-2 text-sm font-medium text-stone-800 hover:bg-stone-200">
                {m.label} <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ))}
          </div>
          <p className="mt-2 text-xs text-stone-500">Coordinates: <span className="select-all font-mono">{lat.toFixed(5)}, {lng.toFixed(5)}</span></p>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-stone-700">
            <li>Call county zoning with the parcel ID: confirm the zoning district and whether an RV permit is available for it.</li>
            <li>Get the recorded deed and any access easement; a title search confirms legal (not just physical) access.</li>
            <li>Ask the health department whether the soil will pass a septic site evaluation.</li>
            <li>Check for deed restrictions, HOA/POA rules and private-road maintenance agreements.</li>
            <li>Ask the power co-op for a quote to bring service to your pad.</li>
          </ol>
        </Section>
      </div>
    </div>
  );
}
