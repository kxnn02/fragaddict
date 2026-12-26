import { and, asc, eq, inArray, or } from 'drizzle-orm';
import { getDb } from '@/db';
import { fragrances, houses, inspiredByLinks, similarityVotes } from '@/db/schema';
import {
  inferWearContextsFromProfile,
  isValidOriginFilter,
  isValidPriceTier,
  isValidWearContext,
  type Concentration,
  type FragranceNotes,
  type HouseOriginTier,
  type ImageFraming,
  type PerformanceVsOriginal,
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

export type LinkedFragranceSummary = {
  id: string;
  slug: string;
  name: string;
  concentration: Concentration;
  priceTier: PriceTier;
  imageUrl: string | null;
  imageFraming: ImageFraming;
  imageWidePad: boolean;
  imageSoftBg: boolean;
  house: {
    id: string;
    slug: string;
    name: string;
    originTier: HouseOriginTier;
  };
};

export type FragranceInspiredByItem = {
  id: string;
  direction: 'inspired-by' | 'alternative';
  linkVerified: boolean;
  verificationNote: string | null;
  closenessScore: number | null;
  performanceVsOriginal: PerformanceVsOriginal | null;
  ratingCount: number;
  fragrance: LinkedFragranceSummary;
};

export type FragranceSimilarityItem = {
  id: string;
  rationale: string | null;
  voteCount: number;
  fragrance: LinkedFragranceSummary;
};

export type FragranceDetail = {
  id: string;
  slug: string;
  name: string;
  concentration: Concentration;
  launchYear: number | null;
  priceTier: PriceTier;
  accords: string[];
  notes: FragranceNotes;
  description: string;
  whereToSniff: string | null;
  imageUrl: string | null;
  imageFraming: ImageFraming;
  imageWidePad: boolean;
  imageSoftBg: boolean;
  needsSpotCheck: boolean;
  spotCheckNote: string | null;
  sources: string[];
  inferredWearContexts: WearContext[];
  house: {
    id: string;
    slug: string;
    name: string;
    originTier: HouseOriginTier;
    country: string;
    foundedYear: number | null;
    summary: string;
    whereToSniff: string[];
    sources: string[];
  };
  inspiredByOriginals: FragranceInspiredByItem[];
  inspiredByAlternatives: FragranceInspiredByItem[];
  similarityVotes: FragranceSimilarityItem[];
};

export type HouseDetail = {
  id: string;
  slug: string;
  name: string;
  originTier: HouseOriginTier;
  country: string;
  foundedYear: number | null;
  summary: string;
  whereToSniff: string[];
  sources: string[];
  fragrances: DiscoverSpecimen[];
};

export async function getFragranceDetailBySlug(
  slug: string,
): Promise<FragranceDetail | null> {
  const db = getDb();

  const [row] = await db
    .select({
      id: fragrances.id,
      slug: fragrances.slug,
      name: fragrances.name,
      concentration: fragrances.concentration,
      launchYear: fragrances.launchYear,
      priceTier: fragrances.priceTier,
      accords: fragrances.accords,
      notes: fragrances.notes,
      description: fragrances.description,
      whereToSniff: fragrances.whereToSniff,
      imageUrl: fragrances.imageUrl,
      imageFraming: fragrances.imageFraming,
      imageWidePad: fragrances.imageWidePad,
      imageSoftBg: fragrances.imageSoftBg,
      needsSpotCheck: fragrances.needsSpotCheck,
      spotCheckNote: fragrances.spotCheckNote,
      sources: fragrances.sources,
      houseId: houses.id,
      houseSlug: houses.slug,
      houseName: houses.name,
      houseOriginTier: houses.originTier,
      houseCountry: houses.country,
      houseFoundedYear: houses.foundedYear,
      houseSummary: houses.summary,
      houseWhereToSniff: houses.whereToSniff,
      houseSources: houses.sources,
    })
    .from(fragrances)
    .innerJoin(houses, eq(fragrances.houseId, houses.id))
    .where(and(eq(fragrances.slug, slug), publishedFragrancesWhere()))
    .limit(1);

  if (!row) return null;

  const [linkRows, simRows] = await Promise.all([
    db
      .select({
        id: inspiredByLinks.id,
        inspiredFragranceId: inspiredByLinks.inspiredFragranceId,
        originalFragranceId: inspiredByLinks.originalFragranceId,
        linkVerified: inspiredByLinks.linkVerified,
        verificationNote: inspiredByLinks.verificationNote,
        closenessScore: inspiredByLinks.closenessScore,
        performanceVsOriginal: inspiredByLinks.performanceVsOriginal,
        ratingCount: inspiredByLinks.ratingCount,
      })
      .from(inspiredByLinks)
      .where(
        or(
          eq(inspiredByLinks.inspiredFragranceId, row.id),
          eq(inspiredByLinks.originalFragranceId, row.id),
        ),
      ),
    db
      .select({
        id: similarityVotes.id,
        fragranceAId: similarityVotes.fragranceAId,
        fragranceBId: similarityVotes.fragranceBId,
        rationale: similarityVotes.rationale,
        voteCount: similarityVotes.voteCount,
      })
      .from(similarityVotes)
      .where(
        or(
          eq(similarityVotes.fragranceAId, row.id),
          eq(similarityVotes.fragranceBId, row.id),
        ),
      ),
  ]);

  const otherIdSet = new Set<string>();
  for (const link of linkRows) {
    const otherId =
      link.inspiredFragranceId === row.id
        ? link.originalFragranceId
        : link.inspiredFragranceId;
    if (otherId !== row.id) otherIdSet.add(otherId);
  }
  for (const sim of simRows) {
    const otherId = sim.fragranceAId === row.id ? sim.fragranceBId : sim.fragranceAId;
    if (otherId !== row.id) otherIdSet.add(otherId);
  }

  const otherById = new Map<string, LinkedFragranceSummary>();
  if (otherIdSet.size > 0) {
    const otherRows = await db
      .select({
        id: fragrances.id,
        slug: fragrances.slug,
        name: fragrances.name,
        concentration: fragrances.concentration,
        priceTier: fragrances.priceTier,
        imageUrl: fragrances.imageUrl,
        imageFraming: fragrances.imageFraming,
        imageWidePad: fragrances.imageWidePad,
        imageSoftBg: fragrances.imageSoftBg,
        houseId: houses.id,
        houseSlug: houses.slug,
        houseName: houses.name,
        houseOriginTier: houses.originTier,
      })
      .from(fragrances)
      .innerJoin(houses, eq(fragrances.houseId, houses.id))
      .where(and(inArray(fragrances.id, Array.from(otherIdSet)), publishedFragrancesWhere()));

    for (const other of otherRows) {
      otherById.set(other.id, {
        id: other.id,
        slug: other.slug,
        name: other.name,
        concentration: other.concentration,
        priceTier: other.priceTier,
        imageUrl: other.imageUrl,
        imageFraming: other.imageFraming,
        imageWidePad: other.imageWidePad,
        imageSoftBg: other.imageSoftBg,
        house: {
          id: other.houseId,
          slug: other.houseSlug,
          name: other.houseName,
          originTier: other.houseOriginTier,
        },
      });
    }
  }

  const inspiredByOriginals: FragranceInspiredByItem[] = [];
  const inspiredByAlternatives: FragranceInspiredByItem[] = [];

  for (const link of linkRows) {
    const isClone = link.inspiredFragranceId === row.id;
    const otherId = isClone ? link.originalFragranceId : link.inspiredFragranceId;
    const other = otherById.get(otherId);
    if (!other) continue;

    const item: FragranceInspiredByItem = {
      id: link.id,
      direction: isClone ? 'inspired-by' : 'alternative',
      linkVerified: link.linkVerified,
      verificationNote: link.verificationNote,
      closenessScore: link.closenessScore,
      performanceVsOriginal: link.performanceVsOriginal,
      ratingCount: link.ratingCount,
      fragrance: other,
    };

    if (isClone) {
      inspiredByOriginals.push(item);
    } else {
      inspiredByAlternatives.push(item);
    }
  }

  inspiredByOriginals.sort((a, b) => a.fragrance.name.localeCompare(b.fragrance.name));
  inspiredByAlternatives.sort((a, b) => a.fragrance.name.localeCompare(b.fragrance.name));

  const similarities: FragranceSimilarityItem[] = [];
  for (const sim of simRows) {
    const otherId = sim.fragranceAId === row.id ? sim.fragranceBId : sim.fragranceAId;
    const other = otherById.get(otherId);
    if (!other) continue;

    similarities.push({
      id: sim.id,
      rationale: sim.rationale,
      voteCount: sim.voteCount,
      fragrance: other,
    });
  }

  similarities.sort(
    (a, b) => b.voteCount - a.voteCount || a.fragrance.name.localeCompare(b.fragrance.name),
  );

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    concentration: row.concentration,
    launchYear: row.launchYear,
    priceTier: row.priceTier,
    accords: row.accords,
    notes: row.notes,
    description: row.description,
    whereToSniff: row.whereToSniff,
    imageUrl: row.imageUrl,
    imageFraming: row.imageFraming,
    imageWidePad: row.imageWidePad,
    imageSoftBg: row.imageSoftBg,
    needsSpotCheck: row.needsSpotCheck,
    spotCheckNote: row.spotCheckNote,
    sources: row.sources,
    inferredWearContexts: inferWearContextsFromProfile(row.accords, row.concentration),
    house: {
      id: row.houseId,
      slug: row.houseSlug,
      name: row.houseName,
      originTier: row.houseOriginTier,
      country: row.houseCountry,
      foundedYear: row.houseFoundedYear,
      summary: row.houseSummary,
      whereToSniff: row.houseWhereToSniff,
      sources: row.houseSources,
    },
    inspiredByOriginals,
    inspiredByAlternatives,
    similarityVotes: similarities,
  };
}

export async function getHouseDetailBySlug(slug: string): Promise<HouseDetail | null> {
  const db = getDb();

  const [house] = await db
    .select({
      id: houses.id,
      slug: houses.slug,
      name: houses.name,
      originTier: houses.originTier,
      country: houses.country,
      foundedYear: houses.foundedYear,
      summary: houses.summary,
      whereToSniff: houses.whereToSniff,
      sources: houses.sources,
    })
    .from(houses)
    .where(eq(houses.slug, slug))
    .limit(1);

  if (!house) return null;

  const lineupRows = await db
    .select({
      id: fragrances.id,
      slug: fragrances.slug,
      name: fragrances.name,
      concentration: fragrances.concentration,
      priceTier: fragrances.priceTier,
      accords: fragrances.accords,
      notes: fragrances.notes,
      imageUrl: fragrances.imageUrl,
      imageFraming: fragrances.imageFraming,
      imageWidePad: fragrances.imageWidePad,
      imageSoftBg: fragrances.imageSoftBg,
      needsSpotCheck: fragrances.needsSpotCheck,
    })
    .from(fragrances)
    .where(and(eq(fragrances.houseId, house.id), publishedFragrancesWhere()))
    .orderBy(asc(fragrances.featuredOrder), asc(fragrances.name));

  const inspiredTargetById = new Map<string, string>();
  const dupeCountById = new Map<string, number>();

  if (lineupRows.length > 0) {
    const lineupIds = lineupRows.map((row) => row.id);
    const linkRows = await db
      .select({
        inspiredFragranceId: inspiredByLinks.inspiredFragranceId,
        originalFragranceId: inspiredByLinks.originalFragranceId,
      })
      .from(inspiredByLinks)
      .where(
        or(
          inArray(inspiredByLinks.inspiredFragranceId, lineupIds),
          inArray(inspiredByLinks.originalFragranceId, lineupIds),
        ),
      );

    const linkedIdSet = new Set<string>();
    for (const link of linkRows) {
      linkedIdSet.add(link.inspiredFragranceId);
      linkedIdSet.add(link.originalFragranceId);
    }

    if (linkedIdSet.size > 0) {
      const publishedLinked = await db
        .select({ id: fragrances.id, name: fragrances.name })
        .from(fragrances)
        .where(
          and(inArray(fragrances.id, Array.from(linkedIdSet)), publishedFragrancesWhere()),
        );

      const publishedNameById = new Map<string, string>();
      for (const item of publishedLinked) {
        publishedNameById.set(item.id, item.name);
      }

      for (const link of linkRows) {
        const originalName = publishedNameById.get(link.originalFragranceId);
        if (!originalName || !publishedNameById.has(link.inspiredFragranceId)) {
          continue;
        }
        if (!inspiredTargetById.has(link.inspiredFragranceId)) {
          inspiredTargetById.set(link.inspiredFragranceId, originalName);
        }
        dupeCountById.set(
          link.originalFragranceId,
          (dupeCountById.get(link.originalFragranceId) ?? 0) + 1,
        );
      }
    }
  }

  return {
    ...house,
    fragrances: lineupRows.map((row) => ({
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
        id: house.id,
        slug: house.slug,
        name: house.name,
        originTier: house.originTier,
      },
      inspiredTargetName: inspiredTargetById.get(row.id) ?? null,
      dupeCount: dupeCountById.get(row.id) ?? 0,
      inferredWearContexts: inferWearContextsFromProfile(row.accords, row.concentration),
    })),
  };
}
