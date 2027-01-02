'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { Toast } from '@base-ui/react/toast';
import { LockSimple, Star } from '@phosphor-icons/react';
import { HelpPopover } from '@/components/ui/HelpPopover';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import { DOMAIN_HELP_COPY } from '@/domain/catalog';
import {
  BOTTLE_FORMATS,
  PRIVATE_NOTE_MAX_LENGTH,
  SHELF_STATUSES,
  type BottleFormat,
  type OwnerShelfEntryDetail,
  type ShelfSheetFragranceTarget,
  type ShelfStatus,
  type ViewerShelfEntryBadge,
} from '@/domain/shelf';

export type ShelfEntrySheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fragrance: ShelfSheetFragranceTarget;
  existingEntry: ViewerShelfEntryBadge | null;
  initialPrivateNote?: string | null;
  initialPrivateNoteLoaded?: boolean;
  onSaved: (saved: OwnerShelfEntryDetail, created: boolean) => void;
  onRemoved: (fragranceId: string) => void;
};

const RATING_VALUES = [1, 2, 3, 4, 5] as const;

export function ShelfEntrySheet({
  open,
  onOpenChange,
  fragrance,
  existingEntry,
  initialPrivateNote = null,
  initialPrivateNoteLoaded = false,
  onSaved,
  onRemoved,
}: ShelfEntrySheetProps) {
  const toastManager = Toast.useToastManager();
  const rawId = useId();
  const formId = `shelf-entry-form-${rawId.replace(/:/g, '')}`;
  const noteInputId = `shelf-private-note-${rawId.replace(/:/g, '')}`;

  const initialLoadNeeded = Boolean(existingEntry) && !initialPrivateNoteLoaded;
  const sessionSig = open
    ? `open:${fragrance.id}:${existingEntry?.id ?? 'new'}:${existingEntry?.status ?? ''}:${existingEntry?.bottleFormat ?? ''}:${existingEntry?.personalRating ?? ''}:${initialPrivateNoteLoaded ? (initialPrivateNote ?? '') : 'fetch'}`
    : 'closed';

  const [prevSessionSig, setPrevSessionSig] = useState<string>(sessionSig);
  const [status, setStatus] = useState<ShelfStatus>(existingEntry?.status ?? 'Owned');
  const [bottleFormat, setBottleFormat] = useState<BottleFormat>(
    existingEntry?.bottleFormat ?? 'Full Bottle',
  );
  const [personalRating, setPersonalRating] = useState<number | null>(
    existingEntry?.personalRating ?? null,
  );
  const [privateNote, setPrivateNote] = useState<string>(initialPrivateNote ?? '');
  const [loadingNote, setLoadingNote] = useState<boolean>(open && initialLoadNeeded);
  const [noteLoadFailed, setNoteLoadFailed] = useState<boolean>(false);
  const [retryNonce, setRetryNonce] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (prevSessionSig !== sessionSig) {
    setPrevSessionSig(sessionSig);
    if (open) {
      setStatus(existingEntry?.status ?? 'Owned');
      setBottleFormat(existingEntry?.bottleFormat ?? 'Full Bottle');
      setPersonalRating(existingEntry?.personalRating ?? null);
      setPrivateNote(initialPrivateNote ?? '');
      setLoadingNote(initialLoadNeeded);
      setNoteLoadFailed(false);
      setSubmitting(false);
      setRemoving(false);
      setConfirmingRemove(false);
      setError(null);
    } else {
      setConfirmingRemove(false);
    }
  }

  useEffect(() => {
    if (!open || !initialLoadNeeded) {
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    fetch(`/api/shelf/entries/${fragrance.id}`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('Could not load your saved private note.');
        }
        return (await res.json()) as { entry: OwnerShelfEntryDetail | null };
      })
      .then((data) => {
        if (cancelled) return;
        if (data.entry) {
          setStatus(data.entry.status);
          setBottleFormat(data.entry.bottleFormat);
          setPersonalRating(data.entry.personalRating);
          setPrivateNote(data.entry.privateNote ?? '');
        }
        setNoteLoadFailed(false);
        setLoadingNote(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(
          'Unable to load your saved private note. Retry before saving so your note is not overwritten.',
        );
        setNoteLoadFailed(true);
        setLoadingNote(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [open, fragrance.id, initialLoadNeeded, retryNonce]);

  const isBusy = submitting || removing || loadingNote;
  const saveBlocked = isBusy || noteLoadFailed;
  const isEditing = Boolean(existingEntry);

  function handleRetryNoteLoad() {
    setError(null);
    setNoteLoadFailed(false);
    setLoadingNote(true);
    setRetryNonce((prev) => prev + 1);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saveBlocked) return;
    setError(null);
    setConfirmingRemove(false);
    setSubmitting(true);

    try {
      const response = await fetch('/api/shelf/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fragranceId: fragrance.id,
          status,
          bottleFormat,
          personalRating,
          privateNote,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        entry?: OwnerShelfEntryDetail;
        created?: boolean;
        error?: string;
        code?: string;
      } | null;

      if (!response.ok || !payload?.entry) {
        setError(payload?.error ?? 'Unable to save to your collection right now.');
        setSubmitting(false);
        return;
      }

      const created = Boolean(payload.created);
      onSaved(payload.entry, created);
      onOpenChange(false);
      toastManager.add({
        id: `shelf-save-${fragrance.id}-${Date.now()}`,
        title: created ? 'Saved to your collection' : 'Collection entry updated',
        description: `${fragrance.name} · ${payload.entry.status} · ${payload.entry.bottleFormat}`,
        timeout: 3200,
      });
    } catch {
      setError('Unable to save. Check your connection and try again.');
      setSubmitting(false);
    }
  }

  async function handleRemove() {
    if (isBusy || !isEditing) return;
    setError(null);
    setRemoving(true);

    try {
      const response = await fetch(`/api/shelf/entries/${fragrance.id}`, {
        method: 'DELETE',
      });

      const payload = (await response.json().catch(() => null)) as {
        removed?: boolean;
        error?: string;
      } | null;

      if (!response.ok || !payload?.removed) {
        setError(payload?.error ?? 'Unable to remove this entry right now.');
        setRemoving(false);
        return;
      }

      onRemoved(fragrance.id);
      setConfirmingRemove(false);
      onOpenChange(false);
      toastManager.add({
        id: `shelf-remove-${fragrance.id}-${Date.now()}`,
        title: 'Removed from your collection',
        description: fragrance.name,
        timeout: 3200,
      });
    } catch {
      setError('Unable to remove. Check your connection and try again.');
      setRemoving(false);
    }
  }

  const footer =
    isEditing && confirmingRemove ? (
      <div
        className="rsheet-foot-row is-confirming"
        role="group"
        aria-label="Confirm removal from collection"
        data-confirm-destructive="remove-shelf"
      >
        <span className="rsheet-confirm-copy">
          {noteLoadFailed
            ? 'Remove from collection? Any saved private note will also be deleted.'
            : privateNote.trim()
              ? 'Remove this entry? Your private note will also be deleted.'
              : 'Remove this entry from your collection?'}
        </span>
        <div className="rsheet-confirm-actions">
          <button
            type="button"
            className="btn-secondary rsheet-cancel-btn"
            onClick={() => setConfirmingRemove(false)}
            disabled={removing}
          >
            Cancel
          </button>
          <button
            type="button"
            className="rsheet-confirm-danger-btn"
            data-confirm-remove="true"
            onClick={handleRemove}
            disabled={isBusy}
          >
            {removing ? 'Removing…' : 'Confirm Remove'}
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
              setConfirmingRemove(true);
            }}
            disabled={isBusy}
          >
            Remove from Collection
          </button>
        ) : (
          <span />
        )}
        <button
          type="submit"
          form={formId}
          className="btn-primary rsheet-submit-btn"
          disabled={saveBlocked}
        >
          {submitting
            ? 'Saving…'
            : isEditing
              ? 'Save Changes'
              : 'Save to Collection'}
        </button>
      </div>
    );

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      contextLabel={fragrance.houseName}
      title={fragrance.name}
      description={
        isEditing
          ? 'Update collection status, bottle format, personal rating, or private note.'
          : 'Pick a status and bottle format in two taps to add this fragrance.'
      }
      footer={footer}
      snapPoints={[0.68, 1]}
      defaultSnapPoint={1}
    >
      <form id={formId} className="rsheet-form" onSubmit={handleSubmit} noValidate>
        {error ? (
          <div className="rsheet-alert" role="alert">
            <div className="rsheet-alert-row">
              <span>{error}</span>
              {noteLoadFailed ? (
                <button
                  type="button"
                  className="rsheet-retry-btn"
                  onClick={handleRetryNoteLoad}
                >
                  Retry
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="rsheet-group">
          <span className="rsheet-label">1. Collection Status</span>
          <div className="rsheet-seg-row" role="group" aria-label="Collection Status">
            {SHELF_STATUSES.map((option) => (
              <button
                key={option}
                type="button"
                className="rsheet-seg-btn"
                aria-pressed={status === option}
                disabled={submitting || removing}
                onClick={() => setStatus(option)}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        <div className="rsheet-group">
          <div className="rsheet-label-inline">
            <span className="rsheet-label">2. Bottle Format</span>
            <HelpPopover
              topic="bottle-format"
              label="Explain Bottle Format"
              title={DOMAIN_HELP_COPY.bottleFormat.title}
              body={DOMAIN_HELP_COPY.bottleFormat.body}
            />
          </div>
          <div className="rsheet-seg-row" role="group" aria-label="Bottle Format">
            {BOTTLE_FORMATS.map((option) => (
              <button
                key={option}
                type="button"
                className="rsheet-seg-btn"
                aria-pressed={bottleFormat === option}
                disabled={submitting || removing}
                onClick={() => setBottleFormat(option)}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        <div className="rsheet-group">
          <div className="rsheet-label-row">
            <span className="rsheet-label">Personal Rating (Optional)</span>
            {personalRating !== null ? (
              <button
                type="button"
                className="rsheet-clear-link"
                onClick={() => setPersonalRating(null)}
                disabled={submitting || removing}
              >
                Clear
              </button>
            ) : null}
          </div>
          <div className="rsheet-rating-row" role="group" aria-label="Personal rating">
            {RATING_VALUES.map((value) => {
              const isSelected = personalRating === value;
              const isFilled = personalRating !== null && value <= personalRating;
              return (
                <button
                  key={value}
                  type="button"
                  className="rsheet-rating-btn mono-num"
                  aria-pressed={isSelected}
                  aria-label={`${value} out of 5`}
                  disabled={submitting || removing}
                  onClick={() => setPersonalRating(isSelected ? null : value)}
                >
                  <Star
                    size={14}
                    weight={isFilled ? 'fill' : 'light'}
                    aria-hidden="true"
                  />
                  <span>{value}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rsheet-group">
          <div className="rsheet-label-row">
            <label htmlFor={noteInputId} className="rsheet-label rsheet-note-label">
              <LockSimple size={13} weight="light" aria-hidden="true" />
              <span>Private Note</span>
            </label>
            <span className="rsheet-owner-badge">Owner only</span>
          </div>
          <textarea
            id={noteInputId}
            name="privateNote"
            className="rsheet-textarea"
            rows={3}
            maxLength={PRIVATE_NOTE_MAX_LENGTH}
            disabled={saveBlocked}
            value={privateNote}
            onChange={(event) => setPrivateNote(event.target.value)}
            placeholder={
              loadingNote
                ? 'Loading your private note…'
                : noteLoadFailed
                  ? 'Private note unavailable — retry to load before editing'
                  : 'Optional — e.g., 2 sprays max for Makati MRT heat'
            }
          />
          <div className="rsheet-note-meta">
            <span>Never shown publicly or sent to Guide.</span>
            <span className="rsheet-char-count mono-num">
              {privateNote.length} / {PRIVATE_NOTE_MAX_LENGTH}
            </span>
          </div>
        </div>
      </form>
    </ResponsiveSheet>
  );
}
