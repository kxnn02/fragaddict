import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CaretLeft } from '@phosphor-icons/react/ssr';
import { FragranceHeroVisual } from '@/components/detail/FragranceHeroVisual';
import { InspiredByCard } from '@/components/detail/InspiredByCard';
import { ReferenceLinksBox } from '@/components/detail/ReferenceLinksBox';
import { FragranceShelfAction } from '@/components/shelf/FragranceShelfAction';
import { getFragranceDetailBySlug } from '@/db/queries/catalog';
import { getViewerShelfEntryBadges } from '@/db/queries/shelf';
import {
  PRICE_TIER_BANDS,
  WEAR_CONTEXTS,
  WEAR_CONTEXT_COLORS,
  getAccordBarWidth,
  getAccordColor,
  truncateMetaDescription,
} from '@/domain/catalog';
import type { ViewerShelfAuthState } from '@/domain/shelf';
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
    `${fragrance.house.name} ${fragrance.name} (${fragrance.concentration}, ${fragrance.priceTier}). ${fragrance.description}`,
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

  const viewerAuth: ViewerShelfAuthState = !viewer.session
    ? { kind: 'signed-out' }
    : !viewer.collector
      ? { kind: 'needs-onboarding' }
      : { kind: 'collector', handle: viewer.collector.handle };

  const viewerBadges = viewer.collector
    ? await getViewerShelfEntryBadges(viewer.collector.id, [fragrance.id])
    : [];
  const initialShelfEntry = viewerBadges[0] ?? null;

  const isTypographic = !fragrance.imageUrl || fragrance.imageFraming === 'typographic';
  const priceBand = PRICE_TIER_BANDS[fragrance.priceTier];
  const combinedSources = Array.from(
    new Set([...fragrance.sources, ...fragrance.house.sources]),
  );
  const whereToSniff = fragrance.whereToSniff ?? fragrance.house.whereToSniff;
  const matchedWearContexts = new Set(fragrance.inferredWearContexts);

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
        <span className="detail-route-meta">/fragrances/{fragrance.slug}</span>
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
          <header className="detail-header">
            <div className="detail-house-row">
              <Link href={`/houses/${fragrance.house.slug}`} className="detail-house-link">
                {fragrance.house.name}
              </Link>
              <span className="origin-pill">{fragrance.house.originTier}</span>
              {fragrance.launchYear ? <span className="tabular">{fragrance.launchYear}</span> : null}
            </div>

            <h1 className="detail-title">{fragrance.name}</h1>

            <div className="spec-ledger">
              <div className="spec-cell">
                <span className="spec-label">Concentration</span>
                <span className="spec-val">{fragrance.concentration}</span>
              </div>
              <div className="spec-cell">
                <span className="spec-label">Price Tier ({priceBand})</span>
                <span className="spec-val">{fragrance.priceTier}</span>
              </div>
              <div className="spec-cell">
                <span className="spec-label">Community Rating</span>
                <span className="spec-val">Unrated (0)</span>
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

          <section className="detail-section" aria-label="Tropical Wear Context and performance">
            <div className="section-head">
              <h2 className="section-title">Tropical Wear Context</h2>
              <span className="section-sub">0 community Reviews yet · Profile-inferred fit</span>
            </div>

            <div className="wear-list">
              {WEAR_CONTEXTS.map((context) => {
                const isFit = matchedWearContexts.has(context);
                return (
                  <div className="wear-row" key={context}>
                    <span className="wear-name">{context}</span>
                    <div className="wear-track" aria-hidden="true">
                      <div
                        className={`wear-fill ${isFit ? 'is-inferred' : ''}`}
                        style={{
                          width: isFit ? '60%' : '0%',
                          backgroundColor: isFit ? WEAR_CONTEXT_COLORS[context] : 'transparent',
                        }}
                      />
                    </div>
                    <span className="wear-pct">{isFit ? 'Profile fit' : '—'}</span>
                  </div>
                );
              })}
            </div>

            <p className="wear-footnote">
              Live consensus percentages activate automatically once Collectors log tropical-climate
              Reviews. Indicators above reflect accord and concentration profile fit only.
            </p>

            <div className="perf-strips">
              <div className="perf-box">
                <span className="perf-box-label">Longevity (PH climate)</span>
                <span className="perf-box-val">Awaiting reports</span>
                <div className="perf-segments" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
                <span className="perf-box-scale">Scale: &lt;2h to 8h+</span>
              </div>
              <div className="perf-box">
                <span className="perf-box-label">Projection</span>
                <span className="perf-box-val">Awaiting reports</span>
                <div className="perf-segments four" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
                <span className="perf-box-scale">Scale: Skin Scent to Beast Mode</span>
              </div>
            </div>
          </section>

          {hasOriginals || hasAlternatives ? (
            <section className="detail-section" aria-label="Inspired-By Links">
              <div className="section-head">
                <h2 className="section-title">{inspiredByHeading}</h2>
                <span className="section-sub">Explicit clone relationship · non-ecommerce</span>
              </div>
              <div className="ibl-list">
                {fragrance.inspiredByOriginals.map((item) => (
                  <InspiredByCard key={item.id} item={item} />
                ))}
                {fragrance.inspiredByAlternatives.map((item) => (
                  <InspiredByCard key={item.id} item={item} />
                ))}
              </div>
            </section>
          ) : null}

          {fragrance.similarityVotes.length > 0 ? (
            <section className="detail-section" aria-label="Similarity Votes">
              <div className="section-head">
                <h2 className="section-title">Similarity Votes</h2>
                <span className="section-sub">Smells in the same lane (non-clone)</span>
              </div>
              <div className="sim-row">
                {fragrance.similarityVotes.map((sim) => (
                  <Link
                    key={sim.id}
                    href={`/fragrances/${sim.fragrance.slug}`}
                    className="sim-item"
                    prefetch={false}
                  >
                    <div className="sim-head">
                      <span className="sim-name">
                        {sim.fragrance.house.name} — {sim.fragrance.name}
                      </span>
                      <span className="sim-votes">
                        {sim.voteCount} {sim.voteCount === 1 ? 'vote' : 'votes'} ·{' '}
                        {sim.fragrance.concentration} · {sim.fragrance.priceTier}
                      </span>
                    </div>
                    {sim.rationale ? <span className="sim-why">{sim.rationale}</span> : null}
                  </Link>
                ))}
              </div>
            </section>
          ) : null}

          <section className="detail-section" aria-label="Community Reviews">
            <div className="section-head">
              <h2 className="section-title">Reviews (0)</h2>
              <span className="section-sub">Live Collector Reviews</span>
            </div>
            <div className="empty-telemetry">
              No live Collector Reviews have been submitted for {fragrance.name} yet. Ownership
              Badges (Owned Full Bottle, Owned Decant, Tried) and Philippine wear notes will appear
              here once reviews are logged.
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
