import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CaretLeft } from '@phosphor-icons/react/ssr';
import { and, eq, inArray, sql } from 'drizzle-orm';
import '@/styles/beli-detail.css';
import { ReferenceLinksBox } from '@/components/detail/ReferenceLinksBox';
import {
  CatalogShelfQuickAddProvider,
  QuickShelfButton,
} from '@/components/shelf/CatalogShelfQuickAdd';
import { ScoreRing } from '@/components/ui/ScoreRing';
import { getDb } from '@/db';
import { getHouseDetailBySlug } from '@/db/queries/catalog';
import { getViewerShelfEntryBadges } from '@/db/queries/shelf';
import { reviews, shelfEntries } from '@/db/schema';
import { formatPriceTierRange, getAccordColor, truncateMetaDescription } from '@/domain/catalog';
import { toViewerShelfAuthState } from '@/domain/shelf';
import { getViewerContext } from '@/lib/session';

export const dynamic = 'force-dynamic';

const loadHouse = cache(getHouseDetailBySlug);

type HousePageProps = {
  params: Promise<{ slug: string }>;
};

type FragranceTelemetry = {
  avgRating: number | null;
  reviewCount: number;
  shelfCount: number;
};

async function getHouseLineupTelemetry(fragranceIds: string[]): Promise<{
  byFragranceId: Map<string, FragranceTelemetry>;
  houseAvgRating: number | null;
  totalReviews: number;
  totalShelfSaves: number;
}> {
  const byFragranceId = new Map<string, FragranceTelemetry>();
  if (fragranceIds.length === 0) {
    return {
      byFragranceId,
      houseAvgRating: null,
      totalReviews: 0,
      totalShelfSaves: 0,
    };
  }

  const db = getDb();
  const [reviewStats, shelfStats] = await Promise.all([
    db
      .select({
        fragranceId: reviews.fragranceId,
        reviewCount: sql<number>`count(*)::int`,
        ratingSum: sql<number>`coalesce(sum(${reviews.rating}), 0)::float`,
      })
      .from(reviews)
      .where(
        and(
          inArray(reviews.fragranceId, fragranceIds),
          eq(reviews.status, 'visible'),
        ),
      )
      .groupBy(reviews.fragranceId),
    db
      .select({
        fragranceId: shelfEntries.fragranceId,
        shelfCount: sql<number>`count(*)::int`,
      })
      .from(shelfEntries)
      .where(inArray(shelfEntries.fragranceId, fragranceIds))
      .groupBy(shelfEntries.fragranceId),
  ]);

  let totalReviews = 0;
  let totalRatingSum = 0;
  let totalShelfSaves = 0;

  for (const id of fragranceIds) {
    byFragranceId.set(id, { avgRating: null, reviewCount: 0, shelfCount: 0 });
  }

  for (const row of reviewStats) {
    const count = Number(row.reviewCount) || 0;
    const sum = Number(row.ratingSum) || 0;
    totalReviews += count;
    totalRatingSum += sum;
    const current = byFragranceId.get(row.fragranceId);
    if (current && count > 0) {
      current.reviewCount = count;
      current.avgRating = Math.round((sum / count) * 10) / 10;
    }
  }

  for (const row of shelfStats) {
    const count = Number(row.shelfCount) || 0;
    totalShelfSaves += count;
    const current = byFragranceId.get(row.fragranceId);
    if (current) {
      current.shelfCount = count;
    }
  }

  const houseAvgRating =
    totalReviews > 0 ? Math.round((totalRatingSum / totalReviews) * 10) / 10 : null;

  return {
    byFragranceId,
    houseAvgRating,
    totalReviews,
    totalShelfSaves,
  };
}

export async function generateMetadata({ params }: HousePageProps): Promise<Metadata> {
  const { slug } = await params;
  const house = await loadHouse(slug);

  if (!house) {
    return {
      title: 'House Not Found',
      robots: { index: false, follow: false },
    };
  }

  const title = `${house.name} (${house.originTier})`;
  const description = truncateMetaDescription(
    `${house.name} — ${house.originTier} perfumery from ${house.country}. ${house.summary}`,
  );

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'website',
    },
  };
}

export default async function HouseDetailPage({ params }: HousePageProps) {
  const { slug } = await params;
  const [house, viewer] = await Promise.all([loadHouse(slug), getViewerContext()]);

  if (!house) {
    notFound();
  }

  const viewerAuth = toViewerShelfAuthState(viewer);
  const lineupIds = house.fragrances.map((item) => item.id);

  const [initialShelfEntries, telemetry] = await Promise.all([
    viewer.collector
      ? getViewerShelfEntryBadges(viewer.collector.id, lineupIds)
      : Promise.resolve([]),
    getHouseLineupTelemetry(lineupIds),
  ]);

  const count = house.fragrances.length;
  const priceRange = formatPriceTierRange(house.fragrances.map((item) => item.priceTier));
  const hasReferences = house.sources.length > 0 || house.whereToSniff.length > 0;
  const viewerSavedCount = initialShelfEntries.length;

  const rankedFragrances = house.fragrances
    .map((item, idx) => ({
      item,
      idx,
      stats: telemetry.byFragranceId.get(item.id) ?? {
        avgRating: null,
        reviewCount: 0,
        shelfCount: 0,
      },
    }))
    .sort((a, b) => {
      const ratingA = a.stats.avgRating ?? -1;
      const ratingB = b.stats.avgRating ?? -1;
      if (ratingB !== ratingA) return ratingB - ratingA;
      if (b.stats.shelfCount !== a.stats.shelfCount) {
        return b.stats.shelfCount - a.stats.shelfCount;
      }
      return a.idx - b.idx;
    });

  return (
    <div className="beli-house-page">
      <div className="detail-topbar">
        <Link href="/" className="back-btn">
          <CaretLeft size={15} weight="light" aria-hidden="true" />
          <span>Back to Discover</span>
        </Link>
        <nav className="detail-breadcrumb" aria-label="Breadcrumb">
          <Link href="/catalog" className="detail-breadcrumb-link">
            Catalog
          </Link>
          <span className="detail-breadcrumb-sep" aria-hidden="true">
            /
          </span>
          <span aria-current="page">{house.originTier}</span>
        </nav>
      </div>

      <header className="house-header">
        <div className="beli-house-hero-row">
          <div className="beli-house-hero-copy">
            <div className="detail-house-row">
              <span className="origin-pill">{house.originTier}</span>
              <span>{house.country}</span>
              {house.foundedYear ? (
                <span className="mono-num beli-launch-year">Est. {house.foundedYear}</span>
              ) : null}
            </div>

            <h1 className="house-title">{house.name}</h1>

            <p className="prose">{house.summary}</p>
          </div>

          <div className="beli-hero-score" data-house-score-ring="true">
            <ScoreRing
              score={telemetry.houseAvgRating}
              scale="5"
              size="lg"
              ariaLabel={
                telemetry.houseAvgRating !== null
                  ? `${house.name} average collector score ${(telemetry.houseAvgRating * 2).toFixed(1)} out of 10`
                  : `${house.name} not yet rated by collectors`
              }
            />
            <span className="beli-hero-score-caption mono-num">
              {telemetry.totalReviews > 0
                ? `${telemetry.totalReviews} ${telemetry.totalReviews === 1 ? 'review' : 'reviews'}`
                : 'House avg'}
            </span>
          </div>
        </div>

        <div className="spec-ledger">
          <div className="spec-cell">
            <span className="spec-label">Published Lineup</span>
            <span className="spec-val mono-num">
              {count} {count === 1 ? 'Fragrance' : 'Fragrances'}
            </span>
          </div>
          <div className="spec-cell">
            <span className="spec-label">Collector Shelf Logs</span>
            <span className="spec-val mono-num">
              {telemetry.totalShelfSaves}
              {viewerAuth.kind === 'collector' && viewerSavedCount > 0
                ? ` (${viewerSavedCount} yours)`
                : ''}
            </span>
          </div>
          <div className="spec-cell">
            <span className="spec-label">Price Tier Range</span>
            <span className="spec-val mono-num">{priceRange}</span>
          </div>
        </div>
      </header>

      {hasReferences ? (
        <section className="house-references" aria-label="Official House and Where to Sniff">
          <ReferenceLinksBox sources={house.sources} whereToSniff={house.whereToSniff} />
        </section>
      ) : null}

      <section className="house-lineup" aria-label="Published Fragrance Lineup">
        <div className="house-lineup-head">
          <h2 className="section-title">Ranked Release Roster</h2>
          <span className="results-meta mono-num">
            {count} {count === 1 ? 'Fragrance' : 'Fragrances'}
          </span>
        </div>

        <CatalogShelfQuickAddProvider
          viewerAuth={viewerAuth}
          initialEntries={initialShelfEntries}
        >
          {rankedFragrances.length > 0 ? (
            <div className="beli-house-roster">
              {rankedFragrances.map(({ item, stats }, rankIndex) => {
                const isTypographic = !item.imageUrl || item.imageFraming === 'typographic';
                const isCover = item.imageFraming === 'cover';
                const isPng = item.imageFraming === 'png';
                const imgClasses = [
                  'beli-roster-img',
                  isCover ? 'is-cover' : '',
                  isPng ? 'is-png' : '',
                  !isCover && !isPng && item.imageWidePad ? 'is-wide-pad' : '',
                  !isCover && !isPng && item.imageSoftBg ? 'is-soft-bg' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <article
                    key={item.id}
                    className="beli-roster-row"
                    data-specimen-slug={item.slug}
                    data-specimen-kind={isTypographic ? 'typographic' : item.imageFraming}
                  >
                    <span className="beli-roster-rank mono-num" aria-hidden="true">
                      #{rankIndex + 1}
                    </span>

                    <Link
                      href={`/fragrances/${item.slug}`}
                      className="beli-roster-link"
                      prefetch={false}
                    >
                      <div
                        className={`beli-roster-plinth ${isCover ? 'is-cover' : ''} ${isTypographic ? 'is-typographic' : ''}`.trim()}
                      >
                        {isTypographic ? (
                          <div className="beli-roster-typo">
                            <span className="beli-roster-typo-name">{item.name}</span>
                            {item.accords.length > 0 ? (
                              <span className="beli-roster-accord-strip" aria-hidden="true">
                                {item.accords.slice(0, 3).map((accord) => (
                                  <span
                                    key={`${item.slug}-${accord}`}
                                    style={{ backgroundColor: getAccordColor(accord) }}
                                  />
                                ))}
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <img
                            className={imgClasses}
                            src={item.imageUrl ?? undefined}
                            alt={`${item.house.name} ${item.name} bottle`}
                            loading={rankIndex < 4 ? 'eager' : 'lazy'}
                          />
                        )}
                      </div>

                      <div className="beli-roster-copy">
                        <div className="beli-roster-name">{item.name}</div>
                        <div className="beli-roster-specs mono-num">
                          <span>
                            {item.concentration}
                            {item.priceTier ? ` · ${item.priceTier}` : ''}
                          </span>
                          {stats.shelfCount > 0 ? (
                            <span className="beli-roster-shelf-count">
                              · {stats.shelfCount} {stats.shelfCount === 1 ? 'shelf' : 'shelves'}
                            </span>
                          ) : null}
                        </div>

                        {item.inspiredTargetName ? (
                          <span className="beli-roster-dupe-tag is-clone">
                            Inspired by {item.inspiredTargetName}
                          </span>
                        ) : item.dupeCount > 0 ? (
                          <span className="beli-roster-dupe-tag is-original">
                            {item.dupeCount} inspired-by{' '}
                            {item.dupeCount === 1 ? 'alternative' : 'alternatives'}
                          </span>
                        ) : null}
                      </div>
                    </Link>

                    <div className="beli-roster-aside">
                      <ScoreRing
                        score={stats.avgRating}
                        scale="5"
                        size="sm"
                        ariaLabel={
                          stats.avgRating !== null
                            ? `${item.name} score ${(stats.avgRating * 2).toFixed(1)} out of 10`
                            : `${item.name} not yet rated`
                        }
                      />
                      <QuickShelfButton
                        fragrance={{
                          id: item.id,
                          slug: item.slug,
                          name: item.name,
                          houseName: item.house.name,
                        }}
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="catalog-empty">
              <p>No published Fragrances are cataloged for {house.name} yet.</p>
              <Link href="/" className="btn-secondary">
                Browse Discover
              </Link>
            </div>
          )}
        </CatalogShelfQuickAddProvider>
      </section>
    </div>
  );
}
