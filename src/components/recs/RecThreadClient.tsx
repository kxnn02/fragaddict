'use client';

import { useId, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Toast } from '@base-ui/react/toast';
import {
  BookmarkSimple,
  Check,
  CheckCircle,
  Flag,
  ThumbsUp,
} from '@phosphor-icons/react';
import { BRAND } from '@/config/brand';
import type { CatalogAutocompleteItem } from '@/db/queries/catalog';
import { FragranceComboboxPicker } from '@/components/recs/FragranceComboboxPicker';
import { LazyReportRecReplySheet } from '@/components/recs/LazyReportRecReplySheet';
import { resolveViewerAuthRedirect } from '@/components/shelf/LazyShelfEntrySheet';
import {
  formatRecDate,
  REC_REPLY_EXPLANATION_MAX_LENGTH,
  REC_REPLY_EXPLANATION_MIN_LENGTH,
  REC_REPLY_MIN_FRAGRANCES,
  sortRecReplies,
  type PublicRecReplyItem,
  type RecReplyTaggedFragrance,
} from '@/domain/recs';
import {
  toViewerShelfEntryBadge,
  type OwnerShelfEntryDetail,
  type ViewerShelfAuthState,
  type ViewerShelfEntryBadge,
} from '@/domain/shelf';

type RecThreadClientProps = {
  recRequestId: string;
  viewerAuth: ViewerShelfAuthState;
  isViewerRequester: boolean;
  initialReplies: PublicRecReplyItem[];
  initialShelfEntries: ViewerShelfEntryBadge[];
  defaultComboboxOptions: CatalogAutocompleteItem[];
};

export function RecThreadClient({
  recRequestId,
  viewerAuth,
  isViewerRequester,
  initialReplies,
  initialShelfEntries,
  defaultComboboxOptions,
}: RecThreadClientProps) {
  const router = useRouter();
  const toastManager = Toast.useToastManager();
  const rawId = useId();
  const explanationId = `rec-reply-explanation-${rawId.replace(/:/g, '')}`;

  const [prevInitialReplies, setPrevInitialReplies] = useState(initialReplies);
  const [replies, setReplies] = useState<PublicRecReplyItem[]>(() =>
    sortRecReplies(initialReplies),
  );

  const [prevInitialShelfEntries, setPrevInitialShelfEntries] =
    useState(initialShelfEntries);
  const [shelfByFragranceId, setShelfByFragranceId] = useState<
    Map<string, ViewerShelfEntryBadge>
  >(() => new Map(initialShelfEntries.map((item) => [item.fragranceId, item])));

  if (prevInitialReplies !== initialReplies) {
    setPrevInitialReplies(initialReplies);
    setReplies(sortRecReplies(initialReplies));
  }

  if (prevInitialShelfEntries !== initialShelfEntries) {
    setPrevInitialShelfEntries(initialShelfEntries);
    setShelfByFragranceId(
      new Map(initialShelfEntries.map((item) => [item.fragranceId, item])),
    );
  }

  // Composer state
  const [taggedFragrances, setTaggedFragrances] = useState<CatalogAutocompleteItem[]>([]);
  const [explanation, setExplanation] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);

  // Per-item busy flags
  const [pendingWishlistIds, setPendingWishlistIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [pendingUpvoteIds, setPendingUpvoteIds] = useState<Set<string>>(() => new Set());
  const [pendingPickIds, setPendingPickIds] = useState<Set<string>>(() => new Set());

  // Report sheet state (kept mounted once opened per ADR-0006)
  const [reportSheetMounted, setReportSheetMounted] = useState(false);
  const [reportSheetOpen, setReportSheetOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<PublicRecReplyItem | null>(null);

  function ensureSignedInCollector(): boolean {
    const redirectHref = resolveViewerAuthRedirect(viewerAuth, `/recs/${recRequestId}`);
    if (redirectHref) {
      router.push(redirectHref);
      return false;
    }
    return true;
  }

  async function handleSubmitReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingReply) return;
    if (!ensureSignedInCollector()) return;

    const trimmed = explanation.trim();
    if (taggedFragrances.length < REC_REPLY_MIN_FRAGRANCES) {
      setComposerError('Tag at least 1 published Fragrance before posting your reply.');
      return;
    }
    if (trimmed.length < REC_REPLY_EXPLANATION_MIN_LENGTH) {
      setComposerError(
        `Add a brief human explanation (at least ${REC_REPLY_EXPLANATION_MIN_LENGTH} characters).`,
      );
      return;
    }

    setComposerError(null);
    setSubmittingReply(true);

    try {
      const response = await fetch(`/api/recs/${recRequestId}/replies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fragranceIds: taggedFragrances.map((item) => item.id),
          explanation: trimmed,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        reply?: PublicRecReplyItem;
        error?: string;
      } | null;

      if (!response.ok || !payload?.reply) {
        setComposerError(payload?.error ?? 'Unable to post your reply right now.');
        setSubmittingReply(false);
        return;
      }

      const createdReply = payload.reply;
      setReplies((prev) => sortRecReplies([...prev, createdReply]));
      setTaggedFragrances([]);
      setExplanation('');
      toastManager.add({
        title: 'Reply posted',
        description: `Tagged ${createdReply.fragrances.length} catalog ${createdReply.fragrances.length === 1 ? 'Fragrance' : 'Fragrances'}.`,
      });
      router.refresh();
    } catch {
      setComposerError('Network error while posting your reply.');
    } finally {
      setSubmittingReply(false);
    }
  }

  async function handleOneClickWishlist(fragrance: RecReplyTaggedFragrance) {
    if (!ensureSignedInCollector()) return;

    const existing = shelfByFragranceId.get(fragrance.id);
    if (existing) return;
    if (pendingWishlistIds.has(fragrance.id)) return;

    setPendingWishlistIds((prev) => {
      const next = new Set(prev);
      next.add(fragrance.id);
      return next;
    });

    try {
      const response = await fetch('/api/shelf/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fragranceId: fragrance.id,
          status: 'Wishlist',
          bottleFormat: 'Full Bottle',
          createOnly: true,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        entry?: OwnerShelfEntryDetail;
        created?: boolean;
        error?: string;
      } | null;

      if (!response.ok || !payload?.entry) {
        toastManager.add({
          title: 'Could not save to Wishlist',
          description: payload?.error ?? 'Please try again.',
        });
        return;
      }

      const badge = toViewerShelfEntryBadge(payload.entry);
      setShelfByFragranceId((prev) => {
        const next = new Map(prev);
        next.set(badge.fragranceId, badge);
        return next;
      });
      toastManager.add(
        payload.created === false
          ? {
              title: `Already on your Shelf (${badge.status})`,
              description: `${fragrance.houseName} ${fragrance.name} was kept as ${badge.status}.`,
            }
          : {
              title: 'Saved to Wishlist',
              description: `${fragrance.houseName} ${fragrance.name} added to your Wishlist.`,
            },
      );
      router.refresh();
    } catch {
      toastManager.add({
        title: 'Network error',
        description: 'Could not reach your Shelf right now.',
      });
    } finally {
      setPendingWishlistIds((prev) => {
        const next = new Set(prev);
        next.delete(fragrance.id);
        return next;
      });
    }
  }

  async function handleToggleUpvote(reply: PublicRecReplyItem) {
    if (!ensureSignedInCollector()) return;
    if (pendingUpvoteIds.has(reply.id)) return;

    setPendingUpvoteIds((prev) => {
      const next = new Set(prev);
      next.add(reply.id);
      return next;
    });

    try {
      const response = await fetch(`/api/recs/replies/${reply.id}/upvote`, {
        method: 'POST',
      });
      const payload = (await response.json().catch(() => null)) as {
        upvoted?: boolean;
        upvoteCount?: number;
        error?: string;
      } | null;

      if (!response.ok || typeof payload?.upvoteCount !== 'number') {
        toastManager.add({
          title: 'Could not update upvote',
          description: payload?.error ?? 'Please try again.',
        });
        return;
      }

      setReplies((prev) =>
        sortRecReplies(
          prev.map((item) =>
            item.id === reply.id
              ? {
                  ...item,
                  viewerHasUpvoted: Boolean(payload.upvoted),
                  upvoteCount: payload.upvoteCount as number,
                }
              : item,
          ),
        ),
      );
    } catch {
      toastManager.add({
        title: 'Network error',
        description: 'Could not update upvote right now.',
      });
    } finally {
      setPendingUpvoteIds((prev) => {
        const next = new Set(prev);
        next.delete(reply.id);
        return next;
      });
    }
  }

  async function handleTogglePick(reply: PublicRecReplyItem) {
    if (!ensureSignedInCollector()) return;
    if (!isViewerRequester) return;
    if (pendingPickIds.has(reply.id)) return;

    setPendingPickIds((prev) => {
      const next = new Set(prev);
      next.add(reply.id);
      return next;
    });

    try {
      const response = await fetch(`/api/recs/replies/${reply.id}/pick`, {
        method: 'POST',
      });
      const payload = (await response.json().catch(() => null)) as {
        isPicked?: boolean;
        pickedAt?: string | null;
        error?: string;
      } | null;

      if (!response.ok || typeof payload?.isPicked !== 'boolean') {
        toastManager.add({
          title: 'Could not update Picked status',
          description: payload?.error ?? 'Please try again.',
        });
        return;
      }

      const nextPicked = payload.isPicked;
      const nextPickedAt = payload.pickedAt ?? null;

      setReplies((prev) =>
        sortRecReplies(
          prev.map((item) =>
            item.id === reply.id
              ? { ...item, isPicked: nextPicked, pickedAt: nextPickedAt }
              : item,
          ),
        ),
      );

      toastManager.add({
        title: nextPicked ? 'Marked Picked / Helpful' : 'Removed Picked mark',
        description: nextPicked
          ? `Highlighted @${reply.collector.handle}'s recommendation.`
          : `Unmarked @${reply.collector.handle}'s reply.`,
      });
      router.refresh();
    } catch {
      toastManager.add({
        title: 'Network error',
        description: 'Could not update Picked status right now.',
      });
    } finally {
      setPendingPickIds((prev) => {
        const next = new Set(prev);
        next.delete(reply.id);
        return next;
      });
    }
  }

  function handleOpenReport(reply: PublicRecReplyItem) {
    if (!ensureSignedInCollector()) return;
    setReportTarget(reply);
    setReportSheetMounted(true);
    setReportSheetOpen(true);
  }

  function handleReplyReported(replyId: string) {
    setReplies((prev) =>
      prev.map((item) =>
        item.id === replyId ? { ...item, viewerHasReported: true } : item,
      ),
    );
  }

  const signInReplyHref = resolveViewerAuthRedirect(viewerAuth, `/recs/${recRequestId}`);
  const canSubmitReply =
    taggedFragrances.length >= REC_REPLY_MIN_FRAGRANCES &&
    explanation.trim().length >= REC_REPLY_EXPLANATION_MIN_LENGTH &&
    !submittingReply;

  return (
    <div className="rec-thread-flow">
      <section className="rec-replies-section" aria-label="Human Collector Replies">
        <div className="rec-section-head">
          <h2 className="rec-section-title tabular">
            Human Replies ({replies.length})
          </h2>
          <a href="#reply-composer" className="btn-secondary rec-jump-reply-btn">
            Add a catalog-linked reply
          </a>
        </div>

        {replies.length === 0 ? (
          <div className="rec-empty-box" data-replies-empty="true">
            <p className="rec-empty-title">No human replies yet.</p>
            <p className="rec-empty-copy">
              {BRAND.name} never inserts automated AI responses into Rec Requests. Be the
              first Collector to recommend 1–3 published Fragrances below.
            </p>
          </div>
        ) : (
          <div className="rec-reply-list" data-rec-replies-list="true">
            {replies.map((reply) => {
              const upvoting = pendingUpvoteIds.has(reply.id);
              const picking = pendingPickIds.has(reply.id);

              return (
                <article
                  key={reply.id}
                  className={`rec-reply-card ${reply.isPicked ? 'is-picked' : ''}`.trim()}
                  data-rec-reply-id={reply.id}
                  data-rec-reply-handle={reply.collector.handle}
                  data-rec-reply-picked={reply.isPicked ? 'true' : 'false'}
                >
                  <div className="rec-reply-head">
                    <div className="rec-reply-author-group">
                      <Link
                        href={`/@${reply.collector.handle}`}
                        className="review-author-link"
                      >
                        @{reply.collector.handle}
                      </Link>
                      {reply.isPicked ? (
                        <span
                          className="ownership-badge rec-picked-badge"
                          data-picked-badge="true"
                        >
                          <CheckCircle size={13} weight="fill" aria-hidden="true" />
                          <span>Picked / Helpful</span>
                        </span>
                      ) : null}
                    </div>
                    <time className="review-date tabular" dateTime={reply.createdAt}>
                      {formatRecDate(reply.createdAt)}
                    </time>
                  </div>

                  <p className="rec-reply-explanation">{reply.explanation}</p>

                  <div
                    className="rec-tagged-grid"
                    aria-label={`Tagged Fragrances from @${reply.collector.handle}`}
                  >
                    {reply.fragrances.map((frag) => {
                      const existingEntry = shelfByFragranceId.get(frag.id);
                      const isSavingWishlist = pendingWishlistIds.has(frag.id);
                      const isTypographic =
                        !frag.imageUrl || frag.imageFraming === 'typographic';
                      const imgClass = [
                        frag.imageFraming === 'cover' ? 'is-cover' : '',
                        frag.imageFraming === 'png' ? 'is-png' : '',
                      ]
                        .filter(Boolean)
                        .join(' ');

                      return (
                        <div
                          key={frag.id}
                          className="rec-tagged-card"
                          data-tagged-fragrance={frag.slug}
                        >
                          <Link
                            href={`/fragrances/${frag.slug}`}
                            className="rec-tagged-link"
                          >
                            <div
                              className={`rec-tagged-thumb ${frag.imageFraming === 'cover' ? 'is-cover' : ''} ${isTypographic ? 'is-typographic' : ''}`.trim()}
                            >
                              {isTypographic ? (
                                <span
                                  className="rec-tagged-typo"
                                  aria-hidden="true"
                                >
                                  {frag.name.slice(0, 2)}
                                </span>
                              ) : (
                                <img
                                  src={frag.imageUrl ?? undefined}
                                  alt={`${frag.houseName} ${frag.name}`}
                                  className={imgClass || undefined}
                                />
                              )}
                            </div>

                            <div className="rec-tagged-copy">
                              <span className="rec-tagged-house">{frag.houseName}</span>
                              <span className="rec-tagged-name">{frag.name}</span>
                              <span className="rec-tagged-specs tabular">
                                {frag.concentration}
                                {frag.priceTier ? ` · ${frag.priceTier}` : ''}
                              </span>
                            </div>
                          </Link>

                          <div className="rec-tagged-action">
                            {existingEntry?.status === 'Wishlist' ? (
                              <span
                                className="rec-wishlist-saved"
                                data-wishlist-state="wishlist"
                                data-wishlist-slug={frag.slug}
                              >
                                <Check size={14} weight="light" aria-hidden="true" />
                                <span>On Wishlist</span>
                              </span>
                            ) : existingEntry ? (
                              <Link
                                href={`/fragrances/${frag.slug}`}
                                className="rec-wishlist-saved is-owned"
                                data-wishlist-state={existingEntry.status.toLowerCase()}
                                data-wishlist-slug={frag.slug}
                              >
                                <Check size={14} weight="light" aria-hidden="true" />
                                <span>On Shelf · {existingEntry.status}</span>
                              </Link>
                            ) : (
                              <button
                                type="button"
                                className="rec-wishlist-btn"
                                data-wishlist-btn={frag.slug}
                                disabled={isSavingWishlist}
                                onClick={() => handleOneClickWishlist(frag)}
                              >
                                <BookmarkSimple
                                  size={14}
                                  weight="light"
                                  aria-hidden="true"
                                />
                                <span>
                                  {isSavingWishlist ? 'Saving…' : 'Add to Wishlist'}
                                </span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="rec-reply-foot">
                    <div className="rec-reply-actions">
                      <button
                        type="button"
                        className={`rec-action-btn ${reply.viewerHasUpvoted ? 'is-active' : ''}`.trim()}
                        data-upvote-reply-id={reply.id}
                        aria-pressed={reply.viewerHasUpvoted}
                        disabled={upvoting}
                        onClick={() => handleToggleUpvote(reply)}
                      >
                        <ThumbsUp
                          size={14}
                          weight={reply.viewerHasUpvoted ? 'fill' : 'light'}
                          aria-hidden="true"
                        />
                        <span className="tabular">
                          Helpful{reply.upvoteCount > 0 ? ` · ${reply.upvoteCount}` : ''}
                        </span>
                      </button>

                      {isViewerRequester ? (
                        <button
                          type="button"
                          className={`rec-action-btn ${reply.isPicked ? 'is-picked-btn' : ''}`.trim()}
                          data-pick-reply-id={reply.id}
                          aria-pressed={reply.isPicked}
                          disabled={picking}
                          onClick={() => handleTogglePick(reply)}
                        >
                          <CheckCircle
                            size={14}
                            weight={reply.isPicked ? 'fill' : 'light'}
                            aria-hidden="true"
                          />
                          <span>
                            {reply.isPicked ? 'Picked / Helpful' : 'Mark Picked / Helpful'}
                          </span>
                        </button>
                      ) : null}
                    </div>

                    {!reply.isViewerReply ? (
                      <button
                        type="button"
                        className={`review-action-btn ${reply.viewerHasReported ? 'is-reported' : ''}`.trim()}
                        data-report-reply-id={reply.id}
                        disabled={reply.viewerHasReported}
                        onClick={() => handleOpenReport(reply)}
                      >
                        <Flag size={13} weight="light" aria-hidden="true" />
                        <span>{reply.viewerHasReported ? 'Reported' : 'Report'}</span>
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section
        id="reply-composer"
        className="rec-composer-section"
        aria-label="Reply with catalog-linked Fragrances"
      >
        <div className="rec-composer-head">
          <h2 className="rec-section-title">Reply with Catalog Picks</h2>
          <p className="rec-composer-sub">
            Tag 1–3 published Fragrances and explain why they fit this Collector&apos;s
            scenario and Shelf.
          </p>
        </div>

        {signInReplyHref ? (
          <div className="rec-composer-gate">
            <p className="rec-composer-gate-copy">
              {viewerAuth.kind === 'needs-onboarding'
                ? 'Claim your Collector @handle to tag published Fragrances and reply.'
                : 'Sign in as a Collector to recommend published Fragrances on this thread.'}
            </p>
            <Link
              href={signInReplyHref}
              className="btn-primary"
              data-signin-to-reply="true"
            >
              {viewerAuth.kind === 'needs-onboarding'
                ? 'Claim @handle to Reply'
                : 'Sign in to Reply'}
            </Link>
          </div>
        ) : (
          <form
            className="rec-composer-form"
            onSubmit={handleSubmitReply}
            noValidate
            data-rec-reply-form="true"
          >
            {composerError ? (
              <div className="rsheet-alert" role="alert">
                {composerError}
              </div>
            ) : null}

            <FragranceComboboxPicker
              defaultOptions={defaultComboboxOptions}
              selected={taggedFragrances}
              onChange={(next) => {
                setTaggedFragrances(next);
                if (composerError) setComposerError(null);
              }}
              disabled={submittingReply}
            />

            <div className="rsheet-group">
              <label htmlFor={explanationId} className="rsheet-label">
                Why do these fit?
              </label>
              <textarea
                id={explanationId}
                className="rsheet-textarea"
                rows={4}
                maxLength={REC_REPLY_EXPLANATION_MAX_LENGTH}
                value={explanation}
                disabled={submittingReply}
                onChange={(e) => {
                  setExplanation(e.target.value);
                  if (composerError) setComposerError(null);
                }}
                placeholder="Share how they wear in Philippine humidity, how they complement the requester's Owned Shelf, or how to sample them first."
              />
              <div className="rsheet-note-meta">
                <span>Concise human advice only—no external store checkout links.</span>
                <span className="rsheet-char-count tabular">
                  {explanation.length}/{REC_REPLY_EXPLANATION_MAX_LENGTH}
                </span>
              </div>
            </div>

            <div className="rec-composer-foot">
              <span className="rsheet-hint">
                Posting as @{viewerAuth.kind === 'collector' ? viewerAuth.handle : ''}
              </span>
              <button
                type="submit"
                className="btn-primary rsheet-submit-btn"
                data-submit-reply-btn="true"
                disabled={!canSubmitReply}
              >
                {submittingReply ? 'Posting Reply…' : 'Post Human Reply'}
              </button>
            </div>
          </form>
        )}
      </section>

      {reportSheetMounted && viewerAuth.kind === 'collector' ? (
        <LazyReportRecReplySheet
          open={reportSheetOpen}
          onOpenChange={setReportSheetOpen}
          targetReply={reportTarget}
          onReported={handleReplyReported}
        />
      ) : null}
    </div>
  );
}
