import crypto from 'node:crypto';
import { and, desc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { getDb, type AppDatabase } from '@/db';
import {
  publishedFragrancesWhere,
  publishedHousesWhere,
  type DiscoverSpecimen,
} from '@/db/queries/catalog';
import {
  copilotUsageEvents,
  fragranceEmbeddings,
  fragrances,
  houses,
  inspiredByLinks,
  reviews,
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
} from '@/domain/copilot';
import { computeReviewAggregates } from '@/domain/reviews';
import {
  embedCopilotText,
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

  let indexed = 0;
  let skipped = 0;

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

    const contentHash = hashSearchDocument(searchDocument);
    if (existingHashById.get(row.id) === contentHash) {
      skipped += 1;
      continue;
    }

    const embedding = await embedCopilotText(searchDocument);

    await targetDb
      .insert(fragranceEmbeddings)
      .values({
        fragranceId: row.id,
        searchDocument,
        contentHash,
        embedding,
        reviewCount: reviewSummary.reviewCount,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: fragranceEmbeddings.fragranceId,
        set: {
          searchDocument,
          contentHash,
          embedding,
          reviewCount: reviewSummary.reviewCount,
          updatedAt: new Date(),
        },
      });

    indexed += 1;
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
