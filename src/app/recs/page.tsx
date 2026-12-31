import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Books,
  ChatCircleText,
  CheckCircle,
  Sparkle,
} from '@phosphor-icons/react/ssr';
import { RecsFeedClient } from '@/components/recs/RecsFeedClient';
import {
  countCollectorOwnedPublishedFragrances,
  listPublicRecRequests,
} from '@/db/queries/recs';
import { PRICE_TIER_BANDS } from '@/domain/catalog';
import {
  formatRecDate,
  hasActiveRecFilters,
  parseRecListSearchParams,
} from '@/domain/recs';
import { toViewerShelfAuthState } from '@/domain/shelf';
import { getViewerContext } from '@/lib/session';
import '@/styles/beli-recs-copilot.css';

export const dynamic = 'force-dynamic';

type RecsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({
  searchParams,
}: RecsPageProps): Promise<Metadata> {
  const filters = parseRecListSearchParams(await searchParams);
  const parts = ['Rec Requests'];
  if (filters.wearContext) parts.push(filters.wearContext);
  if (filters.priceTier) parts.push(filters.priceTier);

  return {
    title: parts.join(' · '),
    description:
      'Human-only FragCom PH fragrance recommendation requests with attached public Owned Shelves and catalog-linked replies.',
  };
}

export default async function RecsPage({ searchParams }: RecsPageProps) {
  const rawParams = await searchParams;
  const filters = parseRecListSearchParams(rawParams);
  const composeParam = Array.isArray(rawParams.compose)
    ? rawParams.compose[0]
    : rawParams.compose;
  const promptParam = Array.isArray(rawParams.prompt)
    ? rawParams.prompt[0]
    : rawParams.prompt;

  const [{ items, totalOpen }, viewer] = await Promise.all([
    listPublicRecRequests(filters),
    getViewerContext(),
  ]);

  const viewerAuth = toViewerShelfAuthState(viewer);
  const ownedShelfCount = viewer.collector
    ? await countCollectorOwnedPublishedFragrances(viewer.collector.id)
    : 0;
  const hasFilters = hasActiveRecFilters(filters);

  return (
    <div className="recs-page">
      <header className="recs-header">
        <div className="recs-header-copy">
          <h1 className="recs-title">Rec Requests</h1>
          <p className="recs-subtitle">
            Ask FragCom PH what to wear or explore next—with your public Owned Shelf
            attached and catalog-linked replies from human Collectors only.
          </p>
        </div>

        <div className="recs-human-boundary" data-human-only-notice="true">
          <span className="recs-human-pill">100% Human Replies</span>
          <span className="recs-human-copy">
            <span className="recs-human-copy-full">
              Zero AI auto-replies in Rec Requests. Want catalog-grounded AI tools instead?{' '}
            </span>
            <Link href="/copilot" className="recs-copilot-link">
              <Sparkle size={13} weight="light" aria-hidden="true" />
              <span>Open Copilot</span>
            </Link>
          </span>
        </div>
      </header>

      <RecsFeedClient
        viewerAuth={viewerAuth}
        ownedShelfCount={ownedShelfCount}
        filters={filters}
        resultCount={items.length}
        totalOpen={totalOpen}
        initialComposeOpen={composeParam === '1'}
        initialPrompt={typeof promptParam === 'string' ? promptParam.slice(0, 500) : ''}
      />

      <section className="recs-feed" aria-label="Rec Request threads">
        {items.length === 0 ? (
          <div className="rec-empty-box" data-recs-empty="true">
            <p className="rec-empty-title">
              {hasFilters
                ? 'No Rec Requests match the active Wear Context and Price Tier filters.'
                : 'No open Rec Requests yet.'}
            </p>
            <p className="rec-empty-copy">
              {hasFilters
                ? 'Clear one of the filters or post a new Rec Request for FragCom PH.'
                : 'Be the first Collector to ask for Philippine-climate recommendations.'}
            </p>
            {hasFilters ? (
              <Link href="/recs" className="btn-secondary">
                Clear all filters
              </Link>
            ) : null}
          </div>
        ) : (
          items.map((item) => (
            <article
              key={item.id}
              className="rec-card"
              data-rec-card-id={item.id}
              data-rec-wear={item.wearContext ?? ''}
              data-rec-price={item.priceTier ?? ''}
            >
              <div className="rec-card-meta-row">
                <div className="rec-card-author">
                  <Link
                    href={`/@${item.collector.handle}`}
                    className="review-author-link"
                  >
                    @{item.collector.handle}
                  </Link>
                  <span className="rec-meta-dot" aria-hidden="true">
                    ·
                  </span>
                  <time className="review-date tabular" dateTime={item.createdAt}>
                    {formatRecDate(item.createdAt)}
                  </time>
                </div>

                <div className="rec-card-stats tabular">
                  <span className="rec-stat-item">
                    <ChatCircleText size={14} weight="light" aria-hidden="true" />
                    <span>
                      {item.replyCount} {item.replyCount === 1 ? 'reply' : 'replies'}
                    </span>
                  </span>
                  {item.pickedCount > 0 ? (
                    <span className="ownership-badge rec-picked-badge">
                      <CheckCircle size={12} weight="fill" aria-hidden="true" />
                      <span>OP&apos;s Pick</span>
                    </span>
                  ) : null}
                </div>
              </div>

              <h2 className="rec-card-prompt">
                <Link href={`/recs/${item.id}`} className="rec-card-prompt-link">
                  {item.prompt}
                </Link>
              </h2>

              <div className="rec-card-tags">
                {item.wearContext ? (
                  <span className="mini-tag is-perf">{item.wearContext}</span>
                ) : null}
                {item.priceTier ? (
                  <span className="mini-tag tabular">
                    Budget {item.priceTier} ({PRICE_TIER_BANDS[item.priceTier]})
                  </span>
                ) : null}
                {item.preferredNotes.length > 0 ? (
                  <span className="mini-tag">
                    Likes: {item.preferredNotes.slice(0, 3).join(', ')}
                  </span>
                ) : null}
                {item.avoidedNotes.length > 0 ? (
                  <span className="mini-tag">
                    Avoids: {item.avoidedNotes.slice(0, 3).join(', ')}
                  </span>
                ) : null}
              </div>

              <div className="rec-card-foot">
                <div className="rec-snapshot-chip">
                  <Books size={14} weight="light" aria-hidden="true" />
                  <span className="tabular">
                    {item.shelfSnapshotCount > 0
                      ? `Owned Shelf attached (${item.shelfSnapshotCount})`
                      : 'No Owned Fragrances attached'}
                  </span>
                  {item.shelfSnapshotPreview.length > 0 ? (
                    <span className="rec-snapshot-preview-names">
                      —{' '}
                      {item.shelfSnapshotPreview
                        .map((snap) => snap.fragranceName)
                        .join(', ')}
                      {item.shelfSnapshotCount > item.shelfSnapshotPreview.length
                        ? ` +${item.shelfSnapshotCount - item.shelfSnapshotPreview.length}`
                        : ''}
                    </span>
                  ) : null}
                </div>

                <Link href={`/recs/${item.id}`} className="rec-open-link">
                  View Rec Request →
                </Link>
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
