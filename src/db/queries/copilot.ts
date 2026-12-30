import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { getDb, type AppDatabase } from '@/db';
import {
  publishedFragrancesWhere,
  publishedHousesWhere,
  type DiscoverSpecimen,
} from '@/db/queries/catalog';
import {
  copilotShelfAuditCache,
  copilotUsageEvents,
  fragranceEmbeddings,
  fragrances,
  houses,
  inspiredByLinks,
  reviews,
  shelfEntries,
} from '@/db/schema';
import {
  inferWearContextsFromProfile,
  type LongevityBand,
  type PriceTier,
  type ProjectionBand,
  type WearContext,
} from '@/domain/catalog';
import {
  COPILOT_DAILY_QUOTA_LIMIT,
  COPILOT_RRF_K,
  buildCanonicalOwnedShelfKey,
  buildFragranceSearchDocument,
  buildQuotaSnapshot,
  computeRrfScore,
  evaluateSparseRetrieval,
  formatPgVectorLiteral,
  getManilaDateKey,
  tokenizeForEmbedding,
  type CopilotFinderMode,
  type CopilotQuotaSnapshot,
  type CopilotTool,
  type CopilotUsageStatus,
  type HybridRetrievalMetrics,
  type ShelfAuditCachedPayload,
} from '@/domain/copilot';
import { computeReviewAggregates } from '@/domain/reviews';
import type { OwnedShelfBreakdown, PublicShelfEntry } from '@/domain/shelf';
import {
  embedCopilotText,
  embedCopilotTexts,
  getActiveEmbeddingModelId,
  type CopilotRetrievedCandidate,
} from '@/lib/ai/copilot-model';

type AggregatedReviewSignal = {
  reviewCount: number;
  avgRating: number | null;
  topWearContexts: WearContext[];
  topLongevity: LongevityBand | null;
  topProjection: ProjectionBand | null;
  commentaryExcerpts: string[];
};

function hashSearchDocument(doc: string): string {
  return crypto.createHash('sha256').update(doc, 'utf8').digest('hex');
}

function buildSafeOrTsQuery(prompt: string): string | null {
  const tokens = tokenizeForEmbedding(prompt)
    .map((t) => t.replace(/[^a-z0-9]/g, ''))
    .filter((t) => t.length >= 2)
    .slice(0, 16);

  if (tokens.length === 0) {
    return null;
  }

  return Array.from(new Set(tokens)).join(' | ');
}

async function loadPublishedFragranceAggregates(
  db: AppDatabase,
  fragranceIds?: readonly string[],
) {
  const baseWhere = and(
    publishedFragrancesWhere(),
    publishedHousesWhere(),
    fragranceIds && fragranceIds.length > 0
      ? inArray(fragrances.id, [...fragranceIds])
      : undefined,
  );

  const fragRows = await db
    .select({
      id: fragrances.id,
      slug: fragrances.slug,
      name: fragrances.name,
      aliases: fragrances.aliases,
      concentration: fragrances.concentration,
      priceTier: fragrances.priceTier,
      accords: fragrances.accords,
      notes: fragrances.notes,
      description: fragrances.description,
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
    .where(baseWhere);

  if (fragRows.length === 0) {
    return {
      fragRows: [],
      inspiredTargetByFragId: new Map<string, string[]>(),
      dupeNamesByFragId: new Map<string, string[]>(),
      reviewSignalByFragId: new Map<string, AggregatedReviewSignal>(),
    };
  }

  const ids = fragRows.map((r) => r.id);

  const [allPublishedNames, linkRows, reviewRows] = await Promise.all([
    db
      .select({
        id: fragrances.id,
        name: fragrances.name,
        houseName: houses.name,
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
    db
      .select({
        fragranceId: reviews.fragranceId,
        rating: reviews.rating,
        wearContexts: reviews.wearContexts,
        longevity: reviews.longevity,
        projection: reviews.projection,
        commentary: reviews.commentary,
        updatedAt: reviews.updatedAt,
      })
      .from(reviews)
      .where(and(inArray(reviews.fragranceId, ids), eq(reviews.status, 'visible')))
      .orderBy(desc(reviews.updatedAt)),
  ]);

  const publishedNameById = new Map(
    allPublishedNames.map((row) => [row.id, `${row.houseName} ${row.name}`]),
  );

  const inspiredTargetByFragId = new Map<string, string[]>();
  const dupeNamesByFragId = new Map<string, string[]>();

  for (const link of linkRows) {
    const targetName = publishedNameById.get(link.originalFragranceId);
    const inspiredName = publishedNameById.get(link.inspiredFragranceId);
    if (!targetName || !inspiredName) continue;

    const existingTargets = inspiredTargetByFragId.get(link.inspiredFragranceId) ?? [];
    existingTargets.push(targetName);
    inspiredTargetByFragId.set(link.inspiredFragranceId, existingTargets);

    const existingDupes = dupeNamesByFragId.get(link.originalFragranceId) ?? [];
    existingDupes.push(inspiredName);
    dupeNamesByFragId.set(link.originalFragranceId, existingDupes);
  }

  const reviewsByFragId = new Map<string, typeof reviewRows>();
  for (const rev of reviewRows) {
    const bucket = reviewsByFragId.get(rev.fragranceId) ?? [];
    bucket.push(rev);
    reviewsByFragId.set(rev.fragranceId, bucket);
  }

  const reviewSignalByFragId = new Map<string, AggregatedReviewSignal>();
  for (const id of ids) {
    const fragReviews = reviewsByFragId.get(id) ?? [];
    const agg = computeReviewAggregates(
      fragReviews.map((r) => ({
        rating: r.rating,
        wearContexts: r.wearContexts,
        longevity: r.longevity,
        projection: r.projection,
      })),
    );
    const topWearContexts = agg.wearContexts
      .filter((entry) => entry.count > 0)
      .slice(0, 3)
      .map((entry) => entry.context);

    const commentaryExcerpts = fragReviews
      .map((r) => (r.commentary ?? '').trim())
      .filter((c) => c.length > 0)
      .slice(0, 6);

    reviewSignalByFragId.set(id, {
      reviewCount: agg.reviewCount,
      avgRating: agg.averageRating,
      topWearContexts,
      topLongevity: agg.consensusLongevity,
      topProjection: agg.consensusProjection,
      commentaryExcerpts,
    });
  }

  return {
    fragRows,
    inspiredTargetByFragId,
    dupeNamesByFragId,
    reviewSignalByFragId,
  };
}

/**
 * Indexes published Fragrances (olfactory profile + aggregated community Review
 * impressions + tropical Wear Context signals) into 768-dim pgvector embeddings.
 * Idempotent: skips unchanged rows via SHA-256 contentHash comparison.
 */
export async function syncPublishedFragranceEmbeddings(
  targetDb: AppDatabase = getDb(),
  options: { fragranceIds?: readonly string[] } = {},
): Promise<{ indexed: number; skipped: number; totalPublished: number }> {
  const {
    fragRows,
    inspiredTargetByFragId,
    dupeNamesByFragId,
    reviewSignalByFragId,
  } = await loadPublishedFragranceAggregates(targetDb, options.fragranceIds);

  const publishedIds = fragRows.map((r) => r.id);

  // When running a full sync, purge any embeddings for fragrances no longer published.
  if (!options.fragranceIds) {
    if (publishedIds.length > 0) {
      await targetDb
        .delete(fragranceEmbeddings)
        .where(notInArray(fragranceEmbeddings.fragranceId, publishedIds));
    } else {
      await targetDb.delete(fragranceEmbeddings);
    }
  }

  if (publishedIds.length === 0) {
    return { indexed: 0, skipped: 0, totalPublished: 0 };
  }

  const existingRows = await targetDb
    .select({
      fragranceId: fragranceEmbeddings.fragranceId,
      contentHash: fragranceEmbeddings.contentHash,
    })
    .from(fragranceEmbeddings)
    .where(inArray(fragranceEmbeddings.fragranceId, publishedIds));

  const existingHashById = new Map(
    existingRows.map((row) => [row.fragranceId, row.contentHash]),
  );

  const embeddingModelId = getActiveEmbeddingModelId();
  let indexed = 0;
  let skipped = 0;

  const pendingToIndex: Array<{
    fragranceId: string;
    searchDocument: string;
    contentHash: string;
    reviewCount: number;
  }> = [];

  for (const row of fragRows) {
    const inferredWearContexts = inferWearContextsFromProfile(
      row.accords,
      row.concentration,
    );
    const reviewSummary = reviewSignalByFragId.get(row.id) ?? {
      reviewCount: 0,
      avgRating: null,
      topWearContexts: [],
      topLongevity: null,
      topProjection: null,
      commentaryExcerpts: [],
    };

    const searchDocument = buildFragranceSearchDocument({
      name: row.name,
      houseName: row.houseName,
      originTier: row.houseOriginTier,
      concentration: row.concentration,
      priceTier: row.priceTier,
      aliases: row.aliases,
      accords: row.accords,
      notes: row.notes,
      description: row.description,
      inferredWearContexts,
      inspiredTargetNames: inspiredTargetByFragId.get(row.id) ?? [],
      dupeNames: dupeNamesByFragId.get(row.id) ?? [],
      reviewSummary,
    });

    const contentHash = hashSearchDocument(`${embeddingModelId}:${searchDocument}`);
    if (existingHashById.get(row.id) === contentHash) {
      skipped += 1;
      continue;
    }

    pendingToIndex.push({
      fragranceId: row.id,
      searchDocument,
      contentHash,
      reviewCount: reviewSummary.reviewCount,
    });
  }

  if (pendingToIndex.length > 0) {
    const isGoogleFreeTier = embeddingModelId.startsWith('google:');
    const chunkSize = isGoogleFreeTier ? 50 : 100;
    const chunkDelayMs = isGoogleFreeTier ? 31_000 : 0;

    for (let start = 0; start < pendingToIndex.length; start += chunkSize) {
      if (start > 0 && chunkDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, chunkDelayMs));
      }

      const chunk = pendingToIndex.slice(start, start + chunkSize);
      const embeddings = await embedCopilotTexts(
        chunk.map((item) => item.searchDocument),
        { batchSize: chunkSize, batchDelayMs: 0 },
      );

      for (let i = 0; i < chunk.length; i += 1) {
        const item = chunk[i];
        const embedding = embeddings[i];
        if (!embedding) continue;

        await targetDb
          .insert(fragranceEmbeddings)
          .values({
            fragranceId: item.fragranceId,
            searchDocument: item.searchDocument,
            contentHash: item.contentHash,
            embedding,
            reviewCount: item.reviewCount,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: fragranceEmbeddings.fragranceId,
            set: {
              searchDocument: item.searchDocument,
              contentHash: item.contentHash,
              embedding,
              reviewCount: item.reviewCount,
              updatedAt: new Date(),
            },
          });

        indexed += 1;
      }
    }
  }

  return {
    indexed,
    skipped,
    totalPublished: publishedIds.length,
  };
}

export async function refreshFragranceEmbedding(
  fragranceId: string,
  targetDb: AppDatabase = getDb(),
): Promise<void> {
  await syncPublishedFragranceEmbeddings(targetDb, {
    fragranceIds: [fragranceId],
  });
}

async function ensurePublishedEmbeddingsReady(db: AppDatabase): Promise<void> {
  const [counts] = await db
    .select({
      publishedCount: sql<number>`(
        SELECT count(*)::int
        FROM fragrances f
        INNER JOIN houses h ON h.id = f.house_id
        WHERE f.status = 'published' AND h.status = 'published'
      )`,
      indexedCount: sql<number>`(
        SELECT count(*)::int
        FROM fragrance_embeddings fe
        INNER JOIN fragrances f ON f.id = fe.fragrance_id
        INNER JOIN houses h ON h.id = f.house_id
        WHERE f.status = 'published' AND h.status = 'published'
      )`,
    })
    .from(sql`(SELECT 1) AS _check`);

  if (!counts || counts.indexedCount < counts.publishedCount) {
    await syncPublishedFragranceEmbeddings(db);
  }
}

export type HybridSearchResult = {
  candidates: CopilotRetrievedCandidate[];
  isSparse: boolean;
  totalPublishedIndexed: number;
};

/**
 * Postgres Hybrid Search combining pgvector cosine similarity and Postgres FTS
 * via Reciprocal Rank Fusion (RRF) over published Fragrances + aggregated Reviews only.
 */
export async function hybridSearchPublishedFragrances(
  input: {
    prompt: string;
    mode: CopilotFinderMode;
    wearContext?: WearContext | null;
    priceTier?: PriceTier | null;
    limit?: number;
  },
  targetDb: AppDatabase = getDb(),
): Promise<HybridSearchResult> {
  await ensurePublishedEmbeddingsReady(targetDb);

  const queryForEmbedding = [
    input.mode === 'dupe' ? 'inspired by dupe alternative' : '',
    input.prompt,
    input.wearContext ?? '',
    input.priceTier ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const queryVector = await embedCopilotText(queryForEmbedding);
  const vectorLiteral = formatPgVectorLiteral(queryVector);
  const orTsQuery = buildSafeOrTsQuery(input.prompt);

  const ftsScoreExpr = orTsQuery
    ? sql<number>`ts_rank_cd(to_tsvector('english', ${fragranceEmbeddings.searchDocument}), to_tsquery('english', ${orTsQuery}))::double precision`
    : sql<number>`0::double precision`;

  const vectorSimExpr = sql<number>`(1 - (${fragranceEmbeddings.embedding} <=> ${vectorLiteral}::vector))::double precision`;

  const scoredRows = await targetDb
    .select({
      fragranceId: fragranceEmbeddings.fragranceId,
      vectorSimilarity: vectorSimExpr,
      ftsScore: ftsScoreExpr,
    })
    .from(fragranceEmbeddings)
    .innerJoin(fragrances, eq(fragranceEmbeddings.fragranceId, fragrances.id))
    .innerJoin(houses, eq(fragrances.houseId, houses.id))
    .where(
      and(
        publishedFragrancesWhere(),
        publishedHousesWhere(),
        input.priceTier ? eq(fragrances.priceTier, input.priceTier) : undefined,
      ),
    );

  const totalPublishedIndexed = scoredRows.length;
  if (scoredRows.length === 0) {
    return {
      candidates: [],
      isSparse: true,
      totalPublishedIndexed: 0,
    };
  }

  const vectorSorted = [...scoredRows].sort(
    (a, b) => Number(b.vectorSimilarity) - Number(a.vectorSimilarity),
  );
  const vectorRankById = new Map<string, number>();
  vectorSorted.forEach((row, index) => {
    if (Number(row.vectorSimilarity) > 0) {
      vectorRankById.set(row.fragranceId, index + 1);
    }
  });

  const ftsHits = scoredRows
    .filter((row) => Number(row.ftsScore) > 0)
    .sort((a, b) => Number(b.ftsScore) - Number(a.ftsScore));
  const ftsRankById = new Map<string, number>();
  ftsHits.forEach((row, index) => {
    ftsRankById.set(row.fragranceId, index + 1);
  });

  const metricsById = new Map<string, HybridRetrievalMetrics>();
  for (const row of scoredRows) {
    const vectorRank = vectorRankById.get(row.fragranceId) ?? null;
    const ftsRank = ftsRankById.get(row.fragranceId) ?? null;
    const rrfScore = computeRrfScore(vectorRank, ftsRank, COPILOT_RRF_K);
    metricsById.set(row.fragranceId, {
      vectorSimilarity: Number(Number(row.vectorSimilarity).toFixed(4)),
      vectorRank,
      ftsScore: Number(Number(row.ftsScore).toFixed(4)),
      ftsRank,
      rrfScore,
    });
  }

  const rankedIds = [...scoredRows]
    .sort((a, b) => {
      const mA = metricsById.get(a.fragranceId)!;
      const mB = metricsById.get(b.fragranceId)!;
      if (mB.rrfScore !== mA.rrfScore) return mB.rrfScore - mA.rrfScore;
      if (mB.vectorSimilarity !== mA.vectorSimilarity) {
        return mB.vectorSimilarity - mA.vectorSimilarity;
      }
      return mB.ftsScore - mA.ftsScore;
    })
    .map((r) => r.fragranceId);

  const hydrated = await loadPublishedFragranceAggregates(targetDb, rankedIds);
  const fragById = new Map(hydrated.fragRows.map((row) => [row.id, row]));

  const allCandidates: CopilotRetrievedCandidate[] = [];
  for (const id of rankedIds) {
    const row = fragById.get(id);
    const metrics = metricsById.get(id);
    if (!row || !metrics) continue;

    const inferredWearContexts = inferWearContextsFromProfile(
      row.accords,
      row.concentration,
    );
    const reviewSummary = hydrated.reviewSignalByFragId.get(id) ?? {
      reviewCount: 0,
      avgRating: null,
      topWearContexts: [],
      topLongevity: null,
      topProjection: null,
      commentaryExcerpts: [],
    };

    if (input.wearContext) {
      const combinedWear = new Set<WearContext>([
        ...reviewSummary.topWearContexts,
        ...inferredWearContexts,
      ]);
      if (!combinedWear.has(input.wearContext)) {
        continue;
      }
    }

    const inspiredTargets = hydrated.inspiredTargetByFragId.get(id) ?? [];
    const dupes = hydrated.dupeNamesByFragId.get(id) ?? [];

    const specimen: DiscoverSpecimen = {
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
      inspiredTargetName: inspiredTargets[0] ?? null,
      dupeCount: dupes.length,
      inferredWearContexts,
    };

    allCandidates.push({
      fragrance: specimen,
      description: row.description,
      reviewCount: reviewSummary.reviewCount,
      avgRating: reviewSummary.avgRating,
      topWearContexts: reviewSummary.topWearContexts,
      topLongevity: reviewSummary.topLongevity,
      topProjection: reviewSummary.topProjection,
      commentaryExcerpts: reviewSummary.commentaryExcerpts,
      metrics,
    });
  }

  const limit = Math.max(1, Math.min(input.limit ?? 6, 10));
  const topCandidates = allCandidates.slice(0, limit);
  const isSparse = evaluateSparseRetrieval(topCandidates.map((c) => c.metrics));

  return {
    candidates: topCandidates,
    isSparse,
    totalPublishedIndexed,
  };
}

/**
 * Reads the Collector's remaining daily AI Copilot quota (5 calls/day, Asia/Manila reset).
 */
export async function getCollectorCopilotQuota(
  collectorId: string,
  targetDb: AppDatabase = getDb(),
  now: Date = new Date(),
): Promise<CopilotQuotaSnapshot> {
  const usageDate = getManilaDateKey(now);
  const [row] = await targetDb
    .select({ count: sql<number>`count(*)::int` })
    .from(copilotUsageEvents)
    .where(
      and(
        eq(copilotUsageEvents.collectorId, collectorId),
        eq(copilotUsageEvents.usageDate, usageDate),
        inArray(copilotUsageEvents.status, ['completed', 'rejected']),
      ),
    );

  return buildQuotaSnapshot(row?.count ?? 0, now);
}

/**
 * Atomically checks and reserves 1 daily AI Copilot call for the Collector using a
 * transaction-scoped Postgres advisory lock so call #6 is cleanly blocked even under races.
 */
export async function consumeCollectorCopilotQuota(
  collectorId: string,
  tool: CopilotTool,
  targetDb: AppDatabase = getDb(),
  now: Date = new Date(),
): Promise<
  | { allowed: true; eventId: string; quota: CopilotQuotaSnapshot }
  | { allowed: false; quota: CopilotQuotaSnapshot }
> {
  const usageDate = getManilaDateKey(now);
  const lockKey = `copilot_quota:${collectorId}:${usageDate}`;

  return targetDb.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);

    const [row] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(copilotUsageEvents)
      .where(
        and(
          eq(copilotUsageEvents.collectorId, collectorId),
          eq(copilotUsageEvents.usageDate, usageDate),
          inArray(copilotUsageEvents.status, ['completed', 'rejected']),
        ),
      );

    const used = row?.count ?? 0;
    if (used >= COPILOT_DAILY_QUOTA_LIMIT) {
      return {
        allowed: false as const,
        quota: buildQuotaSnapshot(used, now),
      };
    }

    const [inserted] = await tx
      .insert(copilotUsageEvents)
      .values({
        collectorId,
        tool,
        usageDate,
        status: 'completed',
      })
      .returning({ id: copilotUsageEvents.id });

    return {
      allowed: true as const,
      eventId: inserted.id,
      quota: buildQuotaSnapshot(used + 1, now),
    };
  });
}

export async function updateCopilotUsageEventStatus(
  eventId: string,
  status: CopilotUsageStatus,
  targetDb: AppDatabase = getDb(),
): Promise<void> {
  await targetDb
    .update(copilotUsageEvents)
    .set({ status })
    .where(eq(copilotUsageEvents.id, eventId));
}

/**
 * Loads the signed-in Collector's Owned published Shelf Entries for Copilot
 * personal tools (#27). Strictly omits private shelf notes (Contract #4, ADR-0005).
 */
export async function getCollectorOwnedShelfForCopilot(
  collectorId: string,
  targetDb: AppDatabase = getDb(),
): Promise<PublicShelfEntry[]> {
  const rows = await targetDb
    .select({
      id: shelfEntries.id,
      status: shelfEntries.status,
      bottleFormat: shelfEntries.bottleFormat,
      personalRating: shelfEntries.personalRating,
      displayOrder: shelfEntries.displayOrder,
      isSignatureTray: shelfEntries.isSignatureTray,
      fragranceId: fragrances.id,
      fragranceSlug: fragrances.slug,
      fragranceName: fragrances.name,
      fragranceConcentration: fragrances.concentration,
      fragranceLaunchYear: fragrances.launchYear,
      fragrancePriceTier: fragrances.priceTier,
      fragranceAccords: fragrances.accords,
      fragranceNotes: fragrances.notes,
      fragranceDescription: fragrances.description,
      fragranceImageUrl: fragrances.imageUrl,
      fragranceImageFraming: fragrances.imageFraming,
      fragranceImageWidePad: fragrances.imageWidePad,
      fragranceImageSoftBg: fragrances.imageSoftBg,
      houseId: houses.id,
      houseSlug: houses.slug,
      houseName: houses.name,
      houseOriginTier: houses.originTier,
    })
    .from(shelfEntries)
    .innerJoin(fragrances, eq(shelfEntries.fragranceId, fragrances.id))
    .innerJoin(houses, eq(fragrances.houseId, houses.id))
    .where(
      and(
        eq(shelfEntries.collectorId, collectorId),
        eq(shelfEntries.status, 'Owned'),
        publishedFragrancesWhere(),
        publishedHousesWhere(),
      ),
    )
    .orderBy(asc(shelfEntries.displayOrder), asc(fragrances.name));

  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    bottleFormat: row.bottleFormat,
    personalRating: row.personalRating,
    displayOrder: row.displayOrder,
    isSignatureTray: row.isSignatureTray,
    pairedShelfSlugs: [],
    fragrance: {
      id: row.fragranceId,
      slug: row.fragranceSlug,
      name: row.fragranceName,
      concentration: row.fragranceConcentration,
      launchYear: row.fragranceLaunchYear,
      priceTier: row.fragrancePriceTier,
      accords: row.fragranceAccords,
      notes: row.fragranceNotes,
      description: row.fragranceDescription,
      imageUrl: row.fragranceImageUrl,
      imageFraming: row.fragranceImageFraming,
      imageWidePad: row.fragranceImageWidePad,
      imageSoftBg: row.fragranceImageSoftBg,
      inferredWearContexts: inferWearContextsFromProfile(
        row.fragranceAccords,
        row.fragranceConcentration,
      ),
      house: {
        id: row.houseId,
        slug: row.houseSlug,
        name: row.houseName,
        originTier: row.houseOriginTier,
      },
    },
  }));
}

export function computeOwnedShelfHash(
  ownedEntries: readonly PublicShelfEntry[],
): string {
  const canonicalKey = buildCanonicalOwnedShelfKey(
    ownedEntries.map((entry) => ({
      fragranceId: entry.fragrance.id,
      bottleFormat: entry.bottleFormat,
      personalRating: entry.personalRating,
    })),
  );
  return crypto.createHash('sha256').update(canonicalKey, 'utf8').digest('hex');
}

export async function getCachedShelfAudit(
  collectorId: string,
  shelfHash: string,
  targetDb: AppDatabase = getDb(),
): Promise<ShelfAuditCachedPayload | null> {
  const [row] = await targetDb
    .select({ payload: copilotShelfAuditCache.payload })
    .from(copilotShelfAuditCache)
    .where(
      and(
        eq(copilotShelfAuditCache.collectorId, collectorId),
        eq(copilotShelfAuditCache.shelfHash, shelfHash),
      ),
    )
    .limit(1);

  return row?.payload ?? null;
}

export async function saveCachedShelfAudit(
  collectorId: string,
  shelfHash: string,
  payload: ShelfAuditCachedPayload,
  targetDb: AppDatabase = getDb(),
): Promise<void> {
  await targetDb
    .insert(copilotShelfAuditCache)
    .values({
      collectorId,
      shelfHash,
      payload,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [
        copilotShelfAuditCache.collectorId,
        copilotShelfAuditCache.shelfHash,
      ],
      set: {
        payload,
        updatedAt: new Date(),
      },
    });
}

export async function hydratePublishedSpecimensByIds(
  fragranceIds: readonly string[],
  targetDb: AppDatabase = getDb(),
): Promise<Map<string, DiscoverSpecimen>> {
  if (fragranceIds.length === 0) {
    return new Map();
  }

  const hydrated = await loadPublishedFragranceAggregates(targetDb, fragranceIds);
  const byId = new Map<string, DiscoverSpecimen>();

  for (const row of hydrated.fragRows) {
    const inspiredTargets = hydrated.inspiredTargetByFragId.get(row.id) ?? [];
    const dupes = hydrated.dupeNamesByFragId.get(row.id) ?? [];
    byId.set(row.id, {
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
      inspiredTargetName: inspiredTargets[0] ?? null,
      dupeCount: dupes.length,
      inferredWearContexts: inferWearContextsFromProfile(
        row.accords,
        row.concentration,
      ),
    });
  }

  return byId;
}

/**
 * Finds verified non-owned published catalog candidates that address the Collector's
 * deterministic Philippine Wear Context / olfactory gaps for Shelf Audit (#27).
 */
export async function findShelfAuditGapCandidates(
  ownedEntries: readonly PublicShelfEntry[],
  breakdown: OwnedShelfBreakdown,
  targetDb: AppDatabase = getDb(),
): Promise<{
  candidates: CopilotRetrievedCandidate[];
  totalPublishedIndexed: number;
}> {
  const ownedIds = new Set(ownedEntries.map((entry) => entry.fragrance.id));
  const targetContexts =
    breakdown.wearContextGaps.length > 0
      ? breakdown.wearContextGaps
      : breakdown.lightestWearContext
        ? [breakdown.lightestWearContext]
        : ['Commute / Heat', 'Aircon / Office'];

  const gapPrompt = `Philippine fragrance for ${targetContexts.join(', ')} complementing ${breakdown.dominantAccords
    .slice(0, 2)
    .map((a) => a.accord)
    .join(', ')}`;

  const searchResult = await hybridSearchPublishedFragrances(
    {
      prompt: gapPrompt,
      mode: 'vibe',
      limit: 10,
    },
    targetDb,
  );

  const nonOwned = searchResult.candidates.filter(
    (candidate) => !ownedIds.has(candidate.fragrance.id),
  );

  if (nonOwned.length >= 3) {
    return {
      candidates: nonOwned.slice(0, 6),
      totalPublishedIndexed: searchResult.totalPublishedIndexed,
    };
  }

  // Fallback: include additional non-owned published fragrances if the collector already owns most top hits
  const allPublished = await loadPublishedFragranceAggregates(targetDb);
  const existingIds = new Set(nonOwned.map((c) => c.fragrance.id));
  const combined = [...nonOwned];

  for (const row of allPublished.fragRows) {
    if (ownedIds.has(row.id) || existingIds.has(row.id)) continue;
    const inferredWearContexts = inferWearContextsFromProfile(
      row.accords,
      row.concentration,
    );
    const reviewSummary = allPublished.reviewSignalByFragId.get(row.id) ?? {
      reviewCount: 0,
      avgRating: null,
      topWearContexts: [],
      topLongevity: null,
      topProjection: null,
      commentaryExcerpts: [],
    };
    const inspiredTargets = allPublished.inspiredTargetByFragId.get(row.id) ?? [];
    const dupes = allPublished.dupeNamesByFragId.get(row.id) ?? [];

    combined.push({
      fragrance: {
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
        inspiredTargetName: inspiredTargets[0] ?? null,
        dupeCount: dupes.length,
        inferredWearContexts,
      },
      description: row.description,
      reviewCount: reviewSummary.reviewCount,
      avgRating: reviewSummary.avgRating,
      topWearContexts: reviewSummary.topWearContexts,
      topLongevity: reviewSummary.topLongevity,
      topProjection: reviewSummary.topProjection,
      commentaryExcerpts: reviewSummary.commentaryExcerpts,
      metrics: {
        vectorSimilarity: 0,
        vectorRank: null,
        ftsScore: 0,
        ftsRank: null,
        rrfScore: 0,
      },
    });
    if (combined.length >= 6) break;
  }

  return {
    candidates: combined.slice(0, 6),
    totalPublishedIndexed: searchResult.totalPublishedIndexed,
  };
}
