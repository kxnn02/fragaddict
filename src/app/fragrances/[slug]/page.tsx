import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CaretLeft } from '@phosphor-icons/react/ssr';
import { FragranceHeroVisual } from '@/components/detail/FragranceHeroVisual';
import { InspiredBySection } from '@/components/detail/InspiredBySection';
import { ReferenceLinksBox } from '@/components/detail/ReferenceLinksBox';
import { SimilarityVotesSection } from '@/components/detail/SimilarityVotesSection';
import {
  CommunityRatingValue,
  CommunityReviewsSection,
  FragranceReviewsProvider,
  TropicalWearContextSection,
  WriteReviewButton,
} from '@/components/reviews/FragranceReviewsProvider';
import { FragranceShelfAction } from '@/components/shelf/FragranceShelfAction';
import { HelpPopover } from '@/components/ui/HelpPopover';
import { getFragranceDetailBySlug } from '@/db/queries/catalog';
import { getFragranceReviewsAndSignals } from '@/db/queries/reviews';
import { getViewerShelfEntryBadges } from '@/db/queries/shelf';
import {
  DOMAIN_HELP_COPY,
  PRICE_TIER_BANDS,
  getAccordBarWidth,
  getAccordColor,
  truncateMetaDescription,
} from '@/domain/catalog';
import type { InspiredByAggregate } from '@/domain/reviews';
import { toViewerShelfAuthState } from '@/domain/shelf';
import { getViewerContext } from '@/lib/session';

export const dynamic = 'force-dynamic';

const loadFragrance = cache(getFragranceDetailBySlug);

type FragrancePageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: FragrancePageProps): Promise<Metadata> {
  const { slug } = await params;
  const fragrance = await loadFragrance(slug);

  if (!fragrance) {
    return {
      title: 'Fragrance Not Found',
      robots: { index: false, follow: false },
    };
  }

  const title = `${fragrance.name} by ${fragrance.house.name}`;
  const description = truncateMetaDescription(
    `${fragrance.house.name} ${fragrance.name} (${fragrance.concentration}${fragrance.priceTier ? `, ${fragrance.priceTier}` : ''}). ${fragrance.description}`,
  );

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'article',
    },
  };
}

export default async function FragranceDetailPage({ params }: FragrancePageProps) {
  const { slug } = await params;
  const [fragrance, viewer] = await Promise.all([
    loadFragrance(slug),
    getViewerContext(),
  ]);

  if (!fragrance) {
    notFound();
  }

  const viewerAuth = toViewerShelfAuthState(viewer);
  const allInspiredLinks = [
    ...fragrance.inspiredByOriginals,
    ...fragrance.inspiredByAlternatives,
  ];

  const inspiredBaselineById: Record<string, InspiredByAggregate> = {};
  for (const link of allInspiredLinks) {
    inspiredBaselineById[link.id] = {
      closenessScore: link.closenessScore,
      performanceVsOriginal: link.performanceVsOriginal,
      ratingCount: link.ratingCount,
    };
  }

  const similarityBaselineById: Record<string, number> = {};
  for (const sim of fragrance.similarityVotes) {
    similarityBaselineById[sim.id] = sim.voteCount;
  }

  const [viewerBadges, signals] = await Promise.all([
    viewer.collector
      ? getViewerShelfEntryBadges(viewer.collector.id, [fragrance.id])
      : Promise.resolve([]),
    getFragranceReviewsAndSignals(
      fragrance.id,
      viewer.collector?.id ?? null,
      inspiredBaselineById,
      similarityBaselineById,
    ),
  ]);

  const initialShelfEntry = viewerBadges[0] ?? null;

  const isTypographic = !fragrance.imageUrl || fragrance.imageFraming === 'typographic';
  const priceBand = fragrance.priceTier ? PRICE_TIER_BANDS[fragrance.priceTier] : null;
  const combinedSources = Array.from(
    new Set([...fragrance.sources, ...fragrance.house.sources]),
  );
  const whereToSniff = fragrance.whereToSniff ?? fragrance.house.whereToSniff;

  const hasOriginals = fragrance.inspiredByOriginals.length > 0;
  const hasAlternatives = fragrance.inspiredByAlternatives.length > 0;
  const inspiredByHeading =
    hasOriginals && hasAlternatives
      ? 'Inspired-By Links & Alternatives'
      : hasOriginals
        ? 'Inspired-By Link'
        : 'Dupes & Inspired-By Alternatives';

  return (
    <>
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
          <Link href={`/houses/${fragrance.house.slug}`} className="detail-breadcrumb-link">
            {fragrance.house.name}
          </Link>
        </nav>
      </div>

      <div className="detail-layout">
        <div className={`detail-visual-col ${isTypographic ? 'is-typographic' : ''}`}>
          <FragranceHeroVisual
            name={fragrance.name}
            houseName={fragrance.house.name}
            originTier={fragrance.house.originTier}
            accords={fragrance.accords}
            notes={fragrance.notes}
            imageUrl={fragrance.imageUrl}
            imageFraming={fragrance.imageFraming}
            imageWidePad={fragrance.imageWidePad}
            imageSoftBg={fragrance.imageSoftBg}
          />
        </div>

        <div className="detail-info-col">
          <FragranceReviewsProvider
            fragrance={{
              id: fragrance.id,
              slug: fragrance.slug,
              name: fragrance.name,
              houseName: fragrance.house.name,
            }}
            inferredWearContexts={fragrance.inferredWearContexts}
            initialReviews={signals.reviews}
            viewerAuth={viewerAuth}
          >
            <header className="detail-header">
              <div className="detail-house-row">
                <Link href={`/houses/${fragrance.house.slug}`} className="detail-house-link">
                  {fragrance.house.name}
                </Link>
                <span className="origin-pill">{fragrance.house.originTier}</span>
                {fragrance.launchYear ? (
                  <span className="tabular">{fragrance.launchYear}</span>
                ) : null}
              </div>

              <h1 className="detail-title">{fragrance.name}</h1>

              <div className="spec-ledger">
                <div className="spec-cell">
                  <span className="spec-label spec-label-inline">
                    <span>Concentration</span>
                    <HelpPopover
                      topic="concentration"
                      label="Explain Concentration"
                      title={DOMAIN_HELP_COPY.concentration.title}
                      body={DOMAIN_HELP_COPY.concentration.body}
                    />
                  </span>
                  <span className="spec-val">{fragrance.concentration}</span>
                </div>
                <div className="spec-cell">
                  <span className="spec-label">
                    Price Tier{priceBand ? ` (${priceBand})` : ''}
                  </span>
                  <span className="spec-val">{fragrance.priceTier ?? '—'}</span>
                </div>
                <div className="spec-cell">
                  <span className="spec-label">Community Rating</span>
                  <CommunityRatingValue />
                </div>
              </div>

              <div className="detail-actions">
                <FragranceShelfAction
                  fragrance={{
                    id: fragrance.id,
                    slug: fragrance.slug,
                    name: fragrance.name,
                    houseName: fragrance.house.name,
                  }}
                  viewerAuth={viewerAuth}
                  initialEntry={initialShelfEntry}
                />
                <WriteReviewButton variant="secondary" />
                <Link href={`/houses/${fragrance.house.slug}`} className="btn-secondary">
                  View House Lineup
                </Link>
              </div>

              {fragrance.needsSpotCheck && fragrance.spotCheckNote ? (
                <div className="spotcheck-note">
                  <strong>Primary-source spot check flagged:</strong> {fragrance.spotCheckNote}
                </div>
              ) : null}
            </header>

            <section className="detail-section" aria-label="Olfactory Profile">
              <div className="section-head">
                <h2 className="section-title">Olfactory Profile</h2>
                <span className="section-sub">Catalog reference notes</span>
              </div>

              <div className="accords-list">
                {fragrance.accords.map((accord, idx) => (
                  <div className="accord-row" key={`${fragrance.slug}-${accord}`}>
                    <span className="accord-label">{accord}</span>
                    <div className="accord-track" aria-hidden="true">
                      <div
                        className="accord-fill"
                        style={{
                          width: `${getAccordBarWidth(idx)}%`,
                          backgroundColor: getAccordColor(accord),
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="notes-grid">
                <div className="note-tier">
                  <span className="note-tier-label">Top</span>
                  <span className="note-tier-list">
                    {fragrance.notes.top.length > 0
                      ? fragrance.notes.top.join(', ')
                      : 'Linear / unlisted'}
                  </span>
                </div>
                <div className="note-tier">
                  <span className="note-tier-label">Heart</span>
                  <span className="note-tier-list">
                    {fragrance.notes.heart.length > 0
                      ? fragrance.notes.heart.join(', ')
                      : 'Linear / unlisted'}
                  </span>
                </div>
                <div className="note-tier">
                  <span className="note-tier-label">Base</span>
                  <span className="note-tier-list">
                    {fragrance.notes.base.length > 0
                      ? fragrance.notes.base.join(', ')
                      : 'Linear / unlisted'}
                  </span>
                </div>
              </div>

              <p className="prose">{fragrance.description}</p>

              <ReferenceLinksBox sources={combinedSources} whereToSniff={whereToSniff} />
            </section>

            <TropicalWearContextSection />

            {hasOriginals || hasAlternatives ? (
              <InspiredBySection
                heading={inspiredByHeading}
                fragranceSlug={fragrance.slug}
                items={allInspiredLinks}
                initialAggregatesById={signals.inspiredByAggregatesById}
                initialViewerRatingsById={signals.viewerInspiredByRatingsById}
                viewerAuth={viewerAuth}
              />
            ) : null}

            {fragrance.similarityVotes.length > 0 ? (
              <SimilarityVotesSection
                fragranceSlug={fragrance.slug}
                items={fragrance.similarityVotes}
                initialCountsById={signals.similarityVoteCountsById}
                initialVotedIds={signals.viewerSimilarityVoteIds}
                viewerAuth={viewerAuth}
              />
            ) : null}

            <CommunityReviewsSection />
          </FragranceReviewsProvider>
        </div>
      </div>
    </>
  );
}
