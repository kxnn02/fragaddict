import { describe, expect, it } from 'vitest';
import {
  computeInspiredByAggregate,
  computeReviewAggregates,
  deriveOwnershipBadge,
  filterReviews,
  InspiredByRatingUpsertSchema,
  ReviewReportCreateSchema,
  ReviewUpsertSchema,
  type PublicReviewItem,
} from '@/domain/reviews';

function makeReview(overrides: Partial<PublicReviewItem> = {}): PublicReviewItem {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    fragranceId: '22222222-2222-4222-8222-222222222222',
    rating: 4,
    wearContexts: ['Commute / Heat'],
    longevity: '6–8h',
    projection: 'Moderate',
    commentary: 'Crisp in Manila heat.',
    createdAt: '2026-04-01T00:00:00.000Z',
    updatedAt: '2026-04-01T00:00:00.000Z',
    collector: {
      id: '33333333-3333-4333-8333-333333333333',
      handle: 'mikoscent',
      displayName: 'Miko',
    },
    ownershipBadge: 'Owned Full Bottle',
    isViewerReview: false,
    viewerHasReported: false,
    ...overrides,
  };
}

describe('deriveOwnershipBadge', () => {
  it('maps Owned + Full Bottle to Owned Full Bottle', () => {
    expect(deriveOwnershipBadge({ status: 'Owned', bottleFormat: 'Full Bottle' })).toBe(
      'Owned Full Bottle',
    );
  });

  it('maps Owned + Decant and Owned + Sample to Owned Decant', () => {
    expect(deriveOwnershipBadge({ status: 'Owned', bottleFormat: 'Decant' })).toBe(
      'Owned Decant',
    );
    expect(deriveOwnershipBadge({ status: 'Owned', bottleFormat: 'Sample' })).toBe(
      'Owned Decant',
    );
  });

  it('maps Tried (any bottle format) to Tried', () => {
    expect(deriveOwnershipBadge({ status: 'Tried', bottleFormat: 'Sample' })).toBe('Tried');
    expect(deriveOwnershipBadge({ status: 'Tried', bottleFormat: 'Decant' })).toBe('Tried');
    expect(deriveOwnershipBadge({ status: 'Tried', bottleFormat: 'Full Bottle' })).toBe('Tried');
  });

  it('returns null for Wishlist or missing Shelf Entry', () => {
    expect(deriveOwnershipBadge({ status: 'Wishlist', bottleFormat: 'Full Bottle' })).toBeNull();
    expect(deriveOwnershipBadge(null)).toBeNull();
    expect(deriveOwnershipBadge(undefined)).toBeNull();
  });
});

describe('computeReviewAggregates', () => {
  it('returns empty aggregates when there are zero reviews', () => {
    const agg = computeReviewAggregates([]);
    expect(agg.reviewCount).toBe(0);
    expect(agg.averageRating).toBeNull();
    expect(agg.consensusLongevity).toBeNull();
    expect(agg.longevityLevel).toBe(0);
    expect(agg.consensusProjection).toBeNull();
    expect(agg.projectionLevel).toBe(0);
    expect(agg.wearContexts.every((w) => w.count === 0 && w.pct === 0)).toBe(true);
  });

  it('computes average rating, Wear Context percentages, and consensus longevity/projection', () => {
    const agg = computeReviewAggregates([
      {
        rating: 5,
        wearContexts: ['Commute / Heat', 'Aircon / Office'],
        longevity: '6–8h',
        projection: 'Strong',
      },
      {
        rating: 4,
        wearContexts: ['Commute / Heat', 'Casual / Everyday'],
        longevity: '6–8h',
        projection: 'Moderate',
      },
      {
        rating: 4,
        wearContexts: ['Night Out / Date'],
        longevity: '8h+',
        projection: 'Strong',
      },
    ]);

    expect(agg.reviewCount).toBe(3);
    expect(agg.averageRating).toBe(4.3);

    const byContext = Object.fromEntries(agg.wearContexts.map((w) => [w.context, w]));
    expect(byContext['Commute / Heat']).toEqual({
      context: 'Commute / Heat',
      count: 2,
      pct: 67,
    });
    expect(byContext['Aircon / Office']).toEqual({
      context: 'Aircon / Office',
      count: 1,
      pct: 33,
    });
    expect(byContext['Rainy / Cool']).toEqual({
      context: 'Rainy / Cool',
      count: 0,
      pct: 0,
    });

    expect(agg.consensusLongevity).toBe('6–8h');
    expect(agg.longevityLevel).toBe(4);
    expect(agg.consensusProjection).toBe('Strong');
    expect(agg.projectionLevel).toBe(3);
  });
});

describe('filterReviews', () => {
  const reviews: PublicReviewItem[] = [
    makeReview({
      id: 'a',
      ownershipBadge: 'Owned Full Bottle',
      wearContexts: ['Commute / Heat', 'Aircon / Office'],
    }),
    makeReview({
      id: 'b',
      ownershipBadge: 'Tried',
      wearContexts: ['Night Out / Date'],
    }),
    makeReview({
      id: 'c',
      ownershipBadge: null,
      wearContexts: ['Commute / Heat'],
    }),
  ];

  it('filters by ownedOrTriedOnly', () => {
    const filtered = filterReviews(reviews, { ownedOrTriedOnly: true, wearContext: null });
    expect(filtered.map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('filters by wearContext', () => {
    const filtered = filterReviews(reviews, {
      ownedOrTriedOnly: false,
      wearContext: 'Commute / Heat',
    });
    expect(filtered.map((r) => r.id)).toEqual(['a', 'c']);
  });

  it('combines ownedOrTriedOnly and wearContext', () => {
    const filtered = filterReviews(reviews, {
      ownedOrTriedOnly: true,
      wearContext: 'Commute / Heat',
    });
    expect(filtered.map((r) => r.id)).toEqual(['a']);
  });
});

describe('computeInspiredByAggregate', () => {
  it('returns baseline when there are no live ratings', () => {
    expect(
      computeInspiredByAggregate(
        { closenessScore: null, performanceVsOriginal: null, ratingCount: 0 },
        [],
      ),
    ).toEqual({
      closenessScore: null,
      performanceVsOriginal: null,
      ratingCount: 0,
    });
  });

  it('computes rounded average closeness and mode performance from live ratings', () => {
    const agg = computeInspiredByAggregate(
      { closenessScore: null, performanceVsOriginal: null, ratingCount: 0 },
      [
        { closenessScore: 85, performanceVsOriginal: 'Stronger' },
        { closenessScore: 90, performanceVsOriginal: 'Stronger' },
        { closenessScore: 80, performanceVsOriginal: 'Comparable' },
      ],
    );

    expect(agg).toEqual({
      closenessScore: 85,
      performanceVsOriginal: 'Stronger',
      ratingCount: 3,
    });
  });
});

describe('Review & Signal Zod schemas', () => {
  it('validates ReviewUpsertSchema and normalizes blank commentary to null', () => {
    const parsed = ReviewUpsertSchema.safeParse({
      fragranceId: '22222222-2222-4222-8222-222222222222',
      rating: 5,
      wearContexts: ['Commute / Heat', 'Commute / Heat', 'Aircon / Office'],
      longevity: '6–8h',
      projection: 'Moderate',
      commentary: '   ',
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.wearContexts).toEqual(['Commute / Heat', 'Aircon / Office']);
      expect(parsed.data.commentary).toBeNull();
    }
  });

  it('rejects empty wearContexts or out-of-range rating', () => {
    expect(
      ReviewUpsertSchema.safeParse({
        fragranceId: '22222222-2222-4222-8222-222222222222',
        rating: 6,
        wearContexts: ['Commute / Heat'],
        longevity: '4–6h',
        projection: 'Moderate',
      }).success,
    ).toBe(false);

    expect(
      ReviewUpsertSchema.safeParse({
        fragranceId: '22222222-2222-4222-8222-222222222222',
        rating: 4,
        wearContexts: [],
        longevity: '4–6h',
        projection: 'Moderate',
      }).success,
    ).toBe(false);
  });

  it('validates InspiredByRatingUpsertSchema and ReviewReportCreateSchema', () => {
    expect(
      InspiredByRatingUpsertSchema.safeParse({
        closenessScore: 88,
        performanceVsOriginal: 'Comparable',
      }).success,
    ).toBe(true);

    expect(
      InspiredByRatingUpsertSchema.safeParse({
        closenessScore: 105,
        performanceVsOriginal: 'Comparable',
      }).success,
    ).toBe(false);

    const reportParsed = ReviewReportCreateSchema.safeParse({
      reason: 'Spam or promotion',
      details: '  Affiliate link spam  ',
    });
    expect(reportParsed.success).toBe(true);
    if (reportParsed.success) {
      expect(reportParsed.data.details).toBe('Affiliate link spam');
    }
  });
});
