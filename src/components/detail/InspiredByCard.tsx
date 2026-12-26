import Link from 'next/link';
import type { FragranceInspiredByItem } from '@/db/queries/catalog';

type InspiredByCardProps = {
  item: FragranceInspiredByItem;
};

export function InspiredByCard({ item }: InspiredByCardProps) {
  const { fragrance, direction } = item;
  const isTypographic = !fragrance.imageUrl || fragrance.imageFraming === 'typographic';
  const hasLiveRatings = item.ratingCount > 0;

  const relationLabel =
    direction === 'inspired-by'
      ? `Inspired by original${item.linkVerified ? ' · Verified' : ''}`
      : `${fragrance.house.originTier} alternative${item.linkVerified ? ' · Verified' : ''}`;

  const closenessLabel =
    hasLiveRatings && item.closenessScore !== null
      ? `${item.closenessScore}% (${item.ratingCount})`
      : 'Awaiting ratings';

  const performanceLabel =
    hasLiveRatings && item.performanceVsOriginal
      ? item.performanceVsOriginal
      : 'Awaiting ratings';

  const thumbClass =
    fragrance.imageFraming === 'cover'
      ? 'is-cover'
      : fragrance.imageFraming === 'png'
        ? 'is-png'
        : '';

  return (
    <Link href={`/fragrances/${fragrance.slug}`} className="ibl-card" prefetch={false}>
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

      <div className="ibl-body">
        <span className="ibl-rel">{relationLabel}</span>
        <span className="ibl-name">
          {fragrance.house.name} — {fragrance.name}
        </span>
        <div className="ibl-metrics">
          <span>
            {fragrance.concentration} · {fragrance.priceTier}
          </span>
          <span>
            Closeness: <strong>{closenessLabel}</strong>
          </span>
          <span className="perf-pill">Performance vs. Original: {performanceLabel}</span>
        </div>
        {item.verificationNote ? <span className="ibl-note">{item.verificationNote}</span> : null}
      </div>
    </Link>
  );
}
