'use client';

import { useId, useState, type FormEvent } from 'react';
import { Toast } from '@base-ui/react/toast';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import {
  REPORT_DETAILS_MAX_LENGTH,
  REVIEW_REPORT_REASONS,
  type PublicReviewItem,
  type ReviewReportReason,
} from '@/domain/reviews';

export type ReportReviewSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetReview: PublicReviewItem | null;
  onReported: (reviewId: string) => void;
};

export function ReportReviewSheet({
  open,
  onOpenChange,
  targetReview,
  onReported,
}: ReportReviewSheetProps) {
  const toastManager = Toast.useToastManager();
  const rawId = useId();
  const formId = `report-review-form-${rawId.replace(/:/g, '')}`;
  const detailsId = `report-review-details-${rawId.replace(/:/g, '')}`;

  const sessionSig = open ? `open:${targetReview?.id ?? 'none'}` : 'closed';
  const [prevSessionSig, setPrevSessionSig] = useState(sessionSig);
  const [reason, setReason] = useState<ReviewReportReason>(REVIEW_REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (prevSessionSig !== sessionSig) {
    setPrevSessionSig(sessionSig);
    if (open) {
      setReason(REVIEW_REPORT_REASONS[0]);
      setDetails('');
      setSubmitting(false);
      setError(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!targetReview || submitting) return;

    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch(`/api/reviews/${targetReview.id}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason,
          details,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        reported?: boolean;
        code?: string;
        error?: string;
      } | null;

      if (response.status === 409 && payload?.code === 'already_reported') {
        onReported(targetReview.id);
        onOpenChange(false);
        return;
      }

      if (!response.ok || !payload?.reported) {
        setError(payload?.error ?? 'Could not submit report. Try again in a moment.');
        setSubmitting(false);
        return;
      }

      toastManager.add({
        title: 'Review reported',
        description: 'Flagged for moderation review.',
      });
      onReported(targetReview.id);
      onOpenChange(false);
    } catch {
      setError('Network error while submitting report.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      contextLabel={targetReview ? `@${targetReview.collector.handle}` : undefined}
      title="Report Review"
      description="Flag spam, abusive language, or off-topic posts for community moderation."
      maxWidth="sm"
      footer={
        <div className="rsheet-foot-actions">
          <button
            type="submit"
            form={formId}
            className="btn-primary rsheet-submit-btn"
            disabled={submitting || !targetReview}
          >
            {submitting ? 'Submitting…' : 'Submit Report'}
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
          <span className="rsheet-label">Reason</span>
          <div className="rsheet-reason-list" role="group" aria-label="Report reason">
            {REVIEW_REPORT_REASONS.map((option) => {
              const selected = reason === option;
              return (
                <button
                  key={option}
                  type="button"
                  className="rsheet-seg-btn rsheet-reason-btn"
                  aria-pressed={selected}
                  disabled={submitting}
                  onClick={() => setReason(option)}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rsheet-group">
          <label htmlFor={detailsId} className="rsheet-label">
            Additional details (optional)
          </label>
          <textarea
            id={detailsId}
            className="rsheet-textarea"
            rows={3}
            maxLength={REPORT_DETAILS_MAX_LENGTH}
            value={details}
            disabled={submitting}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="Share brief context for moderators."
          />
          <div className="rsheet-note-meta">
            <span>Reports are private to moderators.</span>
            <span className="rsheet-char-count tabular">
              {details.length}/{REPORT_DETAILS_MAX_LENGTH}
            </span>
          </div>
        </div>
      </form>
    </ResponsiveSheet>
  );
}
