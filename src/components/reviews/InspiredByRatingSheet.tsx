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
  const [closenessInput, setClosenessInput] = useState<string>(
    String(existingRating?.closenessScore ?? 85),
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
      setClosenessInput(String(existingRating?.closenessScore ?? 85));
      setPerformanceVsOriginal(existingRating?.performanceVsOriginal ?? 'Comparable');
      setSubmitting(false);
      setError(null);
    }
  }

  const trimmedCloseness = closenessInput.trim();
  const parsedCloseness = /^\d+$/.test(trimmedCloseness)
    ? Number.parseInt(trimmedCloseness, 10)
    : null;
  const validCloseness =
    parsedCloseness !== null && parsedCloseness >= 0 && parsedCloseness <= 100
      ? parsedCloseness
      : null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target || submitting) return;

    if (validCloseness === null) {
      setError('Enter a whole percentage between 0 and 100.');
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch(`/api/inspired-by-links/${target.linkId}/rating`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          closenessScore: validCloseness,
          performanceVsOriginal,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        aggregate?: InspiredByAggregate;
        viewerRating?: ViewerInspiredByRating;
        error?: string;
      } | null;

      if (!response.ok || !payload?.aggregate || !payload?.viewerRating) {
        setError(payload?.error ?? 'Could not save your rating. Try again in a moment.');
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
            <span className="rsheet-score-readout tabular">
              {validCloseness !== null ? `${validCloseness}%` : '—'}
            </span>
          </div>
          <div className="rsheet-preset-row" role="group" aria-label="Closeness presets">
            {CLOSENESS_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className="rsheet-seg-btn"
                aria-pressed={validCloseness === preset}
                disabled={submitting}
                onClick={() => {
                  setClosenessInput(String(preset));
                  setError(null);
                }}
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
            value={closenessInput}
            disabled={submitting}
            onChange={(e) => {
              setClosenessInput(e.target.value);
              if (error) setError(null);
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
