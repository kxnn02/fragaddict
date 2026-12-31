'use client';

import { createContext, useContext, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Flag, PencilSimple, Star, X } from '@phosphor-icons/react';
import { LazyReportReviewSheet } from '@/components/reviews/LazyReportReviewSheet';
import { LazyReviewSheet } from '@/components/reviews/LazyReviewSheet';
import type { ReviewSheetFragranceTarget } from '@/components/reviews/ReviewSheet';
import { resolveViewerAuthRedirect } from '@/components/shelf/LazyShelfEntrySheet';
import { ChipRow } from '@/components/ui/ChipRow';
import { ScoreRing } from '@/components/ui/ScoreRing';
import {
  WEAR_CONTEXTS,
  type WearContext,
} from '@/domain/catalog';
import {
  computeReviewAggregates,
  filterReviews,
  type PublicReviewItem,
  type ReviewAggregates,
} from '@/domain/reviews';
import { formatCollectorHandle, type ViewerShelfAuthState } from '@/domain/shelf';

type FragranceReviewsContextValue = {
  fragrance: ReviewSheetFragranceTarget;
  inferredWearContexts: WearContext[];
  reviews: PublicReviewItem[];
  aggregates: ReviewAggregates;
  viewerReview: PublicReviewItem | null;
  ownedOrTriedOnly: boolean;
  setOwnedOrTriedOnly: (next: boolean) => void;
  selectedWearContext: WearContext | null;
  toggleWearContextFilter: (ctx: WearContext) => void;
  clearWearContextFilter: () => void;
  openReviewSheet: () => void;
  openReportSheet: (review: PublicReviewItem) => void;
};

const FragranceReviewsContext = createContext<FragranceReviewsContextValue | null>(null);

function useFragranceReviews(): FragranceReviewsContextValue {
  const ctx = useContext(FragranceReviewsContext);
  if (!ctx) {
    throw new Error('FragranceReviews subcomponents must be inside FragranceReviewsProvider.');
  }
  return ctx;
}

type FragranceReviewsProviderProps = {
  fragrance: ReviewSheetFragranceTarget;
  inferredWearContexts: WearContext[];
  initialReviews: PublicReviewItem[];
  viewerAuth: ViewerShelfAuthState;
  children: React.ReactNode;
};

export function FragranceReviewsProvider({
  fragrance,
  inferredWearContexts,
  initialReviews,
  viewerAuth,
  children,
}: FragranceReviewsProviderProps) {
  const router = useRouter();
  const [prevInitialReviews, setPrevInitialReviews] = useState(initialReviews);
  const [reviews, setReviews] = useState<PublicReviewItem[]>(initialReviews);
  const [ownedOrTriedOnly, setOwnedOrTriedOnly] = useState(false);
  const [selectedWearContext, setSelectedWearContext] = useState<WearContext | null>(null);

  const [reviewSheetOpen, setReviewSheetOpen] = useState(false);
  const [reviewSheetMounted, setReviewSheetMounted] = useState(false);
  const [reportSheetOpen, setReportSheetOpen] = useState(false);
  const [reportSheetMounted, setReportSheetMounted] = useState(false);
  const [reportTarget, setReportTarget] = useState<PublicReviewItem | null>(null);

  if (prevInitialReviews !== initialReviews) {
    setPrevInitialReviews(initialReviews);
    setReviews(initialReviews);
  }

  const aggregates = computeReviewAggregates(reviews);
  const viewerReview = reviews.find((r) => r.isViewerReview) ?? null;

  function openReviewSheet() {
    const redirectHref = resolveViewerAuthRedirect(
      viewerAuth,
      `/fragrances/${fragrance.slug}`,
    );
    if (redirectHref) {
      router.push(redirectHref);
      return;
    }
    setReviewSheetMounted(true);
    setReviewSheetOpen(true);
  }

  function openReportSheet(review: PublicReviewItem) {
    const redirectHref = resolveViewerAuthRedirect(
      viewerAuth,
      `/fragrances/${fragrance.slug}`,
    );
    if (redirectHref) {
      router.push(redirectHref);
      return;
    }
    setReportTarget(review);
    setReportSheetMounted(true);
    setReportSheetOpen(true);
  }

  function handleReviewSaved(saved: PublicReviewItem) {
    setReviews((prev) => {
      const exists = prev.some((r) => r.id === saved.id);
      if (exists) {
        return prev.map((r) => (r.id === saved.id ? saved : r));
      }
      return [saved, ...prev];
    });
    router.refresh();
  }

  function handleReviewDeleted(reviewId: string) {
    setReviews((prev) => prev.filter((r) => r.id !== reviewId));
    router.refresh();
  }

  function handleReviewReported(reviewId: string) {
    setReviews((prev) =>
      prev.map((r) => (r.id === reviewId ? { ...r, viewerHasReported: true } : r)),
    );
    router.refresh();
  }

  function toggleWearContextFilter(ctx: WearContext) {
    setSelectedWearContext((prev) => (prev === ctx ? null : ctx));
  }

  return (
    <FragranceReviewsContext.Provider
      value={{
        fragrance,
        inferredWearContexts,
        reviews,
        aggregates,
        viewerReview,
        ownedOrTriedOnly,
        setOwnedOrTriedOnly,
        selectedWearContext,
        toggleWearContextFilter,
        clearWearContextFilter: () => setSelectedWearContext(null),
        openReviewSheet,
        openReportSheet,
      }}
    >
      {children}

      {reviewSheetMounted && viewerAuth.kind === 'collector' ? (
        <LazyReviewSheet
          open={reviewSheetOpen}
          onOpenChange={setReviewSheetOpen}
          fragrance={fragrance}
          existingReview={viewerReview}
          onSaved={handleReviewSaved}
          onDeleted={handleReviewDeleted}
        />
      ) : null}

      {reportSheetMounted && viewerAuth.kind === 'collector' ? (
        <LazyReportReviewSheet
          open={reportSheetOpen}
          onOpenChange={setReportSheetOpen}
          targetReview={reportTarget}
          onReported={handleReviewReported}
        />
      ) : null}
    </FragranceReviewsContext.Provider>
  );
}

export function CommunityRatingValue() {
  const { aggregates } = useFragranceReviews();
  if (aggregates.reviewCount === 0 || aggregates.averageRating === null) {
    return <span className="spec-val mono-num">Unrated (0)</span>;
  }
  return (
    <span className="spec-val mono-num" data-community-rating="live">
      {aggregates.averageRating.toFixed(1)} / 5 ({aggregates.reviewCount})
    </span>
  );
}

export function CommunityScoreRing() {
  const { aggregates } = useFragranceReviews();
  const hasReviews = aggregates.reviewCount > 0 && aggregates.averageRating !== null;

  return (
    <div className="beli-hero-score" data-hero-score-ring="true">
      <ScoreRing
        score={hasReviews ? aggregates.averageRating : null}
        scale="5"
        size="lg"
        ariaLabel={
          hasReviews
            ? `Collector score ${(aggregates.averageRating! * 2).toFixed(1)} out of 10 from ${aggregates.reviewCount} ${aggregates.reviewCount === 1 ? 'review' : 'reviews'}`
            : 'Not yet rated by collectors'
        }
      />
      <span className="beli-hero-score-caption mono-num">
        {hasReviews
          ? `${aggregates.reviewCount} ${aggregates.reviewCount === 1 ? 'review' : 'reviews'}`
          : 'Unrated'}
      </span>
    </div>
  );
}

export function MobileReviewDockButton() {
  const { viewerReview, openReviewSheet } = useFragranceReviews();
  const label = viewerReview ? 'Edit Review' : 'Write Review';

  return (
    <button
      type="button"
      className="beli-dock-btn is-secondary"
      data-mobile-dock-review="true"
      onClick={openReviewSheet}
    >
      <PencilSimple
        size={16}
        weight={viewerReview ? 'fill' : 'light'}
        aria-hidden="true"
      />
      <span>{label}</span>
    </button>
  );
}

export function WriteReviewButton({ variant = 'secondary' }: { variant?: 'primary' | 'secondary' }) {
  const { viewerReview, openReviewSheet } = useFragranceReviews();
  const label = viewerReview ? 'Edit Your Review' : 'Write Review';

  return (
    <button
      type="button"
      className={variant === 'primary' ? 'btn-primary' : 'btn-secondary'}
      data-write-review-btn="true"
      onClick={openReviewSheet}
    >
      <PencilSimple size={15} weight={viewerReview ? 'fill' : 'light'} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

export function TropicalWearContextSection() {
  const {
    inferredWearContexts,
    aggregates,
    selectedWearContext,
    toggleWearContextFilter,
    openReviewSheet,
  } = useFragranceReviews();

  const hasLiveReviews = aggregates.reviewCount > 0;
  const statsByContext = new Map(aggregates.wearContexts.map((w) => [w.context, w]));

  return (
    <section className="detail-section" aria-label="Tropical Wear Context and performance">
      <div className="section-head">
        <h2 className="section-title">Tropical Wear Context</h2>
        <span className="section-sub">
          {hasLiveReviews
            ? `${aggregates.reviewCount} ${aggregates.reviewCount === 1 ? 'Review' : 'Reviews'} · Tap a ring to filter`
            : '0 community Reviews yet · Estimated from catalog profile'}
        </span>
      </div>

      {hasLiveReviews ? (
        <div className="beli-wear-rings-wrap" data-wear-telemetry="live">
          <div className="beli-wear-rings-grid">
            {WEAR_CONTEXTS.map((context) => {
              const stat = statsByContext.get(context);
              const pct = stat?.pct ?? 0;
              const isSelected = selectedWearContext === context;
              const ringScore = pct > 0 ? pct / 10 : null;
              return (
                <button
                  key={context}
                  type="button"
                  className={`beli-wear-ring-card ${isSelected ? 'is-selected' : ''}`.trim()}
                  aria-pressed={isSelected}
                  data-wear-bar={context}
                  onClick={() => toggleWearContextFilter(context)}
                >
                  <ScoreRing
                    score={ringScore}
                    scale="10"
                    size="md"
                    ariaLabel={`${context} ${pct}% consensus`}
                  />
                  <span className="beli-wear-ring-name">{context}</span>
                  <span className="beli-wear-ring-pct mono-num">{pct}%</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="wear-estimated-block" data-wear-telemetry="estimated">
          <div className="wear-estimated-row">
            <span className="wear-estimated-label">Estimated fit</span>
            <ul className="wear-estimated-pills" aria-label="Estimated Wear Context fit">
              {inferredWearContexts.map((context) => (
                <li
                  key={context}
                  className="wear-estimated-pill"
                  data-estimated-fit-pill={context}
                >
                  {context}
                </li>
              ))}
            </ul>
          </div>

          <div className="wear-estimated-cta-row">
            <p className="wear-footnote">
              Inferred from accords and concentration. Live consensus bars activate after the
              first Philippine wear report.
            </p>
            <button
              type="button"
              className="btn-secondary wear-first-report-btn"
              data-log-first-report-btn="true"
              onClick={openReviewSheet}
            >
              <PencilSimple size={14} weight="light" aria-hidden="true" />
              <span>Log the first PH wear report</span>
            </button>
          </div>
        </div>
      )}

      <div className="perf-strips">
        <div className="perf-box" data-perf-strip="longevity">
          <span className="perf-box-label">Longevity (PH climate)</span>
          <span className="perf-box-val">
            {aggregates.consensusLongevity ?? 'Awaiting reports'}
          </span>
          <div className="perf-segments" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((step) => (
              <span key={step} className={step <= aggregates.longevityLevel ? 'on' : undefined} />
            ))}
          </div>
          <span className="perf-box-scale">Scale: &lt;2h to 8h+</span>
        </div>

        <div className="perf-box" data-perf-strip="projection">
          <span className="perf-box-label">Projection</span>
          <span className="perf-box-val">
            {aggregates.consensusProjection ?? 'Awaiting reports'}
          </span>
          <div className="perf-segments four" aria-hidden="true">
            {[1, 2, 3, 4].map((step) => (
              <span key={step} className={step <= aggregates.projectionLevel ? 'on' : undefined} />
            ))}
          </div>
          <span className="perf-box-scale">Scale: Skin Scent to Beast Mode</span>
        </div>
      </div>
    </section>
  );
}

export function CommunityReviewsSection() {
  const {
    fragrance,
    reviews,
    ownedOrTriedOnly,
    setOwnedOrTriedOnly,
    selectedWearContext,
    clearWearContextFilter,
    openReviewSheet,
    openReportSheet,
  } = useFragranceReviews();

  const filteredReviews = filterReviews(reviews, {
    ownedOrTriedOnly,
    wearContext: selectedWearContext,
  });

  return (
    <section
      id="community-reviews"
      className="detail-section"
      aria-label="Community Reviews"
    >
      <div className="section-head">
        <div>
          <h2 className="section-title">Reviews ({reviews.length})</h2>
          <span className="section-sub">Live Collector Reviews</span>
        </div>
        <WriteReviewButton variant="secondary" />
      </div>

      {reviews.length > 0 ? (
        <ChipRow ariaLabel="Review filters" className="review-controls">
          <button
            type="button"
            className={`beli-chip ${ownedOrTriedOnly ? 'is-active' : ''}`.trim()}
            aria-pressed={ownedOrTriedOnly}
            data-filter-owned-tried="true"
            onClick={() => setOwnedOrTriedOnly(!ownedOrTriedOnly)}
          >
            Owned / Tried only
          </button>

          {selectedWearContext ? (
            <button
              type="button"
              className="beli-chip is-active review-wear-filter-chip"
              aria-label={`Clear ${selectedWearContext} filter`}
              data-active-wear-filter={selectedWearContext}
              onClick={clearWearContextFilter}
            >
              <span>{selectedWearContext}</span>
              <X size={12} weight="light" aria-hidden="true" />
            </button>
          ) : null}
        </ChipRow>
      ) : null}

      {reviews.length === 0 ? (
        <div className="empty-telemetry">
          No live Collector Reviews have been submitted for {fragrance.name} yet. Ownership
          Badges (Owned Full Bottle, Owned Decant, Tried) and Philippine wear notes will appear
          here once reviews are logged.
        </div>
      ) : filteredReviews.length === 0 ? (
        <div className="empty-telemetry">
          No Reviews match the active filters.{' '}
          <button
            type="button"
            className="rsheet-clear-link"
            onClick={() => {
              setOwnedOrTriedOnly(false);
              clearWearContextFilter();
            }}
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="review-list">
          {filteredReviews.map((review) => (
            <article
              key={review.id}
              className="review-card"
              data-review-id={review.id}
              data-review-handle={review.collector.handle}
            >
              <div className="review-card-head">
                <div className="review-author-group">
                  <Link
                    href={`/${formatCollectorHandle(review.collector.handle)}`}
                    className="review-author-link"
                    prefetch={false}
                  >
                    {formatCollectorHandle(review.collector.handle)}
                  </Link>
                  {review.ownershipBadge ? (
                    <span className="ownership-badge" data-ownership-badge={review.ownershipBadge}>
                      {review.ownershipBadge}
                    </span>
                  ) : null}
                </div>

                <div className="beli-review-score-group">
                  <ScoreRing score={review.rating} scale="5" size="sm" />
                  <span className="review-rating mono-num" aria-label={`Rated ${review.rating} out of 5`}>
                    <Star size={12} weight="fill" aria-hidden="true" />
                    <span>{review.rating} / 5</span>
                  </span>
                </div>
              </div>

              <div className="review-tags">
                {review.wearContexts.map((ctx) => (
                  <span key={ctx} className="mini-tag">
                    {ctx}
                  </span>
                ))}
                <span className="mini-tag is-perf">{review.longevity}</span>
                <span className="mini-tag is-perf">{review.projection}</span>
              </div>

              {review.commentary ? <p className="review-text">{review.commentary}</p> : null}

              <div className="review-card-foot">
                <span className="review-date tabular">
                  {new Date(review.updatedAt).toLocaleDateString('en-PH', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                    timeZone: 'Asia/Manila',
                  })}
                </span>

                {review.isViewerReview ? (
                  <button
                    type="button"
                    className="review-action-btn"
                    data-edit-review-btn={review.id}
                    onClick={openReviewSheet}
                  >
                    <PencilSimple size={13} weight="light" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className={`review-action-btn ${review.viewerHasReported ? 'is-reported' : ''}`.trim()}
                    data-report-review-btn={review.id}
                    disabled={review.viewerHasReported}
                    onClick={() => openReportSheet(review)}
                  >
                    <Flag
                      size={13}
                      weight={review.viewerHasReported ? 'fill' : 'light'}
                      aria-hidden="true"
                    />
                    <span>{review.viewerHasReported ? 'Reported' : 'Report'}</span>
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
