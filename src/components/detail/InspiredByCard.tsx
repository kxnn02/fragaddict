'use client';

import Link from 'next/link';
import { SlidersHorizontal } from '@phosphor-icons/react';
import type { FragranceInspiredByItem } from '@/db/queries/catalog';
import type { InspiredByAggregate, ViewerInspiredByRating } from '@/domain/reviews';

type InspiredByCardProps = {
  item: FragranceInspiredByItem;
  aggregate?: InspiredByAggregate;
  viewerRating?: ViewerInspiredByRating | null;
  onRateClick?: (item: FragranceInspiredByItem) => void;
};

export function InspiredByCard({
  item,
  aggregate,
  viewerRating = null,
  onRateClick,
}: InspiredByCardProps) {
  const { fragrance, direction } = item;
  const isTypographic = !fragrance.imageUrl || fragrance.imageFraming === 'typographic';

  const ratingCount = aggregate?.ratingCount ?? item.ratingCount;
  const closenessScore = aggregate ? aggregate.closenessScore : item.closenessScore;
  const performanceVsOriginal = aggregate
    ? aggregate.performanceVsOriginal
    : item.performanceVsOriginal;
  const hasLiveRatings = ratingCount > 0;

  const relationLabel =
    direction === 'inspired-by'
      ? `Inspired by original${item.linkVerified ? ' · Verified' : ''}`
      : `${fragrance.house.originTier} alternative${item.linkVerified ? ' · Verified' : ''}`;

  const closenessLabel =
    hasLiveRatings && closenessScore !== null
      ? `${closenessScore}% (${ratingCount})`
      : 'Awaiting ratings';

  const performanceLabel =
    hasLiveRatings && performanceVsOriginal ? performanceVsOriginal : 'Awaiting ratings';

  const thumbClass =
    fragrance.imageFraming === 'cover'
      ? 'is-cover'
      : fragrance.imageFraming === 'png'
        ? 'is-png'
        : '';

  return (
    <article className="ibl-card" data-inspired-link-id={item.id}>
      <Link
        href={`/fragrances/${fragrance.slug}`}
        className="ibl-card-link"
        prefetch={false}
      >
        <div className={`ibl-thumb ${fragrance.imageFraming === 'cover' ? 'is-cover' : ''}`}>
          {isTypographic ? (
            <span className="ibl-thumb-typo">{fragrance.name}</span>
          ) : (
            <img
              className={thumbClass || undefined}
              src={fragrance.imageUrl ?? undefined}
              alt={`${fragrance.house.name} ${fragrance.name} bottle`}
              loading="lazy"
            />
          )}
        </div>

        <div className="ibl-link-copy">
          <span className="ibl-rel">{relationLabel}</span>
          <span className="ibl-name">
            {fragrance.house.name} — {fragrance.name}
          </span>
        </div>
      </Link>

      <div className="ibl-body">
        <div className="ibl-metrics">
          <span className="mono-num">
            {fragrance.concentration}
            {fragrance.priceTier ? ` · ${fragrance.priceTier}` : ''}
          </span>
          <span>
            Closeness: <strong className="mono-num">{closenessLabel}</strong>
          </span>
          <span className="perf-pill">Performance vs. Original: {performanceLabel}</span>
        </div>

        {item.verificationNote ? <span className="ibl-note">{item.verificationNote}</span> : null}

        {onRateClick ? (
          <div className="ibl-actions">
            <button
              type="button"
              className={`ibl-rate-btn ${viewerRating ? 'is-rated' : ''}`.trim()}
              data-rate-link-id={item.id}
              onClick={() => onRateClick(item)}
            >
              <SlidersHorizontal
                size={13}
                weight={viewerRating ? 'fill' : 'light'}
                aria-hidden="true"
              />
              <span>
                {viewerRating
                  ? `Your rating: ${viewerRating.closenessScore}% · ${viewerRating.performanceVsOriginal}`
                  : 'Rate closeness'}
              </span>
            </button>
          </div>
        ) : null}
      </div>
    </article>
  );
}
