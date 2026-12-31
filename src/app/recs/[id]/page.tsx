import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Books, CaretLeft } from '@phosphor-icons/react/ssr';
import { RecThreadClient } from '@/components/recs/RecThreadClient';
import { BeliPlinth } from '@/components/ui/BeliPlinth';
import {
  getPublicRecRequestById,
  listDefaultReplyComboboxFragrances,
} from '@/db/queries/recs';
import { getViewerShelfEntryBadges } from '@/db/queries/shelf';
import { PRICE_TIER_BANDS, truncateMetaDescription } from '@/domain/catalog';
import { formatRecDate, RecRequestIdSchema } from '@/domain/recs';
import { toViewerShelfAuthState } from '@/domain/shelf';
import { getViewerContext } from '@/lib/session';
import '@/styles/beli-recs-copilot.css';

export const dynamic = 'force-dynamic';

type RecDetailPageProps = {
  params: Promise<{ id: string }>;
};

const loadRecRequest = cache(
  async (id: string, viewerCollectorId: string | null) => {
    const parsed = RecRequestIdSchema.safeParse(id);
    if (!parsed.success) return null;
    return getPublicRecRequestById(parsed.data, viewerCollectorId);
  },
);

export async function generateMetadata({
  params,
}: RecDetailPageProps): Promise<Metadata> {
  const { id } = await params;
  const rec = await loadRecRequest(id, null);

  if (!rec) {
    return {
      title: 'Rec Request Not Found',
      robots: { index: false, follow: false },
    };
  }

  return {
    title: `@${rec.collector.handle} · Rec Request`,
    description: truncateMetaDescription(rec.prompt),
  };
}

export default async function RecDetailPage({ params }: RecDetailPageProps) {
  const { id } = await params;
  const viewer = await getViewerContext();
  const rec = await loadRecRequest(id, viewer.collector?.id ?? null);

  if (!rec) {
    notFound();
  }

  const viewerAuth = toViewerShelfAuthState(viewer);

  // Unscoped badge lookup (omitting privateNote) ensures newly submitted replies
  // immediately reflect existing Owned/Wishlist/Tried entries without flashing Add to Wishlist.
  const [initialShelfEntries, defaultComboboxOptions] = await Promise.all([
    viewer.collector
      ? getViewerShelfEntryBadges(viewer.collector.id)
      : Promise.resolve([]),
    listDefaultReplyComboboxFragrances(12),
  ]);

  return (
    <div className="recs-detail-page">
      <div className="detail-topbar">
        <Link href="/recs" className="back-btn">
          <CaretLeft size={15} weight="light" aria-hidden="true" />
          <span>Back to Rec Requests</span>
        </Link>
        <span className="detail-route-meta">Human-Only Rec Request</span>
      </div>

      <article className="rec-dossier" data-rec-detail-id={rec.id}>
        <div className="rec-dossier-meta">
          <Link href={`/@${rec.collector.handle}`} className="review-author-link">
            @{rec.collector.handle}
          </Link>
          <span className="rec-meta-dot" aria-hidden="true">
            ·
          </span>
          <time className="review-date tabular" dateTime={rec.createdAt}>
            {formatRecDate(rec.createdAt)}
          </time>
          <span className="recs-human-pill">Human-Only</span>
        </div>

        <h1 className="rec-dossier-prompt">{rec.prompt}</h1>

        {(rec.wearContext ||
          rec.priceTier ||
          rec.preferredNotes.length > 0 ||
          rec.avoidedNotes.length > 0) && (
          <div className="rec-dossier-specs">
            {rec.wearContext ? (
              <div className="rec-spec-item">
                <span className="rec-spec-key">Wear Context</span>
                <span className="mini-tag is-perf">{rec.wearContext}</span>
              </div>
            ) : null}

            {rec.priceTier ? (
              <div className="rec-spec-item">
                <span className="rec-spec-key">PHP Budget</span>
                <span className="mini-tag tabular">
                  {rec.priceTier} · {PRICE_TIER_BANDS[rec.priceTier]}
                </span>
              </div>
            ) : null}

            {rec.preferredNotes.length > 0 ? (
              <div className="rec-spec-item">
                <span className="rec-spec-key">Preferred Notes</span>
                <div className="rec-note-chips">
                  {rec.preferredNotes.map((note) => (
                    <span key={note} className="mini-tag">
                      {note}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {rec.avoidedNotes.length > 0 ? (
              <div className="rec-spec-item">
                <span className="rec-spec-key">Avoid</span>
                <div className="rec-note-chips">
                  {rec.avoidedNotes.map((note) => (
                    <span key={note} className="mini-tag">
                      {note}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}

        <section
          className="rec-snapshot-panel"
          aria-label="Requester public Owned Shelf snapshot"
          data-shelf-snapshot="true"
        >
          <div className="rec-snapshot-head">
            <div className="rec-snapshot-title-group">
              <Books size={15} weight="light" aria-hidden="true" />
              <span className="rec-spec-key">
                Public Owned Shelf Snapshot ({rec.shelfSnapshot.length})
              </span>
            </div>
            <Link
              href={`/@${rec.collector.handle}`}
              className="recs-clear-link"
            >
              View @{rec.collector.handle}&apos;s full Shelf →
            </Link>
          </div>

          {rec.shelfSnapshot.length === 0 ? (
            <p className="rec-snapshot-empty">
              No public Owned Fragrances were on @{rec.collector.handle}&apos;s Shelf when
              this request was posted.
            </p>
          ) : (
            <ul className="rec-snapshot-list">
              {rec.shelfSnapshot.map((item) => (
                <li
                  key={item.fragranceId}
                  className="rec-snapshot-item"
                  data-snapshot-slug={item.fragranceSlug}
                >
                  <Link
                    href={`/fragrances/${item.fragranceSlug}`}
                    className="rec-snapshot-link"
                  >
                    <BeliPlinth
                      name={item.fragranceName}
                      houseName={item.houseName}
                      imageUrl={item.imageUrl}
                      imageFraming={item.imageFraming}
                      size="thumb"
                    />
                    <div className="rec-snapshot-copy">
                      <span className="rec-snapshot-house">{item.houseName}</span>
                      <span className="rec-snapshot-name">{item.fragranceName}</span>
                      <span className="rec-snapshot-meta tabular">
                        {item.bottleFormat} · {item.concentration}
                        {item.priceTier ? ` · ${item.priceTier}` : ''}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </article>

      <RecThreadClient
        recRequestId={rec.id}
        viewerAuth={viewerAuth}
        isViewerRequester={rec.isViewerRequester}
        initialReplies={rec.replies}
        initialShelfEntries={initialShelfEntries}
        defaultComboboxOptions={defaultComboboxOptions}
      />
    </div>
  );
}
