import { asc, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { fragrances, houses, inspiredByLinks } from '@/db/schema';
import {
  inferWearContextsFromProfile,
  isValidOriginFilter,
  isValidPriceTier,
  isValidWearContext,
  type Concentration,
  type FragranceNotes,
  type HouseOriginTier,
  type ImageFraming,
  type PriceTier,
  type WearContext,
} from '@/domain/catalog';

/**
 * Cross-ticket contract #1:
 * Every public catalog, search, and Copilot query must include this predicate
 * so Pending / Rejected / Merged Catalog Submissions never leak publicly.
 */
export function publishedFragrancesWhere() {
  return eq(fragrances.status, 'published');
}

export type DiscoverFilters = {
  q?: string;
  wear?: string;
  origin?: string;
  price?: string;
  dupe?: boolean;
};

export type DiscoverSpecimen = {
  id: string;
  slug: string;
  name: string;
  concentration: Concentration;
  priceTier: PriceTier;
  accords: string[];
  notes: FragranceNotes;
  imageUrl: string | null;
  imageFraming: ImageFraming;
  imageWidePad: boolean;
  imageSoftBg: boolean;
  needsSpotCheck: boolean;
  house: {
    id: string;
    slug: string;
    name: string;
    originTier: HouseOriginTier;
  };
  inspiredTargetName: string | null;
  dupeCount: number;
  inferredWearContexts: WearContext[];
};

export type DiscoverCatalogResult = {
  items: DiscoverSpecimen[];
  totalPublished: number;
};

const GLOBAL_ORIGIN_TIERS = new Set<HouseOriginTier>([
  'Global Niche',
  'Global Designer',
  'Mass-Market',
]);

export async function getDiscoverCatalog(
  filters: DiscoverFilters = {},
): Promise<DiscoverCatalogResult> {
  const db = getDb();

  const [rows, linkRows] = await Promise.all([
    db
      .select({
        id: fragrances.id,
        slug: fragrances.slug,
        name: fragrances.name,
        aliases: fragrances.aliases,
        concentration: fragrances.concentration,
        priceTier: fragrances.priceTier,
        accords: fragrances.accords,
        notes: fragrances.notes,
        imageUrl: fragrances.imageUrl,
        imageFraming: fragrances.imageFraming,
        imageWidePad: fragrances.imageWidePad,
        imageSoftBg: fragrances.imageSoftBg,
        needsSpotCheck: fragrances.needsSpotCheck,
        houseId: houses.id,
        houseSlug: houses.slug,
        houseName: houses.name,
        houseOriginTier: houses.originTier,
      })
      .from(fragrances)
      .innerJoin(houses, eq(fragrances.houseId, houses.id))
      .where(publishedFragrancesWhere())
      .orderBy(asc(fragrances.featuredOrder), asc(fragrances.name)),
    db
      .select({
        inspiredFragranceId: inspiredByLinks.inspiredFragranceId,
        originalFragranceId: inspiredByLinks.originalFragranceId,
      })
      .from(inspiredByLinks),
  ]);

  const nameById = new Map<string, string>();
  for (const row of rows) {
    nameById.set(row.id, row.name);
  }

  const inspiredTargetById = new Map<string, string>();
  const dupeCountById = new Map<string, number>();

  for (const link of linkRows) {
    const originalName = nameById.get(link.originalFragranceId);
    if (originalName && nameById.has(link.inspiredFragranceId)) {
      if (!inspiredTargetById.has(link.inspiredFragranceId)) {
        inspiredTargetById.set(link.inspiredFragranceId, originalName);
      }
      dupeCountById.set(
        link.originalFragranceId,
        (dupeCountById.get(link.originalFragranceId) ?? 0) + 1,
      );
    }
  }

  const query = filters.q?.trim().toLowerCase() ?? '';
  const originFilter = isValidOriginFilter(filters.origin) ? filters.origin : undefined;
  const priceFilter = isValidPriceTier(filters.price) ? filters.price : undefined;
  const wearFilter = isValidWearContext(filters.wear) ? filters.wear : undefined;
  const dupeOnly = Boolean(filters.dupe);

  const items: DiscoverSpecimen[] = [];

  for (const row of rows) {
    const inspiredTargetName = inspiredTargetById.get(row.id) ?? null;
    const dupeCount = dupeCountById.get(row.id) ?? 0;
    const inferredWearContexts = inferWearContextsFromProfile(row.accords, row.concentration);

    if (query) {
      const haystack = [
        row.name,
        row.houseName,
        row.houseOriginTier,
        row.concentration,
        ...row.aliases,
        ...row.accords,
        ...row.notes.top,
        ...row.notes.heart,
        ...row.notes.base,
        inspiredTargetName ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) continue;
    }

    if (originFilter) {
      if (originFilter === 'Global') {
        if (!GLOBAL_ORIGIN_TIERS.has(row.houseOriginTier)) continue;
      } else if (row.houseOriginTier !== originFilter) {
        continue;
      }
    }

    if (priceFilter && row.priceTier !== priceFilter) continue;
    if (dupeOnly && !inspiredTargetName && dupeCount === 0) continue;
    if (wearFilter && !inferredWearContexts.includes(wearFilter)) continue;

    items.push({
      id: row.id,
      slug: row.slug,
      name: row.name,
      concentration: row.concentration,
      priceTier: row.priceTier,
      accords: row.accords,
      notes: row.notes,
      imageUrl: row.imageUrl,
      imageFraming: row.imageFraming,
      imageWidePad: row.imageWidePad,
      imageSoftBg: row.imageSoftBg,
      needsSpotCheck: row.needsSpotCheck,
      house: {
        id: row.houseId,
        slug: row.houseSlug,
        name: row.houseName,
        originTier: row.houseOriginTier,
      },
      inspiredTargetName,
      dupeCount,
      inferredWearContexts,
    });
  }

  return {
    items,
    totalPublished: rows.length,
  };
}
