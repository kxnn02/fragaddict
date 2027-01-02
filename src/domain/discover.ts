import type { HouseOriginTier, WearContext } from '@/domain/catalog';
import {
  CATALOG_SEARCH_PLACEHOLDER,
  parseDupeFilter,
} from '@/domain/catalog-search';

export const DISCOVER_SEARCH_PLACEHOLDER = CATALOG_SEARCH_PLACEHOLDER;

export const FILIPINO_HOUSE_ORIGIN_TIERS: readonly HouseOriginTier[] = [
  'Filipino Artisan',
  'Filipino Inspired-By',
] as const;

export const FILIPINO_SPOTLIGHT_PRIORITY_SLUGS = [
  'wren-atelier',
  'symmetry-lab',
  'simoy-ng-haraya',
] as const;

const FILIPINO_ORIGIN_SET = new Set<HouseOriginTier>(FILIPINO_HOUSE_ORIGIN_TIERS);
const PRIORITY_INDEX = new Map<string, number>(
  FILIPINO_SPOTLIGHT_PRIORITY_SLUGS.map((slug, index) => [slug, index]),
);

export function selectFilipinoSpotlightHouses<
  T extends {
    slug: string;
    name: string;
    originTier: HouseOriginTier;
    fragranceCount: number;
  },
>(candidates: readonly T[], limit = 3): T[] {
  const maxItems = Math.max(0, Math.trunc(limit));
  if (maxItems === 0) return [];

  const eligible = candidates.filter(
    (house) => FILIPINO_ORIGIN_SET.has(house.originTier) && house.fragranceCount > 0,
  );

  return eligible
    .slice()
    .sort((a, b) => {
      const aPriority = PRIORITY_INDEX.get(a.slug);
      const bPriority = PRIORITY_INDEX.get(b.slug);
      if (aPriority !== undefined && bPriority !== undefined) {
        return aPriority - bPriority;
      }
      if (aPriority !== undefined) return -1;
      if (bPriority !== undefined) return 1;
      if (b.fragranceCount !== a.fragranceCount) {
        return b.fragranceCount - a.fragranceCount;
      }
      return a.name.localeCompare(b.name);
    })
    .slice(0, maxItems);
}

export function selectPopularAlternatives<
  T extends {
    closenessScore: number | null;
    ratingCount: number;
    inspiredName: string;
  },
>(candidates: readonly T[], limit = 4): T[] {
  const maxItems = Math.max(0, Math.trunc(limit));
  if (maxItems === 0) return [];

  return candidates
    .slice()
    .sort((a, b) => {
      if (b.ratingCount !== a.ratingCount) {
        return b.ratingCount - a.ratingCount;
      }
      const aScore = a.closenessScore ?? -1;
      const bScore = b.closenessScore ?? -1;
      if (bScore !== aScore) {
        return bScore - aScore;
      }
      return a.inspiredName.localeCompare(b.inspiredName);
    })
    .slice(0, maxItems);
}

export type DiscoverFilterParams = {
  q?: string;
  wear?: string;
  origin?: string;
  price?: string;
  dupe?: string;
};

export function toggleWearContextFilter(
  currentWear: string,
  clickedWear: WearContext,
): string {
  return currentWear === clickedWear ? '' : clickedWear;
}

export function buildDiscoverFilterHref(next: DiscoverFilterParams): string {
  const params = new URLSearchParams();
  const q = next.q?.trim() ?? '';
  if (q) params.set('q', q);
  if (next.wear && next.wear !== 'All') params.set('wear', next.wear);
  if (next.origin && next.origin !== 'All') params.set('origin', next.origin);
  if (next.price && next.price !== 'All') params.set('price', next.price);
  if (next.dupe && next.dupe !== 'All') {
    const parsedDupe = parseDupeFilter(next.dupe);
    if (parsedDupe) params.set('dupe', parsedDupe);
  }
  const qs = params.toString();
  return qs ? `/?${qs}` : '/';
}
