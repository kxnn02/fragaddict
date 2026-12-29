'use client';

import { useId, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Toast } from '@base-ui/react/toast';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import {
  PRICE_TIERS,
  PRICE_TIER_BANDS,
  WEAR_CONTEXTS,
  type PriceTier,
  type WearContext,
} from '@/domain/catalog';
import {
  REC_PROMPT_MAX_LENGTH,
  REC_PROMPT_MIN_LENGTH,
  type PublicRecRequestSummary,
} from '@/domain/recs';

export type PostRecRequestSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  collectorHandle: string;
  ownedShelfCount: number;
  initialPrompt?: string;
  initialWearContext?: WearContext | null;
  initialPriceTier?: PriceTier | null;
  onCreated?: (created: PublicRecRequestSummary) => void;
};

export function PostRecRequestSheet({
  open,
  onOpenChange,
  collectorHandle,
  ownedShelfCount,
  initialPrompt = '',
  initialWearContext = null,
  initialPriceTier = null,
  onCreated,
}: PostRecRequestSheetProps) {
  const router = useRouter();
  const toastManager = Toast.useToastManager();
  const rawId = useId();
  const cleanId = rawId.replace(/:/g, '');
  const formId = `post-rec-form-${cleanId}`;
  const promptId = `post-rec-prompt-${cleanId}`;
  const preferredId = `post-rec-preferred-${cleanId}`;
  const avoidedId = `post-rec-avoided-${cleanId}`;

  const sessionSig = open
    ? `open:${initialPrompt}:${initialWearContext ?? ''}:${initialPriceTier ?? ''}`
    : 'closed';
  const [prevSessionSig, setPrevSessionSig] = useState(sessionSig);

  const [prompt, setPrompt] = useState(initialPrompt);
  const [wearContext, setWearContext] = useState<WearContext | null>(initialWearContext);
  const [priceTier, setPriceTier] = useState<PriceTier | null>(initialPriceTier);
  const [preferredNotes, setPreferredNotes] = useState('');
  const [avoidedNotes, setAvoidedNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (prevSessionSig !== sessionSig) {
    setPrevSessionSig(sessionSig);
    if (open) {
      setPrompt(initialPrompt);
      setWearContext(initialWearContext);
      setPriceTier(initialPriceTier);
      setPreferredNotes('');
      setAvoidedNotes('');
      setSubmitting(false);
      setError(null);
    }
  }

  const trimmedPrompt = prompt.trim();
  const promptReady = trimmedPrompt.length >= REC_PROMPT_MIN_LENGTH;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    if (!promptReady) {
      setError(`Describe what you are looking for (at least ${REC_PROMPT_MIN_LENGTH} characters).`);
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch('/api/recs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: trimmedPrompt,
          wearContext,
          priceTier,
          preferredNotes,
          avoidedNotes,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        recRequest?: PublicRecRequestSummary;
        error?: string;
      } | null;

      if (!response.ok || !payload?.recRequest) {
        setError(payload?.error ?? 'Unable to post your Rec Request right now.');
        setSubmitting(false);
        return;
      }

      toastManager.add({
        title: 'Rec Request posted',
        description: 'FragCom PH Collectors can now reply with catalog picks.',
      });
      onCreated?.(payload.recRequest);
      onOpenChange(false);
      router.push(`/recs/${payload.recRequest.id}`);
    } catch {
      setError('Network error while posting your Rec Request.');
      setSubmitting(false);
    }
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      contextLabel={`@${collectorHandle}`}
      title="Post Rec Request"
      description="Ask FragCom PH what to wear or explore next. Human Collectors only—zero AI auto-replies."
      maxWidth="md"
      footer={
        <div className="rsheet-foot-row">
          <span className="rsheet-hint tabular">
            {ownedShelfCount > 0
              ? `${ownedShelfCount} public Owned ${ownedShelfCount === 1 ? 'Fragrance' : 'Fragrances'} attached`
              : 'Public Owned Shelf snapshot attaches automatically'}
          </span>
          <button
            type="submit"
            form={formId}
            className="btn-primary rsheet-submit-btn"
            disabled={submitting || !promptReady}
          >
            {submitting ? 'Posting…' : 'Post Rec Request'}
          </button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="rsheet-form" noValidate>
        {error ? (
          <div className="rsheet-alert" role="alert">
            {error}
          </div>
        ) : null}

        <div className="rsheet-group">
          <label htmlFor={promptId} className="rsheet-label">
            What are you looking for?
          </label>
          <textarea
            id={promptId}
            className="rsheet-textarea"
            rows={4}
            maxLength={REC_PROMPT_MAX_LENGTH}
            value={prompt}
            disabled={submitting}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g., Fresh daily Fragrance that holds up on a humid BGC commute without cloying in cold office aircon."
          />
          <div className="rsheet-note-meta">
            <span>Share the setting, weather, or vibe you want to fill.</span>
            <span className="rsheet-char-count tabular">
              {prompt.length}/{REC_PROMPT_MAX_LENGTH}
            </span>
          </div>
        </div>

        <div className="rsheet-group">
          <span className="rsheet-label">Target Wear Context (optional)</span>
          <div className="rsheet-chip-grid" role="group" aria-label="Target Wear Context">
            {WEAR_CONTEXTS.map((ctx) => {
              const selected = wearContext === ctx;
              return (
                <button
                  key={ctx}
                  type="button"
                  className="rsheet-chip-btn"
                  aria-pressed={selected}
                  disabled={submitting}
                  onClick={() => setWearContext(selected ? null : ctx)}
                >
                  {ctx}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rsheet-group">
          <span className="rsheet-label">PHP Price Tier budget (optional)</span>
          <div className="rsheet-pill-row is-four" role="group" aria-label="Price Tier budget">
            {PRICE_TIERS.map((tier) => {
              const selected = priceTier === tier;
              return (
                <button
                  key={tier}
                  type="button"
                  className="rsheet-seg-btn rec-tier-btn"
                  aria-pressed={selected}
                  disabled={submitting}
                  onClick={() => setPriceTier(selected ? null : tier)}
                >
                  <span className="tabular">{tier}</span>
                  <span className="rec-tier-band tabular">{PRICE_TIER_BANDS[tier]}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rec-notes-input-grid">
          <div className="rsheet-group">
            <label htmlFor={preferredId} className="rsheet-label">
              Preferred notes (optional)
            </label>
            <input
              id={preferredId}
              type="text"
              className="rec-text-input"
              value={preferredNotes}
              disabled={submitting}
              onChange={(e) => setPreferredNotes(e.target.value)}
              placeholder="bergamot, sea salt, cedar"
            />
          </div>

          <div className="rsheet-group">
            <label htmlFor={avoidedId} className="rsheet-label">
              Notes to avoid (optional)
            </label>
            <input
              id={avoidedId}
              type="text"
              className="rec-text-input"
              value={avoidedNotes}
              disabled={submitting}
              onChange={(e) => setAvoidedNotes(e.target.value)}
              placeholder="heavy oud, syrupy vanilla"
            />
          </div>
        </div>

        <div className="rec-snapshot-notice">
          <strong>Public Owned Shelf snapshot attached automatically.</strong>{' '}
          {ownedShelfCount > 0 ? (
            <>
              Your {ownedShelfCount} published Owned{' '}
              {ownedShelfCount === 1 ? 'Fragrance' : 'Fragrances'} will be shown so
              responders do not suggest duplicates.
            </>
          ) : (
            <>
              You have 0 Owned Fragrances on your Shelf right now—you can still post and
              add Shelf Entries anytime.
            </>
          )}{' '}
          Private Shelf Entry notes are never included.
        </div>
      </form>
    </ResponsiveSheet>
  );
}
