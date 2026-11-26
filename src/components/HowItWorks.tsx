export function HowItWorks() {
  const rows = [
    ['County RV rules', 'Multiplier', 'Each of Florida\'s 67 counties is rated from its land-development code: RV living allowed, seasonal permits, short stays only, in flux, or parks only. The site score is multiplied by 0.35 + 0.65 × the county score, so legality outweighs everything else. Deeded lots in RV-zoned communities get their own rating, since they are usable even where raw land isn\'t.'],
    ['Road access', '25%', 'OpenStreetMap roads are measured against the county parcel outline. A public road within ~25 m of the boundary counts as frontage. "Landlocked" or "no access" in the listing is a deal-breaker, and access by easement is capped.'],
    ['Wetlands & flood', '20%', 'The parcel is sampled against the USFWS National Wetlands Inventory and FEMA flood zones. A mostly-wetland parcel is a deal-breaker. Zones A/AE/V reduce the score because many counties restrict RVs in the floodplain.'],
    ['Year-round use', '20%', 'Estimated freeze nights a year, by latitude: about 0–3 in Central and South Florida, ~15 near Gainesville, 25–35 in the Panhandle.'],
    ['Utilities', '15%', 'Read from the listing: power on site or at the road, well or public water, septic or sewer.'],
    ['Price vs. comps', '20%', 'Raw land is compared on price per acre with similar-sized parcels in the same county, or statewide if there are fewer than 3. RV lots are compared on lot price.'],
  ];
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h2 className="font-brand text-2xl font-semibold text-stone-900">How parcels are scored</h2>
        <p className="mt-1 text-stone-600">Every listing is checked automatically on each daily run. Map checks are cached for 45 days, and listings that go under contract or disappear are removed.</p>
      </div>
      <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        {rows.map(([name, w, desc]) => (
          <div key={name} className="grid grid-cols-[120px_1fr] gap-3 border-b border-stone-100 p-4 last:border-0 sm:grid-cols-[160px_90px_1fr]">
            <div className="font-semibold text-stone-900">{name}</div>
            <div className="text-sm font-medium text-emerald-800 sm:text-base">{w}</div>
            <div className="col-span-2 text-sm text-stone-700 sm:col-span-1">{desc}</div>
          </div>
        ))}
      </div>
      <div className="rounded-xl bg-amber-50 p-4 text-sm leading-relaxed text-amber-950 ring-1 ring-amber-200">
        <strong>Screening, not due diligence.</strong> Map layers are approximate and county codes change. Before you buy, confirm zoning and RV permits with the county, get a title search for legal access, and have the health department evaluate the septic site. Nothing here is legal advice.
      </div>
    </div>
  );
}
