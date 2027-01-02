'use client';

import { useId, useState, type FormEvent } from 'react';
import { Toast } from '@base-ui/react/toast';
import { Star } from '@phosphor-icons/react';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import {
  LONGEVITY_STEPS,
  PROJECTION_STEPS,
  WEAR_CONTEXTS,
  type LongevityBand,
  type ProjectionBand,
  type WearContext,
} from '@/domain/catalog';
import {
  REVIEW_COMMENTARY_MAX_LENGTH,
  type PublicReviewItem,
} from '@/domain/reviews';

export type ReviewSheetFragranceTarget = {
  id: string;
  slug: string;
  name: string;
  houseName: string;
};

export type ReviewSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fragrance: ReviewSheetFragranceTarget;
  existingReview: PublicReviewItem | null;
  onSaved: (review: PublicReviewItem, created: boolean) => void;
  onDeleted: (reviewId: string) => void;
};

const RATING_VALUES = [1, 2, 3, 4, 5] as const;

export function ReviewSheet({
  open,
  onOpenChange,
  fragrance,
  existingReview,
  onSaved,
  onDeleted,
}: ReviewSheetProps) {
  const toastManager = Toast.useToastManager();
  const rawId = useId();
  const formId = `review-form-${rawId.replace(/:/g, '')}`;
  const commentaryId = `review-commentary-${rawId.replace(/:/g, '')}`;

  const sessionSig = open
    ? `open:${fragrance.id}:${existingReview?.id ?? 'new'}:${existingReview?.updatedAt ?? ''}`
    : 'closed';

  const [prevSessionSig, setPrevSessionSig] = useState<string>(sessionSig);
  const [rating, setRating] = useState<number>(existingReview?.rating ?? 4);
  const [wearContexts, setWearContexts] = useState<WearContext[]>(
    existingReview?.wearContexts ?? ['Hot & Humid'],
  );
  const [longevity, setLongevity] = useState<LongevityBand>(
    existingReview?.longevity ?? '6–8h',
  );
  const [projection, setProjection] = useState<ProjectionBand>(
    existingReview?.projection ?? 'Moderate',
  );
  const [commentary, setCommentary] = useState<string>(existingReview?.commentary ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (prevSessionSig !== sessionSig) {
    setPrevSessionSig(sessionSig);
    if (open) {
      setRating(existingReview?.rating ?? 4);
      setWearContexts(
        existingReview?.wearContexts.length
          ? [...existingReview.wearContexts]
          : ['Hot & Humid'],
      );
      setLongevity(existingReview?.longevity ?? '6–8h');
      setProjection(existingReview?.projection ?? 'Moderate');
      setCommentary(existingReview?.commentary ?? '');
      setSubmitting(false);
      setDeleting(false);
      setConfirmingDelete(false);
      setError(null);
    } else {
      setConfirmingDelete(false);
    }
  }

  const isBusy = submitting || deleting;
  const isEditing = Boolean(existingReview);

  function toggleWearContext(ctx: WearContext) {
    setWearContexts((prev) =>
      prev.includes(ctx) ? prev.filter((item) => item !== ctx) : [...prev, ctx],
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBusy) return;

    if (wearContexts.length === 0) {
      setError('Select at least one tropical Wear Context.');
      return;
    }

    setError(null);
    setConfirmingDelete(false);
    setSubmitting(true);

    try {
      const response = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fragranceId: fragrance.id,
          rating,
          wearContexts,
          longevity,
          projection,
          commentary,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        review?: PublicReviewItem;
        created?: boolean;
        error?: string;
      } | null;

      if (!response.ok || !payload?.review) {
        setError(payload?.error ?? 'Could not save your review. Try again in a moment.');
        setSubmitting(false);
        return;
      }

      const created = Boolean(payload.created);
      toastManager.add({
        title: created ? 'Review posted' : 'Review updated',
        description: `${fragrance.name} · ${payload.review.rating}/5 · ${payload.review.longevity}`,
      });
      onSaved(payload.review, created);
      onOpenChange(false);
    } catch {
      setError('Unable to save your review. Check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!existingReview || isBusy) return;
    setError(null);
    setDeleting(true);

    try {
      const response = await fetch(`/api/reviews/${existingReview.id}`, {
        method: 'DELETE',
      });
      const payload = (await response.json().catch(() => null)) as {
        deleted?: boolean;
        error?: string;
      } | null;

      if (!response.ok || !payload?.deleted) {
        setError(payload?.error ?? 'Could not delete your Review.');
        setDeleting(false);
        return;
      }

      toastManager.add({
        title: 'Review deleted',
        description: `Removed your Review for ${fragrance.name}.`,
      });
      onDeleted(existingReview.id);
      setConfirmingDelete(false);
      onOpenChange(false);
    } catch {
      setError('Network error while deleting your Review.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      contextLabel={fragrance.houseName}
      title={isEditing ? `Edit Review — ${fragrance.name}` : `Write Review — ${fragrance.name}`}
      description="Share how this performs in Philippine heat, aircon, or evening wear. Your Ownership Badge syncs automatically from your Shelf."
      maxWidth="md"
      footer={
        isEditing && confirmingDelete ? (
          <div
            className="rsheet-foot-row is-confirming"
            role="group"
            aria-label="Confirm review deletion"
            data-confirm-destructive="delete-review"
          >
            <span className="rsheet-confirm-copy">Confirm delete review?</span>
            <div className="rsheet-confirm-actions">
              <button
                type="button"
                className="btn-secondary rsheet-cancel-btn"
                onClick={() => setConfirmingDelete(false)}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rsheet-confirm-danger-btn"
                data-confirm-delete="true"
                onClick={handleDelete}
                disabled={isBusy}
              >
                {deleting ? 'Deleting…' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        ) : (
          <div className="rsheet-foot-row">
            {isEditing ? (
              <button
                type="button"
                className="rsheet-remove-btn"
                onClick={() => {
                  setError(null);
                  setConfirmingDelete(true);
                }}
                disabled={isBusy}
              >
                Delete Review
              </button>
            ) : (
              <span />
            )}
            <button
              type="submit"
              form={formId}
              className="btn-primary rsheet-submit-btn"
              disabled={isBusy}
            >
              {submitting ? 'Saving…' : isEditing ? 'Update Review' : 'Post Review'}
            </button>
          </div>
        )
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="rsheet-form" noValidate>
        {error ? (
          <div className="auth-error" role="alert">
            {error}
          </div>
        ) : null}

        <div className="rsheet-group">
          <span className="rsheet-label">Rating (1–5)</span>
          <div className="rsheet-rating-row" role="group" aria-label="Review rating">
            {RATING_VALUES.map((val) => {
              const active = rating === val;
              return (
                <button
                  key={val}
                  type="button"
                  className="rsheet-rating-btn"
                  aria-pressed={active}
                  disabled={isBusy}
                  onClick={() => setRating(val)}
                >
                  <Star size={14} weight={active ? 'fill' : 'light'} aria-hidden="true" />
                  <span>{val}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rsheet-group">
          <div className="rsheet-label-row">
            <span className="rsheet-label">Tropical Wear Context</span>
            <span className="rsheet-hint">Select one or more</span>
          </div>
          <div className="rsheet-chip-grid" role="group" aria-label="Tropical Wear Context">
            {WEAR_CONTEXTS.map((ctx) => {
              const selected = wearContexts.includes(ctx);
              return (
                <button
                  key={ctx}
                  type="button"
                  className="rsheet-chip-btn"
                  aria-pressed={selected}
                  disabled={isBusy}
                  onClick={() => toggleWearContext(ctx)}
                >
                  {ctx}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rsheet-group">
          <span className="rsheet-label">Longevity (PH climate)</span>
          <div className="rsheet-pill-row is-five" role="group" aria-label="Longevity">
            {LONGEVITY_STEPS.map((band) => {
              const selected = longevity === band;
              return (
                <button
                  key={band}
                  type="button"
                  className="rsheet-seg-btn"
                  aria-pressed={selected}
                  disabled={isBusy}
                  onClick={() => setLongevity(band)}
                >
                  {band}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rsheet-group">
          <span className="rsheet-label">Projection</span>
          <div className="rsheet-pill-row is-four" role="group" aria-label="Projection">
            {PROJECTION_STEPS.map((band) => {
              const selected = projection === band;
              return (
                <button
                  key={band}
                  type="button"
                  className="rsheet-seg-btn"
                  aria-pressed={selected}
                  disabled={isBusy}
                  onClick={() => setProjection(band)}
                >
                  {band}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rsheet-group">
          <label htmlFor={commentaryId} className="rsheet-label">
            Written commentary (optional)
          </label>
          <textarea
            id={commentaryId}
            className="rsheet-textarea"
            rows={4}
            maxLength={REVIEW_COMMENTARY_MAX_LENGTH}
            value={commentary}
            disabled={isBusy}
            onChange={(e) => setCommentary(e.target.value)}
            placeholder="How does it open in humid weather, hold up on a commute, or sit in an aircon office?"
          />
          <div className="rsheet-note-meta">
            <span>Publicly visible on this Fragrance page.</span>
            <span className="rsheet-char-count tabular">
              {commentary.length}/{REVIEW_COMMENTARY_MAX_LENGTH}
            </span>
          </div>
        </div>
      </form>
    </ResponsiveSheet>
  );
}
