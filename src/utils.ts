import type { Tier, UtilityState } from './types';

export const money = (n: number | null | undefined) =>
  n == null ? '—' : n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(2)}M` : `$${Math.round(n).toLocaleString('en-US')}`;

export const acresLabel = (a: number) => (a < 1 ? `${a.toFixed(2)} ac` : `${a % 1 === 0 ? a : a.toFixed(1)} ac`);

export const TIER_STYLE: Record<Tier, { dot: string; chip: string; fill: string; label: string }> = {
  allowed: { dot: 'bg-emerald-600', chip: 'bg-emerald-50 text-emerald-800 ring-emerald-200', fill: '#059669', label: 'RV living allowed' },
  seasonal: { dot: 'bg-lime-600', chip: 'bg-lime-50 text-lime-800 ring-lime-200', fill: '#84cc16', label: 'Seasonal / permit' },
  short: { dot: 'bg-amber-500', chip: 'bg-amber-50 text-amber-800 ring-amber-200', fill: '#f59e0b', label: 'Short stays only' },
  moratorium: { dot: 'bg-orange-600', chip: 'bg-orange-50 text-orange-800 ring-orange-200', fill: '#ea580c', label: 'In flux' },
  prohibited: { dot: 'bg-stone-400', chip: 'bg-stone-100 text-stone-700 ring-stone-200', fill: '#d6d3d1', label: 'Parks only' },
  unknown: { dot: 'bg-stone-300', chip: 'bg-stone-100 text-stone-600 ring-stone-200', fill: '#e7e5e4', label: 'Unknown' },
};

export const TIER_ORDER: Tier[] = ['allowed', 'seasonal', 'short', 'moratorium', 'prohibited'];

export function scoreColor(score: number) {
  if (score >= 80) return '#047857';
  if (score >= 65) return '#4d7c0f';
  if (score >= 50) return '#b45309';
  return '#78716c';
}

export const UTIL_LABEL: Record<UtilityState, string> = {
  yes: 'On site',
  likely: 'Likely',
  nearby: 'At road',
  unknown: 'Unknown',
  no: 'None',
};

export const ACCESS_LABEL: Record<string, string> = {
  frontage: 'Road frontage',
  'frontage-claimed': 'Frontage (per listing)',
  'near-road': 'Road nearby',
  'private-only': 'Private road / easement',
  'no-road-found': 'No road found',
  landlocked: 'Landlocked',
  unknown: 'Access unknown',
};

export const WETLAND_LABEL: Record<string, string> = {
  none: 'No mapped wetlands',
  'claimed-none': 'No wetlands (per listing)',
  partial: 'Some wetland',
  significant: 'Large wetland share',
  mostly: 'Mostly wetland',
  mentioned: 'Wetlands mentioned',
  unknown: 'Wetlands unchecked',
};

export function floodLabel(zone: string) {
  if (zone === 'X') return 'Flood zone X';
  if (zone === 'X500') return 'Zone X (0.2%)';
  if (zone === 'unknown' || zone === 'unmapped') return 'Flood unchecked';
  return `Flood zone ${zone}`;
}

export const isFloodRisk = (zone: string) => ['A', 'AE', 'AH', 'AO', 'V', 'VE'].includes(zone);

export function daysAgo(iso: string) {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
}

export function loadSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

export function saveSet(key: string, set: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify([...set]));
  } catch {
    /* storage unavailable */
  }
}
