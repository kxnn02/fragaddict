'use client';

import { useId, useState, type FormEvent } from 'react';
import { Toast } from '@base-ui/react/toast';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import {
  PERFORMANCE_VS_ORIGINAL_OPTIONS,
  type PerformanceVsOriginal,
} from '@/domain/catalog';
import {
  CLOSENESS_PRESETS,
  type InspiredByAggregate,
  type ViewerInspiredByRating,
} from '@/domain/reviews';

export type InspiredByRatingTarget = {
  linkId: string;
  fragranceName: string;
  houseName: string;
  direction: 'inspired-by' | 'alternative';
};

export type InspiredByRatingSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: InspiredByRatingTarget | null;
  existingRating: ViewerInspiredByRating | null;
  onSaved: (
    linkId: string,
    aggregate: InspiredByAggregate,
    viewerRating: ViewerInspiredByRating,
  ) => void;
};

export function InspiredByRatingSheet({
  open,
  onOpenChange,
  target,
  existingRating,
  onSaved,
}: InspiredByRatingSheetProps) {
  const toastManager = Toast.useToastManager();
  const rawId = useId();
  const formId = `ibl-rating-form-${rawId.replace(/:/g, '')}`;
  const scoreInputId = `ibl-closeness-input-${rawId.replace(/:/g, '')}`;

  const sessionSig = open
    ? `open:${target?.linkId ?? 'none'}:${existingRating?.closenessScore ?? ''}:${existingRating?.performanceVsOriginal ?? ''}`
    : 'closed';

  const [prevSessionSig, setPrevSessionSig] = useState(sessionSig);
  const [closenessScore, setClosenessScore] = useState<number>(
    existingRating?.closenessScore ?? 85,
  );
  const [performanceVsOriginal, setPerformanceVsOriginal] =
    useState<PerformanceVsOriginal>(
      existingRating?.performanceVsOriginal ?? 'Comparable',
    );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (prevSessionSig !== sessionSig) {
    setPrevSessionSig(sessionSig);
    if (open) {
      setClosenessScore(existingRating?.closenessScore ?? 85);
      setPerformanceVsOriginal(existingRating?.performanceVsOriginal ?? 'Comparable');
      setSubmitting(false);
      setError(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target || submitting) return;

    const clamped = Math.min(100, Math.max(0, Math.round(closenessScore)));
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch(`/api/inspired-by-links/${target.linkId}/rating`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          closenessScore: clamped,
          performanceVsOriginal,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        aggregate?: InspiredByAggregate;
        viewerRating?: ViewerInspiredByRating;
        error?: string;
      } | null;

      if (!response.ok || !payload?.aggregate || !payload?.viewerRating) {
        setError(payload?.error ?? 'Could not save your rating. Please try again.');
        setSubmitting(false);
        return;
      }

      toastManager.add({
        title: existingRating ? 'Closeness rating updated' : 'Closeness rating saved',
        description: `${payload.viewerRating.closenessScore}% · ${payload.viewerRating.performanceVsOriginal}`,
      });
      onSaved(target.linkId, payload.aggregate, payload.viewerRating);
      onOpenChange(false);
    } catch {
      setError('Network error while saving rating.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      contextLabel={target?.houseName}
      title={target ? `Rate Closeness — ${target.fragranceName}` : 'Rate Closeness'}
      description="Estimate how close this Inspired-By pairing smells and how longevity/projection compares to the original."
      maxWidth="sm"
      footer={
        <div className="rsheet-foot-actions">
          <button
            type="submit"
            form={formId}
            className="btn-primary rsheet-submit-btn"
            disabled={submitting || !target}
          >
            {submitting
              ? 'Saving…'
              : existingRating
                ? 'Update Rating'
                : 'Save Rating'}
          </button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="rsheet-form" noValidate>
        {error ? (
          <div className="auth-error" role="alert">
            {error}
          </div>
        ) : null}

        <div className="rsheet-group">
          <div className="rsheet-label-row">
            <label htmlFor={scoreInputId} className="rsheet-label">
              Closeness (%)
            </label>
            <span className="rsheet-score-readout tabular">{closenessScore}%</span>
          </div>
          <div className="rsheet-preset-row" role="group" aria-label="Closeness presets">
            {CLOSENESS_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className="rsheet-seg-btn"
                aria-pressed={closenessScore === preset}
                disabled={submitting}
                onClick={() => setClosenessScore(preset)}
              >
                {preset}%
              </button>
            ))}
          </div>
          <input
            id={scoreInputId}
            type="number"
            min={0}
            max={100}
            step={1}
            inputMode="numeric"
            className="rsheet-number-input"
            value={closenessScore}
            disabled={submitting}
            onChange={(e) => {
              const next = Number.parseInt(e.target.value, 10);
              if (!Number.isNaN(next)) {
                setClosenessScore(Math.min(100, Math.max(0, next)));
              }
            }}
          />
        </div>

        <div className="rsheet-group">
          <span className="rsheet-label">Performance vs. Original</span>
          <div
            className="rsheet-pill-row is-two"
            role="group"
            aria-label="Performance vs. Original"
          >
            {PERFORMANCE_VS_ORIGINAL_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                className="rsheet-seg-btn"
                aria-pressed={performanceVsOriginal === opt}
                disabled={submitting}
                onClick={() => setPerformanceVsOriginal(opt)}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      </form>
    </ResponsiveSheet>
  );
}
