'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Toast } from '@base-ui/react/toast';
import { ThumbsUp } from '@phosphor-icons/react';
import { resolveViewerAuthRedirect } from '@/components/shelf/LazyShelfEntrySheet';
import { HelpPopover } from '@/components/ui/HelpPopover';
import type { FragranceSimilarityItem } from '@/db/queries/catalog';
import { DOMAIN_HELP_COPY } from '@/domain/catalog';
import type { ViewerShelfAuthState } from '@/domain/shelf';

type SimilarityVotesSectionProps = {
  fragranceSlug: string;
  items: FragranceSimilarityItem[];
  initialCountsById: Record<string, number>;
  initialVotedIds: string[];
  viewerAuth: ViewerShelfAuthState;
};

export function SimilarityVotesSection({
  fragranceSlug,
  items,
  initialCountsById,
  initialVotedIds,
  viewerAuth,
}: SimilarityVotesSectionProps) {
  const router = useRouter();
  const toastManager = Toast.useToastManager();

  const [prevCounts, setPrevCounts] = useState(initialCountsById);
  const [prevVotedIds, setPrevVotedIds] = useState(initialVotedIds);
  const [countsById, setCountsById] = useState(initialCountsById);
  const [votedIds, setVotedIds] = useState<string[]>(initialVotedIds);
  const [pendingId, setPendingId] = useState<string | null>(null);

  if (prevCounts !== initialCountsById) {
    setPrevCounts(initialCountsById);
    setCountsById(initialCountsById);
  }
  if (prevVotedIds !== initialVotedIds) {
    setPrevVotedIds(initialVotedIds);
    setVotedIds(initialVotedIds);
  }

  async function handleToggle(sim: FragranceSimilarityItem) {
    const redirectHref = resolveViewerAuthRedirect(
      viewerAuth,
      `/fragrances/${fragranceSlug}`,
    );
    if (redirectHref) {
      router.push(redirectHref);
      return;
    }

    if (pendingId === sim.id) return;
    setPendingId(sim.id);

    try {
      const response = await fetch(`/api/similarity-votes/${sim.id}/toggle`, {
        method: 'POST',
      });
      const payload = (await response.json().catch(() => null)) as {
        voted?: boolean;
        voteCount?: number;
        error?: string;
      } | null;

      if (!response.ok || typeof payload?.voted !== 'boolean' || typeof payload.voteCount !== 'number') {
        toastManager.add({
          title: 'Could not update vote',
          description: payload?.error ?? 'Try again in a moment.',
        });
        return;
      }

      setCountsById((prev) => ({ ...prev, [sim.id]: payload.voteCount! }));
      setVotedIds((prev) =>
        payload.voted
          ? Array.from(new Set([...prev, sim.id]))
          : prev.filter((id) => id !== sim.id),
      );
      router.refresh();
    } catch {
      toastManager.add({
        title: 'Network error',
        description: 'Could not update your similarity vote.',
      });
    } finally {
      setPendingId(null);
    }
  }

  return (
    <section className="detail-section" aria-label="Similarity Votes">
      <div className="section-head">
        <div className="section-title-group">
          <h2 className="section-title">Similarity Votes</h2>
          <HelpPopover
            topic="inspired-by-vs-similarity"
            label="Explain Inspired-By Link vs. Similarity Vote"
            title={DOMAIN_HELP_COPY.inspiredByVsSimilarity.title}
            body={DOMAIN_HELP_COPY.inspiredByVsSimilarity.body}
          />
        </div>
        <span className="section-sub">Smells in the same lane (non-clone)</span>
      </div>

      <div className="sim-row">
        {items.map((sim) => {
          const voteCount = countsById[sim.id] ?? sim.voteCount;
          const voted = votedIds.includes(sim.id);
          const busy = pendingId === sim.id;

          return (
            <div key={sim.id} className="sim-item" data-similarity-vote-id={sim.id}>
              <div className="sim-item-main">
                <Link
                  href={`/fragrances/${sim.fragrance.slug}`}
                  className="sim-link"
                  prefetch={false}
                >
                  <div className="sim-head">
                    <span className="sim-name">
                      {sim.fragrance.house.name} — {sim.fragrance.name}
                    </span>
                    <span className="sim-votes">
                      {sim.fragrance.concentration}
                      {sim.fragrance.priceTier ? ` · ${sim.fragrance.priceTier}` : ''}
                    </span>
                  </div>
                  {sim.rationale ? <span className="sim-why">{sim.rationale}</span> : null}
                </Link>

                <button
                  type="button"
                  className={`sim-vote-btn ${voted ? 'is-voted' : ''}`.trim()}
                  aria-pressed={voted}
                  aria-label={`${voted ? 'Remove similarity vote for' : 'Vote similar to'} ${sim.fragrance.house.name} ${sim.fragrance.name}`}
                  data-similarity-toggle={sim.id}
                  disabled={busy}
                  onClick={() => handleToggle(sim)}
                >
                  <ThumbsUp
                    size={14}
                    weight={voted ? 'fill' : 'light'}
                    aria-hidden="true"
                  />
                  <span className="mono-num">
                    {voteCount} {voteCount === 1 ? 'vote' : 'votes'}
                  </span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
