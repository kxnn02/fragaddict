import { z } from 'zod';
import {
  LONGEVITY_STEPS,
  PERFORMANCE_VS_ORIGINAL_OPTIONS,
  PROJECTION_STEPS,
  WEAR_CONTEXTS,
  type LongevityBand,
  type PerformanceVsOriginal,
  type ProjectionBand,
  type WearContext,
} from '@/domain/catalog';
import type { BottleFormat, ShelfStatus } from '@/domain/shelf';

export const OWNERSHIP_BADGES = ['Owned Full Bottle', 'Owned Decant', 'Tried'] as const;
export type OwnershipBadge = (typeof OWNERSHIP_BADGES)[number];

export const REVIEW_STATUSES = ['visible', 'hidden'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const REVIEW_REPORT_REASONS = [
  'Spam or promotion',
  'Abusive or offensive',
  'Off-topic / not a review',
  'Duplicate or fake review',
] as const;
export type ReviewReportReason = (typeof REVIEW_REPORT_REASONS)[number];

export const REVIEW_REPORT_STATUSES = ['open', 'resolved', 'dismissed'] as const;
export type ReviewReportStatus = (typeof REVIEW_REPORT_STATUSES)[number];

export const CLOSENESS_PRESETS = [60, 70, 80, 85, 90, 95] as const;

export const REVIEW_COMMENTARY_MAX_LENGTH = 1000;
export const REPORT_DETAILS_MAX_LENGTH = 300;

export type PublicReviewItem = {
  id: string;
  fragranceId: string;
  rating: number;
  wearContexts: WearContext[];
  longevity: LongevityBand;
  projection: ProjectionBand;
  commentary: string | null;
  createdAt: string;
  updatedAt: string;
  collector: {
    id: string;
    handle: string;
    displayName: string;
  };
  ownershipBadge: OwnershipBadge | null;
  isViewerReview: boolean;
  viewerHasReported: boolean;
};

export type ReviewWearContextStat = {
  context: WearContext;
  count: number;
  pct: number;
};

export type ReviewAggregates = {
  reviewCount: number;
  averageRating: number | null;
  wearContexts: ReviewWearContextStat[];
  consensusLongevity: LongevityBand | null;
  longevityLevel: number;
  consensusProjection: ProjectionBand | null;
  projectionLevel: number;
};

export type ViewerInspiredByRating = {
  closenessScore: number;
  performanceVsOriginal: PerformanceVsOriginal;
};

export type InspiredByAggregate = {
  closenessScore: number | null;
  performanceVsOriginal: PerformanceVsOriginal | null;
  ratingCount: number;
};

/**
 * Dynamically derive the canonical Ownership Badge from a Collector's Shelf Entry.
 * Never persisted on `reviews` so Shelf Entry edits update Review badges automatically.
 */
export function deriveOwnershipBadge(
  shelfEntry: { status: ShelfStatus; bottleFormat: BottleFormat } | null | undefined,
): OwnershipBadge | null {
  if (!shelfEntry) return null;
  if (shelfEntry.status === 'Owned') {
    return shelfEntry.bottleFormat === 'Full Bottle' ? 'Owned Full Bottle' : 'Owned Decant';
  }
  if (shelfEntry.status === 'Tried') {
    return 'Tried';
  }
  return null;
}

type ReviewAggregateInput = {
  rating: number;
  wearContexts: readonly WearContext[];
  longevity: LongevityBand;
  projection: ProjectionBand;
};

function computeConsensusStep<T extends string>(
  values: readonly T[],
  orderedSteps: readonly T[],
): { value: T; level: number } | null {
  if (values.length === 0) return null;

  const counts = new Map<T, number>();
  let indexSum = 0;
  let validCount = 0;

  for (const val of values) {
    const idx = orderedSteps.indexOf(val);
    if (idx === -1) continue;
    counts.set(val, (counts.get(val) ?? 0) + 1);
    indexSum += idx;
    validCount += 1;
  }

  if (validCount === 0) return null;
  const meanIdx = indexSum / validCount;

  let bestStep: T = orderedSteps[0];
  let bestCount = -1;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (let i = 0; i < orderedSteps.length; i += 1) {
    const step = orderedSteps[i];
    const count = counts.get(step) ?? 0;
    if (count === 0) continue;
    const distance = Math.abs(i - meanIdx);
    if (count > bestCount || (count === bestCount && distance < bestDistance)) {
      bestStep = step;
      bestCount = count;
      bestDistance = distance;
    }
  }

  return {
    value: bestStep,
    level: orderedSteps.indexOf(bestStep) + 1,
  };
}

export function computeReviewAggregates(
  reviews: readonly ReviewAggregateInput[],
): ReviewAggregates {
  const reviewCount = reviews.length;
  if (reviewCount === 0) {
    return {
      reviewCount: 0,
      averageRating: null,
      wearContexts: WEAR_CONTEXTS.map((context) => ({ context, count: 0, pct: 0 })),
      consensusLongevity: null,
      longevityLevel: 0,
      consensusProjection: null,
      projectionLevel: 0,
    };
  }

  let ratingSum = 0;
  const contextCounts = new Map<WearContext, number>();
  const longevities: LongevityBand[] = [];
  const projections: ProjectionBand[] = [];

  for (const review of reviews) {
    ratingSum += review.rating;
    const uniqueContexts = new Set(review.wearContexts);
    for (const ctx of uniqueContexts) {
      contextCounts.set(ctx, (contextCounts.get(ctx) ?? 0) + 1);
    }
    longevities.push(review.longevity);
    projections.push(review.projection);
  }

  const averageRating = Math.round((ratingSum / reviewCount) * 10) / 10;
  const wearContexts: ReviewWearContextStat[] = WEAR_CONTEXTS.map((context) => {
    const count = contextCounts.get(context) ?? 0;
    const pct = Math.round((count / reviewCount) * 100);
    return { context, count, pct };
  });

  const longevityConsensus = computeConsensusStep(longevities, LONGEVITY_STEPS);
  const projectionConsensus = computeConsensusStep(projections, PROJECTION_STEPS);

  return {
    reviewCount,
    averageRating,
    wearContexts,
    consensusLongevity: longevityConsensus?.value ?? null,
    longevityLevel: longevityConsensus?.level ?? 0,
    consensusProjection: projectionConsensus?.value ?? null,
    projectionLevel: projectionConsensus?.level ?? 0,
  };
}

export function filterReviews<
  T extends Pick<PublicReviewItem, 'ownershipBadge' | 'wearContexts'>,
>(
  reviews: readonly T[],
  filters: { ownedOrTriedOnly: boolean; wearContext: WearContext | null },
): T[] {
  return reviews.filter((review) => {
    if (filters.ownedOrTriedOnly && review.ownershipBadge === null) {
      return false;
    }
    if (filters.wearContext && !review.wearContexts.includes(filters.wearContext)) {
      return false;
    }
    return true;
  });
}

/**
 * Compute live aggregate metrics for an Inspired-By Link.
 *
 * Invariant: seeded starter links ship with a baseline (normally `ratingCount: 0`
 * and null scores). When no live Collector rows exist in `inspired_by_ratings`,
 * the seeded baseline is returned as-is; once any live ratings exist, they
 * completely supersede the baseline so aggregates are always derived
 * deterministically from live rows without double-counting or drift.
 */
export function computeInspiredByAggregate(
  baseline: InspiredByAggregate,
  liveRatings: readonly ViewerInspiredByRating[],
): InspiredByAggregate {
  if (liveRatings.length === 0) {
    return baseline;
  }

  let closenessSum = 0;
  const perfCounts = new Map<PerformanceVsOriginal, number>();

  for (const item of liveRatings) {
    closenessSum += item.closenessScore;
    perfCounts.set(
      item.performanceVsOriginal,
      (perfCounts.get(item.performanceVsOriginal) ?? 0) + 1,
    );
  }

  const closenessScore = Math.round(closenessSum / liveRatings.length);
  let performanceVsOriginal: PerformanceVsOriginal = PERFORMANCE_VS_ORIGINAL_OPTIONS[0];
  let bestCount = -1;

  for (const opt of PERFORMANCE_VS_ORIGINAL_OPTIONS) {
    const count = perfCounts.get(opt) ?? 0;
    if (count > bestCount) {
      bestCount = count;
      performanceVsOriginal = opt;
    }
  }

  return {
    closenessScore,
    performanceVsOriginal,
    ratingCount: liveRatings.length,
  };
}

export const ReviewIdSchema = z.string().uuid('Invalid Review ID.');

export const ReviewUpsertSchema = z.object({
  fragranceId: z.string().uuid('Select a valid Fragrance.'),
  rating: z
    .number()
    .int('Rating must be a whole number from 1 to 5.')
    .min(1, 'Select a rating from 1 to 5.')
    .max(5, 'Select a rating from 1 to 5.'),
  wearContexts: z
    .array(z.enum(WEAR_CONTEXTS))
    .min(1, 'Select at least one tropical Wear Context.')
    .transform((items) => WEAR_CONTEXTS.filter((ctx) => items.includes(ctx))),
  longevity: z.enum(LONGEVITY_STEPS, {
    message: 'Select a Philippine-climate longevity band.',
  }),
  projection: z.enum(PROJECTION_STEPS, {
    message: 'Select a projection level.',
  }),
  commentary: z
    .union([z.string(), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined || val === null) return null;
      const trimmed = val.trim();
      return trimmed.length > 0 ? trimmed : null;
    })
    .refine(
      (val) => val === null || val.length <= REVIEW_COMMENTARY_MAX_LENGTH,
      `Commentary must be ${REVIEW_COMMENTARY_MAX_LENGTH} characters or fewer.`,
    ),
});

export type ReviewUpsertInput = z.infer<typeof ReviewUpsertSchema>;

export const InspiredByRatingUpsertSchema = z.object({
  closenessScore: z
    .number()
    .int('Closeness score must be a whole percentage from 0 to 100.')
    .min(0, 'Closeness score must be between 0% and 100%.')
    .max(100, 'Closeness score must be between 0% and 100%.'),
  performanceVsOriginal: z.enum(PERFORMANCE_VS_ORIGINAL_OPTIONS, {
    message: 'Select how performance compares to the original.',
  }),
});

export type InspiredByRatingUpsertInput = z.infer<typeof InspiredByRatingUpsertSchema>;

export const ReviewReportCreateSchema = z.object({
  reason: z.enum(REVIEW_REPORT_REASONS, {
    message: 'Select a reason for reporting this Review.',
  }),
  details: z
    .union([z.string(), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined || val === null) return null;
      const trimmed = val.trim();
      return trimmed.length > 0 ? trimmed : null;
    })
    .refine(
      (val) => val === null || val.length <= REPORT_DETAILS_MAX_LENGTH,
      `Report details must be ${REPORT_DETAILS_MAX_LENGTH} characters or fewer.`,
    ),
});

export type ReviewReportCreateInput = z.infer<typeof ReviewReportCreateSchema>;
