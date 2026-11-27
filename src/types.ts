export type Tier = 'allowed' | 'seasonal' | 'short' | 'moratorium' | 'prohibited' | 'unknown';
export type ListingType = 'raw-land' | 'rv-lot';
export type UtilityState = 'yes' | 'likely' | 'nearby' | 'unknown' | 'no';

export interface Listing {
  id: string;
  source: string;
  sourceUrl: string | null;
  title: string;
  address: string;
  city: string | null;
  zip: string | null;
  county: string;
  countyFips: string;
  countyApproximate: boolean;
  lat: number;
  lng: number;
  price: number;
  previousPrice: number | null;
  acres: number;
  pricePerAcre: number | null;
  listingType: ListingType;
  description: string;
  images: string[];
  daysOnMarket: number | null;
  firstSeenAt: string;
  isSample: boolean;
  checks: {
    legal: {
      tier: Tier;
      label: string;
      score: number;
      summary: string;
      requires: string[];
      maxDaysPerYear: number | null;
      source: string | null;
      confidence: string;
      viaRvLot: boolean;
      lotNote?: string;
      inCity?: string;
    };
    access: { status: string; score: number; notes: string[] };
    environment: {
      wetlands: { status: string; pct: number | null; types: string[] };
      flood: { zone: string; sfhaPct: number | null };
      score: number;
      notes: string[];
    };
    climate: { freezeNightsEst: number; usableMonths: number; band: string; score: number };
    utilities: { power: UtilityState; water: UtilityState; wastewater: UtilityState; score: number };
    deal: { median: number | null; basis?: 'per-acre' | 'per-lot'; deltaPct: number | null; score: number };
    parcelSource: string;
    parcelId: string | null;
    siteCheckedAt: string | null;
  };
  scores: { overall: number; site: number; legal: number; access: number; environment: number; climate: number; utilities: number; deal: number };
  rank: string;
  dealBreakers: string[];
  excluded: boolean;
}

export interface Feed {
  generatedAt: string;
  edition: number;
  provider: string;
  isSample: boolean;
  counts: { total: number; included: number; excluded: number; rvLots: number; rawLand: number; added: number; removed: number };
  listings: Listing[];
}

export interface CountyRule {
  fips: string;
  name: string;
  tier: Exclude<Tier, 'unknown'>;
  summary: string;
  requires: string[];
  maxDaysPerYear?: number;
  source: string;
  confidence: 'official' | 'secondary' | 'news';
}

export interface CountyRules {
  lastReviewed: string;
  disclaimer: string;
  tiers: Record<Exclude<Tier, 'unknown'>, { label: string; score: number; description: string }>;
  rvLotOverride: { score: number; note: string };
  counties: CountyRule[];
}

export interface CountyFeature {
  type: 'Feature';
  id: string;
  properties: { fips: string; name: string; centroid: [number, number] };
  geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: number[][][] | number[][][][] };
}

export type SortKey = 'overall' | 'price-asc' | 'ppa-asc' | 'climate' | 'newest' | 'acres-desc';
export type LegalFilter = 'allowed' | 'seasonal' | 'any' ;

export interface Filters {
  query: string;
  type: 'all' | ListingType;
  legal: LegalFilter;
  county: string | null;
  maxPrice: number;
  minAcres: number;
  frontageOnly: boolean;
  powerOnly: boolean;
  dryOnly: boolean;
  savedOnly: boolean;
  showExcluded: boolean;
  sort: SortKey;
}
