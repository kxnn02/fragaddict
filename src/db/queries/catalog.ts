import { and, asc, desc, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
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
import {
  CATALOG_PAGE_SIZE,
  DISCOVER_CURATED_LIMIT,
  computeCatalogPagination,
  escapeLikePattern,
  findMatchedAlias,
  isValidConcentration,
  normalizeSearchQuery,
  parseDupeFilter,
  type CatalogPagination,
  type CatalogSearchFilters,
  type DupeFilter,
} from '@/domain/catalog-search';
import {
  FILIPINO_HOUSE_ORIGIN_TIERS,
  selectFilipinoSpotlightHouses,
  selectPopularAlternatives,
} from '@/domain/discover';

/**
 * Cross-ticket contract #1:
 * Every public catalog, search, and Copilot query must include this predicate
 * so Pending / Rejected / Merged Catalog Submissions never leak publicly.
 */
export function publishedFragrancesWhere() {
  return eq(fragrances.status, 'published');
}

export function publishedHousesWhere() {
  return eq(houses.status, 'published');
}

export type DiscoverFilters = {
  q?: string;
  wear?: string;
  origin?: string;
  price?: string;
  dupe?: DupeFilter | boolean | string;
};

export type SearchCatalogOptions = {
  page?: number;
  pageSize?: number;
};

export type DiscoverSpecimen = {
  id: string;
  slug: string;
  name: string;
  concentration: Concentration;
  priceTier: PriceTier | null;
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
  totalMatched: number;
  pagination: CatalogPagination;
};

export type CatalogAutocompleteItem = {
  id: string;
  slug: string;
  name: string;
  houseName: string;
  houseSlug: string;
  concentration: Concentration;
  priceTier: PriceTier | null;
  imageUrl: string | null;
  imageFraming: ImageFraming;
  imageWidePad: boolean;
  imageSoftBg: boolean;
  matchedAlias: string | null;
};

const GLOBAL_ORIGIN_TIERS: HouseOriginTier[] = [
  'Global Niche',
  'Global Designer',
  'Mass-Market',
];

function buildTrgmSearchPredicate(q: string): SQL {
  const containsPattern = `%${escapeLikePattern(q)}%`;
  const exactOrSubstring = sql`(
    ${fragrances.name} ILIKE ${containsPattern} ESCAPE '!'
    OR ${houses.name} ILIKE ${containsPattern} ESCAPE '!'
    OR ${fragrances.aliasesText} ILIKE ${containsPattern} ESCAPE '!'
    OR (${houses.name} || ' ' || ${fragrances.name}) ILIKE ${containsPattern} ESCAPE '!'
  )`;

  if (q.length < 3) {
    return exactOrSubstring;
  }

  return sql`(
    ${exactOrSubstring}
    OR ${fragrances.name} % ${q}
    OR ${houses.name} % ${q}
    OR ${fragrances.aliasesText} % ${q}
    OR ${q} <% ${fragrances.name}
    OR ${q} <% ${houses.name}
    OR ${q} <% ${fragrances.aliasesText}
    OR word_similarity(${q}, ${fragrances.name}) >= 0.52
    OR word_similarity(${q}, ${houses.name}) >= 0.52
    OR word_similarity(${q}, ${fragrances.aliasesText}) >= 0.52
    OR similarity(${houses.name} || ' ' || ${fragrances.name}, ${q}) >= 0.35
    OR EXISTS (
      SELECT 1
      FROM jsonb_array_elements_text(${fragrances.accords}) AS a
      WHERE a ILIKE ${containsPattern} ESCAPE '!'
    )
    OR EXISTS (
      SELECT 1
      FROM jsonb_array_elements_text(
        COALESCE(${fragrances.notes}->'top', '[]'::jsonb)
        || COALESCE(${fragrances.notes}->'heart', '[]'::jsonb)
        || COALESCE(${fragrances.notes}->'base', '[]'::jsonb)
      ) AS n
      WHERE n ILIKE ${containsPattern} ESCAPE '!'
    )
  )`;
}

function buildTrgmSearchScore(q: string): SQL<number> {
  const escaped = escapeLikePattern(q);
  const containsPattern = `%${escaped}%`;
  const prefixPattern = `${escaped}%`;

  return sql<number>`(
    CASE
      WHEN lower(${fragrances.name}) = lower(${q}) THEN 4.0
      WHEN EXISTS (
        SELECT 1
        FROM unnest(${fragrances.aliases}) AS a
        WHERE lower(a) = lower(${q})
      ) THEN 3.8
      WHEN lower(${houses.name}) = lower(${q}) THEN 3.6
      WHEN ${fragrances.name} ILIKE ${prefixPattern} ESCAPE '!' THEN 2.4
      WHEN EXISTS (
        SELECT 1
        FROM unnest(${fragrances.aliases}) AS a
        WHERE a ILIKE ${prefixPattern} ESCAPE '!'
      ) THEN 2.2
      WHEN ${houses.name} ILIKE ${prefixPattern} ESCAPE '!' THEN 2.1
      WHEN ${fragrances.name} ILIKE ${containsPattern} ESCAPE '!' THEN 1.5
      WHEN (${houses.name} || ' ' || ${fragrances.name}) ILIKE ${containsPattern} ESCAPE '!' THEN 1.5
      WHEN ${fragrances.aliasesText} ILIKE ${containsPattern} ESCAPE '!' THEN 1.4
      WHEN ${houses.name} ILIKE ${containsPattern} ESCAPE '!' THEN 1.3
      ELSE 0.0
    END
    + GREATEST(
      similarity(${fragrances.name}, ${q}) * 1.4,
      similarity(${houses.name}, ${q}) * 1.2,
      similarity(${houses.name} || ' ' || ${fragrances.name}, ${q}) * 1.3,
      word_similarity(${q}, ${fragrances.name}) * 1.25,
      word_similarity(${q}, ${houses.name}) * 1.1,
      word_similarity(${q}, ${fragrances.aliasesText}) * 1.15
    )
  )`;
}

function buildDupePredicate(dupe: DupeFilter): SQL {
  const hasPublishedDupe = sql`EXISTS (
    SELECT 1
    FROM ${inspiredByLinks} AS ibl
    INNER JOIN ${fragrances} AS f_dupe ON f_dupe.id = ibl.inspired_fragrance_id
    WHERE ibl.original_fragrance_id = ${fragrances.id}
      AND f_dupe.status = 'published'
  )`;

  const isPublishedDupe = sql`EXISTS (
    SELECT 1
    FROM ${inspiredByLinks} AS ibl
    INNER JOIN ${fragrances} AS f_orig ON f_orig.id = ibl.original_fragrance_id
    WHERE ibl.inspired_fragrance_id = ${fragrances.id}
      AND f_orig.status = 'published'
  )`;

  if (dupe === 'has-dupes') return hasPublishedDupe;
  if (dupe === 'is-dupe') return isPublishedDupe;
  return sql`(${hasPublishedDupe} OR ${isPublishedDupe})`;
}

export async function searchCatalog(
  filters: CatalogSearchFilters = {},
  options: SearchCatalogOptions = {},
): Promise<DiscoverCatalogResult> {
  const db = getDb();

  const query = normalizeSearchQuery(filters.q);
  const originFilter = isValidOriginFilter(filters.origin) ? filters.origin : undefined;
  const priceFilter = isValidPriceTier(filters.price) ? filters.price : undefined;
  const concentrationFilter = isValidConcentration(filters.concentration)
    ? filters.concentration
    : undefined;
  const wearFilter = isValidWearContext(filters.wear) ? filters.wear : undefined;
  const dupeFilter = parseDupeFilter(filters.dupe);
  const requestedPage = options.page ?? 1;
  const requestedPageSize = options.pageSize ?? CATALOG_PAGE_SIZE;

  const conditions: SQL[] = [publishedFragrancesWhere(), publishedHousesWhere()];

  if (query) {
    conditions.push(buildTrgmSearchPredicate(query));
  }
  if (originFilter) {
    if (originFilter === 'Global') {
      conditions.push(inArray(houses.originTier, GLOBAL_ORIGIN_TIERS));
    } else {
      conditions.push(eq(houses.originTier, originFilter));
    }
  }
  if (priceFilter) {
    conditions.push(eq(fragrances.priceTier, priceFilter));
  }
  if (concentrationFilter) {
    conditions.push(eq(fragrances.concentration, concentrationFilter));
  }
  if (dupeFilter) {
    conditions.push(buildDupePredicate(dupeFilter));
  }

  const whereClause = and(...conditions);

  const orderBy = query
    ? [
        desc(buildTrgmSearchScore(query)),
        asc(fragrances.featuredOrder),
        asc(fragrances.name),
      ]
    : [asc(fragrances.featuredOrder), asc(fragrances.name)];

  const selectFields = {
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
  };

  let totalPublished = 0;
  let totalMatched = 0;
  let pagination: CatalogPagination;
  let pageRows: Array<{
    id: string;
    slug: string;
    name: string;
    aliases: string[];
    concentration: Concentration;
    priceTier: PriceTier | null;
    accords: string[];
    notes: FragranceNotes;
    imageUrl: string | null;
    imageFraming: ImageFraming;
    imageWidePad: boolean;
    imageSoftBg: boolean;
    needsSpotCheck: boolean;
    houseId: string;
    houseSlug: string;
    houseName: string;
    houseOriginTier: HouseOriginTier;
    inferredWearContexts: WearContext[];
  }>;

  if (wearFilter) {
    const [candidateRows, totalRows] = await Promise.all([
      db
        .select(selectFields)
        .from(fragrances)
        .innerJoin(houses, eq(fragrances.houseId, houses.id))
        .where(whereClause)
        .orderBy(...orderBy),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(fragrances)
        .where(publishedFragrancesWhere()),
    ]);

    totalPublished = totalRows[0]?.count ?? 0;

    const matchedRows = candidateRows
      .map((row) => ({
        ...row,
        inferredWearContexts: inferWearContextsFromProfile(row.accords, row.concentration),
      }))
      .filter((row) => row.inferredWearContexts.includes(wearFilter));

    totalMatched = matchedRows.length;
    pagination = computeCatalogPagination(totalMatched, requestedPage, requestedPageSize);
    const offset = (pagination.page - 1) * pagination.pageSize;
    pageRows = matchedRows.slice(offset, offset + pagination.pageSize);
  } else {
    const [matchedRowsCount, totalRows] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(fragrances)
        .innerJoin(houses, eq(fragrances.houseId, houses.id))
        .where(whereClause),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(fragrances)
        .where(publishedFragrancesWhere()),
    ]);

    totalPublished = totalRows[0]?.count ?? 0;
    totalMatched = matchedRowsCount[0]?.count ?? 0;
    pagination = computeCatalogPagination(totalMatched, requestedPage, requestedPageSize);

    if (totalMatched === 0) {
      pageRows = [];
    } else {
      const offset = (pagination.page - 1) * pagination.pageSize;
      const rows = await db
        .select(selectFields)
        .from(fragrances)
        .innerJoin(houses, eq(fragrances.houseId, houses.id))
        .where(whereClause)
        .orderBy(...orderBy)
        .limit(pagination.pageSize)
        .offset(offset);

      pageRows = rows.map((row) => ({
        ...row,
        inferredWearContexts: inferWearContextsFromProfile(row.accords, row.concentration),
      }));
    }
  }

  const inspiredTargetById = new Map<string, string>();
  const dupeCountById = new Map<string, number>();

  if (pageRows.length > 0) {
    const rowIds = pageRows.map((row) => row.id);
    const linkRows = await db
      .select({
        inspiredFragranceId: inspiredByLinks.inspiredFragranceId,
        originalFragranceId: inspiredByLinks.originalFragranceId,
      })
      .from(inspiredByLinks)
      .where(
        or(
          inArray(inspiredByLinks.inspiredFragranceId, rowIds),
          inArray(inspiredByLinks.originalFragranceId, rowIds),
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

  const items: DiscoverSpecimen[] = pageRows.map((row) => ({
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
    inspiredTargetName: inspiredTargetById.get(row.id) ?? null,
    dupeCount: dupeCountById.get(row.id) ?? 0,
    inferredWearContexts: row.inferredWearContexts,
  }));

  return {
    items,
    totalPublished,
    totalMatched,
    pagination,
  };
}

export async function getDiscoverCatalog(
  filters: DiscoverFilters = {},
  options: { limit?: number } = {},
): Promise<DiscoverCatalogResult> {
  const q = normalizeSearchQuery(filters.q);
  const dupe =
    typeof filters.dupe === 'boolean'
      ? filters.dupe
        ? 'any'
        : undefined
      : parseDupeFilter(filters.dupe);

  return searchCatalog(
    {
      q: q || undefined,
      wear: isValidWearContext(filters.wear) ? filters.wear : undefined,
      origin: isValidOriginFilter(filters.origin) ? filters.origin : undefined,
      price: isValidPriceTier(filters.price) ? filters.price : undefined,
      dupe,
    },
    {
      page: 1,
      pageSize: options.limit ?? DISCOVER_CURATED_LIMIT,
    },
  );
}

export async function searchCatalogAutocomplete(
  rawQuery: string,
  limit = 8,
): Promise<CatalogAutocompleteItem[]> {
  const q = normalizeSearchQuery(rawQuery);
  if (!q) return [];

  const parsedLimit = Number.isFinite(limit) ? Math.trunc(limit) : 8;
  const clampedLimit = Math.min(12, Math.max(1, parsedLimit));
  const db = getDb();

  const rows = await db
    .select({
      id: fragrances.id,
      slug: fragrances.slug,
      name: fragrances.name,
      aliases: fragrances.aliases,
      concentration: fragrances.concentration,
      priceTier: fragrances.priceTier,
      imageUrl: fragrances.imageUrl,
      imageFraming: fragrances.imageFraming,
      imageWidePad: fragrances.imageWidePad,
      imageSoftBg: fragrances.imageSoftBg,
      houseSlug: houses.slug,
      houseName: houses.name,
    })
    .from(fragrances)
    .innerJoin(houses, eq(fragrances.houseId, houses.id))
    .where(
      and(
        publishedFragrancesWhere(),
        publishedHousesWhere(),
        buildTrgmSearchPredicate(q),
      ),
    )
    .orderBy(
      desc(buildTrgmSearchScore(q)),
      asc(fragrances.featuredOrder),
      asc(fragrances.name),
    )
    .limit(clampedLimit);

  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    houseName: row.houseName,
    houseSlug: row.houseSlug,
    concentration: row.concentration,
    priceTier: row.priceTier,
    imageUrl: row.imageUrl,
    imageFraming: row.imageFraming,
    imageWidePad: row.imageWidePad,
    imageSoftBg: row.imageSoftBg,
    matchedAlias: findMatchedAlias(q, row.aliases, row.name, row.houseName),
  }));
}

export type LinkedFragranceSummary = {
  id: string;
  slug: string;
  name: string;
  concentration: Concentration;
  priceTier: PriceTier | null;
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
  priceTier: PriceTier | null;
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
    .where(
      and(
        eq(fragrances.slug, slug),
        publishedFragrancesWhere(),
        publishedHousesWhere(),
      ),
    )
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
      .where(
        and(
          inArray(fragrances.id, Array.from(otherIdSet)),
          publishedFragrancesWhere(),
          publishedHousesWhere(),
        ),
      );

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
    .where(and(eq(houses.slug, slug), publishedHousesWhere()))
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

export type FilipinoHouseSpotlightItem = {
  id: string;
  slug: string;
  name: string;
  originTier: HouseOriginTier;
  signatureFragranceName: string;
  signatureFragranceSlug: string;
  fragranceCount: number;
};

export type PopularAlternativeItem = {
  id: string;
  closenessScore: number | null;
  performanceVsOriginal: PerformanceVsOriginal | null;
  ratingCount: number;
  inspired: {
    id: string;
    slug: string;
    name: string;
    houseName: string;
    houseOriginTier: HouseOriginTier;
    priceTier: PriceTier | null;
  };
  original: {
    id: string;
    slug: string;
    name: string;
    houseName: string;
  };
};

export async function getFilipinoHousesSpotlight(
  limit = 3,
): Promise<FilipinoHouseSpotlightItem[]> {
  const db = getDb();

  const rows = await db
    .select({
      houseId: houses.id,
      houseSlug: houses.slug,
      houseName: houses.name,
      houseOriginTier: houses.originTier,
      fragranceName: fragrances.name,
      fragranceSlug: fragrances.slug,
    })
    .from(houses)
    .innerJoin(fragrances, eq(fragrances.houseId, houses.id))
    .where(
      and(
        publishedHousesWhere(),
        publishedFragrancesWhere(),
        inArray(houses.originTier, [...FILIPINO_HOUSE_ORIGIN_TIERS]),
      ),
    )
    .orderBy(asc(fragrances.featuredOrder), asc(fragrances.name));

  const byHouseId = new Map<string, FilipinoHouseSpotlightItem>();
  for (const row of rows) {
    const existing = byHouseId.get(row.houseId);
    if (existing) {
      existing.fragranceCount += 1;
    } else {
      byHouseId.set(row.houseId, {
        id: row.houseId,
        slug: row.houseSlug,
        name: row.houseName,
        originTier: row.houseOriginTier,
        signatureFragranceName: row.fragranceName,
        signatureFragranceSlug: row.fragranceSlug,
        fragranceCount: 1,
      });
    }
  }

  return selectFilipinoSpotlightHouses(Array.from(byHouseId.values()), limit);
}

export async function getPopularAlternatives(
  limit = 4,
): Promise<PopularAlternativeItem[]> {
  const db = getDb();

  const linkRows = await db
    .select({
      id: inspiredByLinks.id,
      inspiredFragranceId: inspiredByLinks.inspiredFragranceId,
      originalFragranceId: inspiredByLinks.originalFragranceId,
      closenessScore: inspiredByLinks.closenessScore,
      performanceVsOriginal: inspiredByLinks.performanceVsOriginal,
      ratingCount: inspiredByLinks.ratingCount,
    })
    .from(inspiredByLinks)
    .orderBy(desc(inspiredByLinks.ratingCount), desc(inspiredByLinks.closenessScore))
    .limit(24);

  if (linkRows.length === 0) return [];

  const idSet = new Set<string>();
  for (const link of linkRows) {
    idSet.add(link.inspiredFragranceId);
    idSet.add(link.originalFragranceId);
  }

  const fragranceRows = await db
    .select({
      id: fragrances.id,
      slug: fragrances.slug,
      name: fragrances.name,
      priceTier: fragrances.priceTier,
      houseName: houses.name,
      houseOriginTier: houses.originTier,
    })
    .from(fragrances)
    .innerJoin(houses, eq(fragrances.houseId, houses.id))
    .where(
      and(
        inArray(fragrances.id, Array.from(idSet)),
        publishedFragrancesWhere(),
        publishedHousesWhere(),
      ),
    );

  const byId = new Map(fragranceRows.map((row) => [row.id, row]));
  const candidates: Array<PopularAlternativeItem & { inspiredName: string }> = [];

  for (const link of linkRows) {
    const inspired = byId.get(link.inspiredFragranceId);
    const original = byId.get(link.originalFragranceId);
    if (!inspired || !original) continue;

    candidates.push({
      id: link.id,
      closenessScore: link.closenessScore,
      performanceVsOriginal: link.performanceVsOriginal,
      ratingCount: link.ratingCount,
      inspiredName: inspired.name,
      inspired: {
        id: inspired.id,
        slug: inspired.slug,
        name: inspired.name,
        houseName: inspired.houseName,
        houseOriginTier: inspired.houseOriginTier,
        priceTier: inspired.priceTier,
      },
      original: {
        id: original.id,
        slug: original.slug,
        name: original.name,
        houseName: original.houseName,
      },
    });
  }

  return selectPopularAlternatives(candidates, limit).map((candidate) => ({
    id: candidate.id,
    closenessScore: candidate.closenessScore,
    performanceVsOriginal: candidate.performanceVsOriginal,
    ratingCount: candidate.ratingCount,
    inspired: candidate.inspired,
    original: candidate.original,
  }));
}
