import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  publishedFragrancesWhere,
  publishedHousesWhere,
} from '@/db/queries/catalog';
import {
  fragrances,
  houses,
  inspiredByLinks,
  reviews,
  shelfEntries,
} from '@/db/schema';
import {
  CONCENTRATIONS,
  HOUSE_ORIGIN_TIERS,
  PRICE_TIERS,
  WEAR_CONTEXTS,
  inferWearContextsFromProfile,
  type Concentration,
  type HouseOriginTier,
  type PriceTier,
  type WearContext,
} from '@/domain/catalog';
import type { CatalogSearchFilters, DupeFilter } from '@/domain/catalog-search';

export type FragranceScoreSummary = {
  /** Average rating on the 1–5 community scale (converted to 0–10 by ScoreRing scale="5"). */
  avgRating5: number | null;
  ratingCount: number;
  source: 'reviews' | 'shelf' | 'none';
};

export type CatalogFacetCounts = {
  totalPublished: number;
  origin: Record<HouseOriginTier | 'Global', number>;
  price: Record<PriceTier, number>;
  concentration: Record<Concentration, number>;
  dupe: Record<DupeFilter, number>;
  wear: Record<WearContext, number>;
};

const GLOBAL_ORIGIN_SET = new Set<HouseOriginTier>([
  'Global Niche',
  'Global Designer',
  'Mass-Market',
]);

/**
 * Fetches aggregated community rating summaries for a list of published fragrance IDs.
 * Prefers visible community Reviews; falls back to public collector Shelf ratings
 * (never selecting or touching private notes).
 */
export async function getFragranceScoreSummaries(
  fragranceIds: readonly string[],
): Promise<Record<string, FragranceScoreSummary>> {
  const uniqueIds = Array.from(new Set(fragranceIds));
  if (uniqueIds.length === 0) return {};

  const db = getDb();

  const [reviewRows, shelfRows] = await Promise.all([
    db
      .select({
        fragranceId: reviews.fragranceId,
        avgRating: sql<number>`avg(${reviews.rating})::double precision`,
        ratingCount: sql<number>`count(*)::int`,
      })
      .from(reviews)
      .innerJoin(fragrances, eq(reviews.fragranceId, fragrances.id))
      .where(
        and(
          inArray(reviews.fragranceId, uniqueIds),
          eq(reviews.status, 'visible'),
          publishedFragrancesWhere(),
        ),
      )
      .groupBy(reviews.fragranceId),
    db
      .select({
        fragranceId: shelfEntries.fragranceId,
        avgRating: sql<number>`avg(${shelfEntries.personalRating})::double precision`,
        ratingCount: sql<number>`count(*)::int`,
      })
      .from(shelfEntries)
      .innerJoin(fragrances, eq(shelfEntries.fragranceId, fragrances.id))
      .where(
        and(
          inArray(shelfEntries.fragranceId, uniqueIds),
          isNotNull(shelfEntries.personalRating),
          publishedFragrancesWhere(),
        ),
      )
      .groupBy(shelfEntries.fragranceId),
  ]);

  const result: Record<string, FragranceScoreSummary> = {};

  for (const row of shelfRows) {
    if (row.ratingCount > 0 && Number.isFinite(row.avgRating)) {
      result[row.fragranceId] = {
        avgRating5: Math.round(row.avgRating * 100) / 100,
        ratingCount: row.ratingCount,
        source: 'shelf',
      };
    }
  }

  for (const row of reviewRows) {
    if (row.ratingCount > 0 && Number.isFinite(row.avgRating)) {
      result[row.fragranceId] = {
        avgRating5: Math.round(row.avgRating * 100) / 100,
        ratingCount: row.ratingCount,
        source: 'reviews',
      };
    }
  }

  return result;
}

/**
 * Computes live cross-filtered facet counts for the /catalog desktop sidebar rail.
 * Enforces publishedFragrancesWhere() and publishedHousesWhere() (Contract #1).
 */
export async function getCatalogFacetCounts(
  filters: CatalogSearchFilters,
): Promise<CatalogFacetCounts> {
  const db = getDb();

  const [publishedRows, linkRows] = await Promise.all([
    db
      .select({
        id: fragrances.id,
        originTier: houses.originTier,
        priceTier: fragrances.priceTier,
        concentration: fragrances.concentration,
        accords: fragrances.accords,
      })
      .from(fragrances)
      .innerJoin(houses, eq(fragrances.houseId, houses.id))
      .where(and(publishedFragrancesWhere(), publishedHousesWhere())),
    db
      .select({
        inspiredFragranceId: inspiredByLinks.inspiredFragranceId,
        originalFragranceId: inspiredByLinks.originalFragranceId,
      })
      .from(inspiredByLinks),
  ]);

  const publishedIdSet = new Set(publishedRows.map((row) => row.id));
  const hasDupesSet = new Set<string>();
  const isDupeSet = new Set<string>();

  for (const link of linkRows) {
    if (
      publishedIdSet.has(link.inspiredFragranceId) &&
      publishedIdSet.has(link.originalFragranceId)
    ) {
      hasDupesSet.add(link.originalFragranceId);
      isDupeSet.add(link.inspiredFragranceId);
    }
  }

  const enriched = publishedRows.map((row) => ({
    ...row,
    wearContexts: inferWearContextsFromProfile(row.accords, row.concentration),
    hasDupes: hasDupesSet.has(row.id),
    isDupe: isDupeSet.has(row.id),
  }));

  function matchesOtherFilters(
    row: (typeof enriched)[number],
    exclude: 'origin' | 'price' | 'concentration' | 'dupe' | 'wear',
  ): boolean {
    if (exclude !== 'origin' && filters.origin) {
      if (filters.origin === 'Global') {
        if (!GLOBAL_ORIGIN_SET.has(row.originTier)) return false;
      } else if (row.originTier !== filters.origin) {
        return false;
      }
    }
    if (exclude !== 'price' && filters.price && row.priceTier !== filters.price) {
      return false;
    }
    if (
      exclude !== 'concentration' &&
      filters.concentration &&
      row.concentration !== filters.concentration
    ) {
      return false;
    }
    if (exclude !== 'dupe' && filters.dupe) {
      if (filters.dupe === 'has-dupes' && !row.hasDupes) return false;
      if (filters.dupe === 'is-dupe' && !row.isDupe) return false;
      if (filters.dupe === 'any' && !row.hasDupes && !row.isDupe) return false;
    }
    if (exclude !== 'wear' && filters.wear && !row.wearContexts.includes(filters.wear)) {
      return false;
    }
    return true;
  }

  const originCounts = Object.fromEntries([
    ...HOUSE_ORIGIN_TIERS.map((tier) => [tier, 0]),
    ['Global', 0],
  ]) as Record<HouseOriginTier | 'Global', number>;

  const priceCounts = Object.fromEntries(
    PRICE_TIERS.map((tier) => [tier, 0]),
  ) as Record<PriceTier, number>;

  const concentrationCounts = Object.fromEntries(
    CONCENTRATIONS.map((c) => [c, 0]),
  ) as Record<Concentration, number>;

  const dupeCounts: Record<DupeFilter, number> = {
    'has-dupes': 0,
    'is-dupe': 0,
    any: 0,
  };

  const wearCounts = Object.fromEntries(
    WEAR_CONTEXTS.map((ctx) => [ctx, 0]),
  ) as Record<WearContext, number>;

  for (const row of enriched) {
    if (matchesOtherFilters(row, 'origin')) {
      originCounts[row.originTier] += 1;
      if (GLOBAL_ORIGIN_SET.has(row.originTier)) {
        originCounts.Global += 1;
      }
    }
    if (matchesOtherFilters(row, 'price') && row.priceTier) {
      priceCounts[row.priceTier] += 1;
    }
    if (matchesOtherFilters(row, 'concentration')) {
      concentrationCounts[row.concentration] += 1;
    }
    if (matchesOtherFilters(row, 'dupe')) {
      if (row.hasDupes) dupeCounts['has-dupes'] += 1;
      if (row.isDupe) dupeCounts['is-dupe'] += 1;
      if (row.hasDupes || row.isDupe) dupeCounts.any += 1;
    }
    if (matchesOtherFilters(row, 'wear')) {
      for (const ctx of row.wearContexts) {
        wearCounts[ctx] += 1;
      }
    }
  }

  return {
    totalPublished: enriched.length,
    origin: originCounts,
    price: priceCounts,
    concentration: concentrationCounts,
    dupe: dupeCounts,
    wear: wearCounts,
  };
}
