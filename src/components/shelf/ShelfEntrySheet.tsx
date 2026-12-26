'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { Toast } from '@base-ui/react/toast';
import { LockSimple, Star } from '@phosphor-icons/react';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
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

function ShelfEntrySheetInner({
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

  const needsNoteFetch = open && Boolean(existingEntry) && !initialPrivateNoteLoaded;

  const [status, setStatus] = useState<ShelfStatus>(existingEntry?.status ?? 'Owned');
  const [bottleFormat, setBottleFormat] = useState<BottleFormat>(
    existingEntry?.bottleFormat ?? 'Full Bottle',
  );
  const [personalRating, setPersonalRating] = useState<number | null>(
    existingEntry?.personalRating ?? null,
  );
  const [privateNote, setPrivateNote] = useState<string>(initialPrivateNote ?? '');
  const [loadingNote, setLoadingNote] = useState<boolean>(needsNoteFetch);
  const [submitting, setSubmitting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!needsNoteFetch) {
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
        setLoadingNote(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError('Unable to load your existing Shelf Entry note. Try closing and reopening.');
        setLoadingNote(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [fragrance.id, needsNoteFetch]);

  const isBusy = submitting || removing || loadingNote;
  const isEditing = Boolean(existingEntry);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBusy) return;
    setError(null);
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
        setError(payload?.error ?? 'Unable to save to your Shelf right now.');
        setSubmitting(false);
        return;
      }

      const created = Boolean(payload.created);
      onSaved(payload.entry, created);
      onOpenChange(false);
      toastManager.add({
        id: `shelf-save-${fragrance.id}-${Date.now()}`,
        title: created ? 'Saved to your Shelf' : 'Shelf Entry updated',
        description: `${fragrance.name} · ${payload.entry.status} · ${payload.entry.bottleFormat}`,
        timeout: 3200,
      });
    } catch {
      setError('Network error while saving. Please try again.');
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
        setError(payload?.error ?? 'Unable to remove this Shelf Entry right now.');
        setRemoving(false);
        return;
      }

      onRemoved(fragrance.id);
      onOpenChange(false);
      toastManager.add({
        id: `shelf-remove-${fragrance.id}-${Date.now()}`,
        title: 'Removed from your Shelf',
        description: fragrance.name,
        timeout: 3200,
      });
    } catch {
      setError('Network error while removing. Please try again.');
      setRemoving(false);
    }
  }

  const footer = (
    <div className="rsheet-foot-row">
      {isEditing ? (
        <button
          type="button"
          className="rsheet-remove-btn"
          onClick={handleRemove}
          disabled={isBusy}
        >
          {removing ? 'Removing…' : 'Remove from Shelf'}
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
        {submitting
          ? 'Saving…'
          : isEditing
            ? 'Save Changes'
            : 'Save to Shelf'}
      </button>
    </div>
  );

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      eyebrow={fragrance.houseName}
      title={fragrance.name}
      description={
        isEditing
          ? 'Update Shelf status, Bottle Format, personal rating, or owner-only note.'
          : 'Pick a status and Bottle Format in two taps to log this Fragrance.'
      }
      footer={footer}
      snapPoints={[0.68, 1]}
      defaultSnapPoint={1}
    >
      <form id={formId} className="rsheet-form" onSubmit={handleSubmit} noValidate>
        {error ? (
          <div className="rsheet-alert" role="alert">
            {error}
          </div>
        ) : null}

        <div className="rsheet-group">
          <span className="rsheet-label">1. Shelf Status</span>
          <div className="rsheet-seg-row" role="group" aria-label="Shelf Status">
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
          <span className="rsheet-label">2. Bottle Format</span>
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
                  className="rsheet-rating-btn tabular"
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
            disabled={isBusy}
            value={privateNote}
            onChange={(event) => setPrivateNote(event.target.value)}
            placeholder={
              loadingNote
                ? 'Loading your private note…'
                : 'Optional — e.g., 2 sprays max for Makati MRT heat'
            }
          />
          <div className="rsheet-note-meta">
            <span>Never shown publicly or sent to Copilot.</span>
            <span className="rsheet-char-count tabular">
              {privateNote.length} / {PRIVATE_NOTE_MAX_LENGTH}
            </span>
          </div>
        </div>
      </form>
    </ResponsiveSheet>
  );
}

export function ShelfEntrySheet(props: ShelfEntrySheetProps) {
  const formKey = props.open
    ? `${props.fragrance.id}:${props.existingEntry?.id ?? 'new'}:${props.existingEntry?.status ?? ''}:${props.existingEntry?.bottleFormat ?? ''}:${props.existingEntry?.personalRating ?? ''}:${props.initialPrivateNoteLoaded ? (props.initialPrivateNote ?? '') : 'fetch'}`
    : `closed:${props.fragrance.id}`;

  return <ShelfEntrySheetInner key={formKey} {...props} />;
}
