import { createContext, useContext, useMemo } from 'react';
import type { CountyFeature, CountyRules, Listing } from '../types';
import { TIER_STYLE } from '../utils';

export const GeoContext = createContext<{ counties: CountyFeature[]; rules: CountyRules | null }>({ counties: [], rules: null });

const BOUNDS = { minLng: -87.7, maxLng: -79.9, minLat: 24.4, maxLat: 31.05 };
const KX = Math.cos((28 * Math.PI) / 180);
export const MAP_W = (BOUNDS.maxLng - BOUNDS.minLng) * KX * 100;
export const MAP_H = (BOUNDS.maxLat - BOUNDS.minLat) * 100;

export function project(lng: number, lat: number): [number, number] {
  return [(lng - BOUNDS.minLng) * KX * 100, (BOUNDS.maxLat - lat) * 100];
}

export function featurePath(f: CountyFeature) {
  const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) as number[][][][];
  return polys
    .map((poly) => poly.map((ring) => ring.map(([x, y], i) => `${i ? 'L' : 'M'}${project(x, y).map((v) => v.toFixed(1)).join(',')}`).join('') + 'Z').join(''))
    .join('');
}

export function useCountyPaths() {
  const { counties } = useContext(GeoContext);
  return useMemo(() => counties.map((f) => ({ fips: f.properties.fips, name: f.properties.name, d: featurePath(f), centroid: f.properties.centroid })), [counties]);
}

/** Locator thumbnail used when a listing has no photo. */
export function ParcelThumb({ listing }: { listing: Listing }) {
  const paths = useCountyPaths();
  const [px, py] = project(listing.lng, listing.lat);
  const tierFill = TIER_STYLE[listing.checks.legal.tier].fill;
  // Zoomed window (~2.4° tall) around the parcel, kept inside the state bounds.
  const vh = 240;
  const vw = vh * 2.1;
  const vx = Math.min(Math.max(px - vw / 2, 0), MAP_W - vw);
  const vy = Math.min(Math.max(py - vh / 2, 0), MAP_H - vh);
  const sel = paths.find((p) => p.fips === listing.countyFips);
  return (
    <div className="h-full w-full bg-[#dfe9ef]">
      <svg viewBox={`${vx} ${vy} ${vw} ${vh}`} preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden>
        {paths.map((p) => (
          <path key={p.fips} d={p.d} fill={p.fips === listing.countyFips ? tierFill : '#f3f1ea'} fillOpacity={p.fips === listing.countyFips ? 0.85 : 1} stroke="#cfcabd" strokeWidth={0.8} />
        ))}
        {sel && <path d={sel.d} fill="none" stroke="#1c1917" strokeWidth={2} />}
        {sel && (
          <text x={project(...sel.centroid)[0]} y={project(...sel.centroid)[1] - 12} textAnchor="middle" fontSize={13} fontWeight={600} fill="#1c1917" opacity={0.75}>
            {sel.name}
          </text>
        )}
        <circle cx={px} cy={py} r={10} fill="#1c1917" fillOpacity={0.18} />
        <circle cx={px} cy={py} r={4.5} fill={listing.listingType === 'rv-lot' ? '#0369a1' : '#1c1917'} stroke="#fff" strokeWidth={2} />
      </svg>
    </div>
  );
}
