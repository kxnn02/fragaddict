import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { publishedFragrancesWhere } from '@/db/queries/catalog';
import {
  collectors,
  fragrances,
  inspiredByLinks,
  inspiredByRatings,
  reviewReports,
  reviews,
  shelfEntries,
  similarityVoteEntries,
  similarityVotes,
} from '@/db/schema';
import {
  computeInspiredByAggregate,
  computeReviewAggregates,
  deriveOwnershipBadge,
  type InspiredByAggregate,
  type InspiredByRatingUpsertInput,
  type PublicReviewItem,
  type ReviewAggregates,
  type ReviewReportCreateInput,
  type ReviewUpsertInput,
  type ViewerInspiredByRating,
} from '@/domain/reviews';

export type FragranceSignalsSnapshot = {
  reviews: PublicReviewItem[];
  aggregates: ReviewAggregates;
  viewerReview: PublicReviewItem | null;
  similarityVoteCountsById: Record<string, number>;
  viewerSimilarityVoteIds: string[];
  inspiredByAggregatesById: Record<string, InspiredByAggregate>;
  viewerInspiredByRatingsById: Record<string, ViewerInspiredByRating>;
};

export async function getFragranceReviewsAndSignals(
  fragranceId: string,
  viewerCollectorId: string | null,
  inspiredByBaselineById: Record<string, InspiredByAggregate>,
  similarityBaselineById: Record<string, number>,
): Promise<FragranceSignalsSnapshot> {
  const db = getDb();

  const inspiredByLinkIds = Object.keys(inspiredByBaselineById);
  const similarityVoteIds = Object.keys(similarityBaselineById);

  // Contract #4: ONLY select shelfEntries.status and shelfEntries.bottleFormat (NEVER privateNote).
  const [reviewRows, simEntryRows, ratingRows] = await Promise.all([
    db
      .select({
        id: reviews.id,
        fragranceId: reviews.fragranceId,
        rating: reviews.rating,
        wearContexts: reviews.wearContexts,
        longevity: reviews.longevity,
        projection: reviews.projection,
        commentary: reviews.commentary,
        createdAt: reviews.createdAt,
        updatedAt: reviews.updatedAt,
        collectorId: collectors.id,
        collectorHandle: collectors.handle,
        collectorDisplayName: collectors.displayName,
        shelfStatus: shelfEntries.status,
        shelfBottleFormat: shelfEntries.bottleFormat,
      })
      .from(reviews)
      .innerJoin(collectors, eq(reviews.collectorId, collectors.id))
      .leftJoin(
        shelfEntries,
        and(
          eq(shelfEntries.collectorId, reviews.collectorId),
          eq(shelfEntries.fragranceId, reviews.fragranceId),
        ),
      )
      .where(and(eq(reviews.fragranceId, fragranceId), eq(reviews.status, 'visible')))
      .orderBy(desc(reviews.updatedAt), desc(reviews.createdAt)),
    similarityVoteIds.length > 0
      ? db
          .select({
            similarityVoteId: similarityVoteEntries.similarityVoteId,
            collectorId: similarityVoteEntries.collectorId,
          })
          .from(similarityVoteEntries)
          .where(inArray(similarityVoteEntries.similarityVoteId, similarityVoteIds))
      : Promise.resolve([]),
    inspiredByLinkIds.length > 0
      ? db
          .select({
            inspiredByLinkId: inspiredByRatings.inspiredByLinkId,
            collectorId: inspiredByRatings.collectorId,
            closenessScore: inspiredByRatings.closenessScore,
            performanceVsOriginal: inspiredByRatings.performanceVsOriginal,
          })
          .from(inspiredByRatings)
          .where(inArray(inspiredByRatings.inspiredByLinkId, inspiredByLinkIds))
      : Promise.resolve([]),
  ]);

  const reportedReviewIds = new Set<string>();
  if (viewerCollectorId && reviewRows.length > 0) {
    const reviewIds = reviewRows.map((r) => r.id);
    const viewerReports = await db
      .select({ reviewId: reviewReports.reviewId })
      .from(reviewReports)
      .where(
        and(
          eq(reviewReports.collectorId, viewerCollectorId),
          inArray(reviewReports.reviewId, reviewIds),
        ),
      );
    for (const rep of viewerReports) {
      reportedReviewIds.add(rep.reviewId);
    }
  }

  const publicReviews: PublicReviewItem[] = reviewRows.map((row) => {
    const ownershipBadge =
      row.shelfStatus && row.shelfBottleFormat
        ? deriveOwnershipBadge({
            status: row.shelfStatus,
            bottleFormat: row.shelfBottleFormat,
          })
        : null;

    return {
      id: row.id,
      fragranceId: row.fragranceId,
      rating: row.rating,
      wearContexts: row.wearContexts,
      longevity: row.longevity,
      projection: row.projection,
      commentary: row.commentary,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      collector: {
        id: row.collectorId,
        handle: row.collectorHandle,
        displayName: row.collectorDisplayName,
      },
      ownershipBadge,
      isViewerReview: viewerCollectorId === row.collectorId,
      viewerHasReported: reportedReviewIds.has(row.id),
    };
  });

  const viewerReview = publicReviews.find((r) => r.isViewerReview) ?? null;
  const aggregates = computeReviewAggregates(publicReviews);

  // Similarity votes: baseline + live entry count (zero drift on cascade delete)
  const similarityVoteCountsById: Record<string, number> = { ...similarityBaselineById };
  const viewerSimilarityVoteIds: string[] = [];
  for (const entry of simEntryRows) {
    similarityVoteCountsById[entry.similarityVoteId] =
      (similarityVoteCountsById[entry.similarityVoteId] ?? 0) + 1;
    if (viewerCollectorId && entry.collectorId === viewerCollectorId) {
      viewerSimilarityVoteIds.push(entry.similarityVoteId);
    }
  }

  // Inspired-By ratings: compute live aggregates per link
  const ratingsByLinkId = new Map<string, ViewerInspiredByRating[]>();
  const viewerInspiredByRatingsById: Record<string, ViewerInspiredByRating> = {};
  for (const row of ratingRows) {
    const list = ratingsByLinkId.get(row.inspiredByLinkId) ?? [];
    list.push({
      closenessScore: row.closenessScore,
      performanceVsOriginal: row.performanceVsOriginal,
    });
    ratingsByLinkId.set(row.inspiredByLinkId, list);
    if (viewerCollectorId && row.collectorId === viewerCollectorId) {
      viewerInspiredByRatingsById[row.inspiredByLinkId] = {
        closenessScore: row.closenessScore,
        performanceVsOriginal: row.performanceVsOriginal,
      };
    }
  }

  const inspiredByAggregatesById: Record<string, InspiredByAggregate> = {};
  for (const linkId of inspiredByLinkIds) {
    const baseline = inspiredByBaselineById[linkId];
    const liveRatings = ratingsByLinkId.get(linkId) ?? [];
    inspiredByAggregatesById[linkId] = computeInspiredByAggregate(baseline, liveRatings);
  }

  return {
    reviews: publicReviews,
    aggregates,
    viewerReview,
    similarityVoteCountsById,
    viewerSimilarityVoteIds,
    inspiredByAggregatesById,
    viewerInspiredByRatingsById,
  };
}

export async function upsertCollectorReview(
  collectorId: string,
  input: ReviewUpsertInput,
): Promise<
  | { ok: false; code: 'fragrance_not_found' | 'review_hidden' | 'collector_not_found' }
  | { ok: true; created: boolean; fragranceSlug: string; review: PublicReviewItem }
> {
  const db = getDb();

  const [targetFragrance] = await db
    .select({ id: fragrances.id, slug: fragrances.slug })
    .from(fragrances)
    .where(and(eq(fragrances.id, input.fragranceId), publishedFragrancesWhere()))
    .limit(1);

  if (!targetFragrance) {
    return { ok: false, code: 'fragrance_not_found' };
  }

  const now = new Date();
  const [existing] = await db
    .select({ id: reviews.id, status: reviews.status })
    .from(reviews)
    .where(
      and(
        eq(reviews.collectorId, collectorId),
        eq(reviews.fragranceId, input.fragranceId),
      ),
    )
    .limit(1);

  if (existing?.status === 'hidden') {
    return { ok: false, code: 'review_hidden' };
  }

  const created = !existing;

  const [saved] = await db
    .insert(reviews)
    .values({
      collectorId,
      fragranceId: input.fragranceId,
      rating: input.rating,
      wearContexts: input.wearContexts,
      longevity: input.longevity,
      projection: input.projection,
      commentary: input.commentary,
      status: 'visible',
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [reviews.collectorId, reviews.fragranceId],
      set: {
        rating: input.rating,
        wearContexts: input.wearContexts,
        longevity: input.longevity,
        projection: input.projection,
        commentary: input.commentary,
        updatedAt: now,
      },
    })
    .returning();

  // Contract #4: ONLY select status and bottleFormat for Ownership Badge derivation.
  const [[collectorRow], [shelfRow]] = await Promise.all([
    db
      .select({
        id: collectors.id,
        handle: collectors.handle,
        displayName: collectors.displayName,
      })
      .from(collectors)
      .where(eq(collectors.id, collectorId))
      .limit(1),
    db
      .select({
        status: shelfEntries.status,
        bottleFormat: shelfEntries.bottleFormat,
      })
      .from(shelfEntries)
      .where(
        and(
          eq(shelfEntries.collectorId, collectorId),
          eq(shelfEntries.fragranceId, input.fragranceId),
        ),
      )
      .limit(1),
  ]);

  if (!collectorRow) {
    return { ok: false, code: 'collector_not_found' };
  }

  const review: PublicReviewItem = {
    id: saved.id,
    fragranceId: saved.fragranceId,
    rating: saved.rating,
    wearContexts: saved.wearContexts,
    longevity: saved.longevity,
    projection: saved.projection,
    commentary: saved.commentary,
    createdAt: saved.createdAt.toISOString(),
    updatedAt: saved.updatedAt.toISOString(),
    collector: {
      id: collectorRow.id,
      handle: collectorRow.handle,
      displayName: collectorRow.displayName,
    },
    ownershipBadge: deriveOwnershipBadge(shelfRow ?? null),
    isViewerReview: true,
    viewerHasReported: false,
  };

  return {
    ok: true,
    created,
    fragranceSlug: targetFragrance.slug,
    review,
  };
}

export async function deleteCollectorReview(
  collectorId: string,
  reviewId: string,
): Promise<{ deleted: boolean; fragranceSlug: string | null }> {
  const db = getDb();

  const [existing] = await db
    .select({
      id: reviews.id,
      fragranceSlug: fragrances.slug,
    })
    .from(reviews)
    .innerJoin(fragrances, eq(reviews.fragranceId, fragrances.id))
    .where(
      and(
        eq(reviews.id, reviewId),
        eq(reviews.collectorId, collectorId),
        publishedFragrancesWhere(),
      ),
    )
    .limit(1);

  if (!existing) {
    return { deleted: false, fragranceSlug: null };
  }

  await db
    .delete(reviews)
    .where(and(eq(reviews.id, reviewId), eq(reviews.collectorId, collectorId)));

  return {
    deleted: true,
    fragranceSlug: existing.fragranceSlug,
  };
}

export async function createCollectorReviewReport(
  collectorId: string,
  reviewId: string,
  input: ReviewReportCreateInput,
): Promise<
  | { ok: false; code: 'review_not_found' | 'self_report' | 'already_reported' }
  | { ok: true; reportId: string; fragranceSlug: string }
> {
  const db = getDb();

  const [targetReview] = await db
    .select({
      id: reviews.id,
      collectorId: reviews.collectorId,
      fragranceSlug: fragrances.slug,
    })
    .from(reviews)
    .innerJoin(fragrances, eq(reviews.fragranceId, fragrances.id))
    .where(
      and(
        eq(reviews.id, reviewId),
        eq(reviews.status, 'visible'),
        publishedFragrancesWhere(),
      ),
    )
    .limit(1);

  if (!targetReview) {
    return { ok: false, code: 'review_not_found' };
  }

  if (targetReview.collectorId === collectorId) {
    return { ok: false, code: 'self_report' };
  }

  const inserted = await db
    .insert(reviewReports)
    .values({
      reviewId,
      collectorId,
      reason: input.reason,
      details: input.details,
      status: 'open',
    })
    .onConflictDoNothing({
      target: [reviewReports.reviewId, reviewReports.collectorId],
    })
    .returning({ id: reviewReports.id });

  if (inserted.length === 0) {
    return { ok: false, code: 'already_reported' };
  }

  return {
    ok: true,
    reportId: inserted[0].id,
    fragranceSlug: targetReview.fragranceSlug,
  };
}

export async function toggleCollectorSimilarityVote(
  collectorId: string,
  similarityVoteId: string,
): Promise<
  | { ok: false; code: 'not_found' }
  | { ok: true; voted: boolean; voteCount: number; fragranceSlugs: string[] }
> {
  const db = getDb();

  const [votePair] = await db
    .select({
      id: similarityVotes.id,
      fragranceAId: similarityVotes.fragranceAId,
      fragranceBId: similarityVotes.fragranceBId,
      baselineVoteCount: similarityVotes.voteCount,
    })
    .from(similarityVotes)
    .where(eq(similarityVotes.id, similarityVoteId))
    .limit(1);

  if (!votePair) {
    return { ok: false, code: 'not_found' };
  }

  const pairFragrances = await db
    .select({ id: fragrances.id, slug: fragrances.slug })
    .from(fragrances)
    .where(
      and(
        inArray(fragrances.id, [votePair.fragranceAId, votePair.fragranceBId]),
        publishedFragrancesWhere(),
      ),
    );

  if (pairFragrances.length < 2) {
    return { ok: false, code: 'not_found' };
  }

  const result = await db.transaction(async (tx) => {
    const deleted = await tx
      .delete(similarityVoteEntries)
      .where(
        and(
          eq(similarityVoteEntries.similarityVoteId, similarityVoteId),
          eq(similarityVoteEntries.collectorId, collectorId),
        ),
      )
      .returning({ id: similarityVoteEntries.id });

    let voted = false;
    if (deleted.length === 0) {
      await tx
        .insert(similarityVoteEntries)
        .values({
          similarityVoteId,
          collectorId,
        })
        .onConflictDoNothing({
          target: [similarityVoteEntries.similarityVoteId, similarityVoteEntries.collectorId],
        });
      voted = true;
    }

    const [countRow] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(similarityVoteEntries)
      .where(eq(similarityVoteEntries.similarityVoteId, similarityVoteId));

    return {
      voted,
      voteCount: votePair.baselineVoteCount + (countRow?.count ?? 0),
    };
  });

  return {
    ok: true,
    voted: result.voted,
    voteCount: result.voteCount,
    fragranceSlugs: pairFragrances.map((f) => f.slug),
  };
}

export async function upsertCollectorInspiredByRating(
  collectorId: string,
  inspiredByLinkId: string,
  input: InspiredByRatingUpsertInput,
): Promise<
  | { ok: false; code: 'not_found' }
  | {
      ok: true;
      aggregate: InspiredByAggregate;
      viewerRating: ViewerInspiredByRating;
      fragranceSlugs: string[];
    }
> {
  const db = getDb();

  const [linkRow] = await db
    .select({
      id: inspiredByLinks.id,
      inspiredFragranceId: inspiredByLinks.inspiredFragranceId,
      originalFragranceId: inspiredByLinks.originalFragranceId,
      closenessScore: inspiredByLinks.closenessScore,
      performanceVsOriginal: inspiredByLinks.performanceVsOriginal,
      ratingCount: inspiredByLinks.ratingCount,
    })
    .from(inspiredByLinks)
    .where(eq(inspiredByLinks.id, inspiredByLinkId))
    .limit(1);

  if (!linkRow) {
    return { ok: false, code: 'not_found' };
  }

  const pairFragrances = await db
    .select({ id: fragrances.id, slug: fragrances.slug })
    .from(fragrances)
    .where(
      and(
        inArray(fragrances.id, [linkRow.inspiredFragranceId, linkRow.originalFragranceId]),
        publishedFragrancesWhere(),
      ),
    );

  if (pairFragrances.length < 2) {
    return { ok: false, code: 'not_found' };
  }

  const now = new Date();
  const aggregate = await db.transaction(async (tx) => {
    await tx
      .insert(inspiredByRatings)
      .values({
        inspiredByLinkId,
        collectorId,
        closenessScore: input.closenessScore,
        performanceVsOriginal: input.performanceVsOriginal,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [inspiredByRatings.inspiredByLinkId, inspiredByRatings.collectorId],
        set: {
          closenessScore: input.closenessScore,
          performanceVsOriginal: input.performanceVsOriginal,
          updatedAt: now,
        },
      });

    const liveRows = await tx
      .select({
        closenessScore: inspiredByRatings.closenessScore,
        performanceVsOriginal: inspiredByRatings.performanceVsOriginal,
      })
      .from(inspiredByRatings)
      .where(eq(inspiredByRatings.inspiredByLinkId, inspiredByLinkId));

    return computeInspiredByAggregate(
      {
        closenessScore: linkRow.closenessScore,
        performanceVsOriginal: linkRow.performanceVsOriginal,
        ratingCount: linkRow.ratingCount,
      },
      liveRows,
    );
  });

  return {
    ok: true,
    aggregate,
    viewerRating: {
      closenessScore: input.closenessScore,
      performanceVsOriginal: input.performanceVsOriginal,
    },
    fragranceSlugs: pairFragrances.map((f) => f.slug),
  };
}
