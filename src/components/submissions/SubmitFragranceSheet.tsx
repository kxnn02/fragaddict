'use client';

import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Combobox } from '@base-ui/react/combobox';
import { Toast } from '@base-ui/react/toast';
import {
  Camera,
  Check,
  MagnifyingGlass,
  Trash,
  X,
} from '@phosphor-icons/react';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import { BRAND } from '@/config/brand';
import type { CatalogAutocompleteItem } from '@/db/queries/catalog';
import {
  CONCENTRATIONS,
  HOUSE_ORIGIN_TIERS,
  PRICE_TIERS,
  PRICE_TIER_BANDS,
  type CatalogStatus,
  type Concentration,
  type HouseOriginTier,
  type PriceTier,
} from '@/domain/catalog';
import { normalizeSearchQuery } from '@/domain/catalog-search';
import {
  BOTTLE_FORMATS,
  SHELF_STATUSES,
  type BottleFormat,
  type PublicShelfEntry,
  type ShelfStatus,
} from '@/domain/shelf';
import {
  CURATED_SUBMISSION_ACCORDS,
  SUBMISSION_DESCRIPTION_MAX_LENGTH,
  SUBMISSION_FRAGRANCE_NAME_MAX_LENGTH,
  SUBMISSION_HOUSE_NAME_MAX_LENGTH,
  SUBMISSION_IMAGE_MAX_BYTES,
  SUBMISSION_MAX_ACCORDS,
  SUBMISSION_MAX_NOTES_PER_TIER,
  defaultCountryForOriginTier,
  isSubmissionImageMimeType,
  parseCommaSeparatedList,
  type PublishedHouseOption,
} from '@/domain/submissions';

export type CatalogSubmissionSuccessPayload = {
  entry: PublicShelfEntry;
  fragrance: {
    id: string;
    slug: string;
    name: string;
    status: CatalogStatus;
    imageUrl: string | null;
  };
  house: {
    id: string;
    slug: string;
    name: string;
    status: CatalogStatus;
  };
  collectorHandle: string;
  shelfUrl: string;
};

export type SubmitFragranceSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialFragranceName?: string;
  onSubmitted: (result: CatalogSubmissionSuccessPayload) => void;
};

const POPULAR_ACCORDS: readonly string[] = [
  'Citrus',
  'Fresh',
  'Aquatic',
  'Woody',
  'Aromatic',
  'Floral',
  'White Floral',
  'Fruity',
  'Tropical Fruity',
  'Gourmand',
  'Vanilla',
  'Amber',
  'Warm Spicy',
  'Smoky',
  'Musky',
  'Powdery',
  'Oud',
  'Petrichor',
].filter((accord) => CURATED_SUBMISSION_ACCORDS.includes(accord));

const DEBOUNCE_MS = 160;

type UploadedPhotoState =
  | { status: 'idle' }
  | { status: 'uploading'; fileName: string; previewUrl: string }
  | { status: 'ready'; fileName: string; objectKey: string; publicUrl: string }
  | { status: 'error'; message: string };

export function SubmitFragranceSheet({
  open,
  onOpenChange,
  initialFragranceName = '',
  onSubmitted,
}: SubmitFragranceSheetProps) {
  const toastManager = Toast.useToastManager();
  const rawId = useId();
  const idPrefix = `submit-frag-${rawId.replace(/:/g, '')}`;
  const formId = `${idPrefix}-form`;

  const sessionSig = open ? `open:${initialFragranceName.trim()}` : 'closed';
  const [prevSessionSig, setPrevSessionSig] = useState(sessionSig);

  const [houseMode, setHouseMode] = useState<'existing' | 'new'>('existing');
  const [houses, setHouses] = useState<PublishedHouseOption[]>([]);
  const [loadingHouses, setLoadingHouses] = useState(open);
  const [housesLoadFailed, setHousesLoadFailed] = useState(false);
  const [housesRetryNonce, setHousesRetryNonce] = useState(0);
  const [selectedHouse, setSelectedHouse] = useState<PublishedHouseOption | null>(null);
  const [houseInputValue, setHouseInputValue] = useState('');

  const [proposedHouseName, setProposedHouseName] = useState('');
  const [proposedHouseOriginTier, setProposedHouseOriginTier] =
    useState<HouseOriginTier>('Filipino Artisan');
  const [proposedHouseCountry, setProposedHouseCountry] = useState('Philippines');

  const [name, setName] = useState(initialFragranceName.trim());
  const [concentration, setConcentration] = useState<Concentration>('EDP');
  const [priceTier, setPriceTier] = useState<PriceTier | null>(null);

  const [inspiredQuery, setInspiredQuery] = useState('');
  const [inspiredResults, setInspiredResults] = useState<CatalogAutocompleteItem[]>([]);
  const [loadingInspired, setLoadingInspired] = useState(false);
  const [selectedInspired, setSelectedInspired] =
    useState<CatalogAutocompleteItem | null>(null);

  const [selectedAccords, setSelectedAccords] = useState<string[]>([]);
  const [topNotesInput, setTopNotesInput] = useState('');
  const [heartNotesInput, setHeartNotesInput] = useState('');
  const [baseNotesInput, setBaseNotesInput] = useState('');
  const [description, setDescription] = useState('');

  const [shelfStatus, setShelfStatus] = useState<ShelfStatus>('Owned');
  const [bottleFormat, setBottleFormat] = useState<BottleFormat>('Full Bottle');

  const [photoState, setPhotoState] = useState<UploadedPhotoState>({ status: 'idle' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewBlobUrlRef = useRef<string | null>(null);
  const photoUploadAbortRef = useRef<AbortController | null>(null);
  const photoUploadSeqRef = useRef(0);
  const inspiredDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inspiredAbortRef = useRef<AbortController | null>(null);
  const inspiredSeqRef = useRef(0);

  if (prevSessionSig !== sessionSig) {
    setPrevSessionSig(sessionSig);
    if (open) {
      setHouseMode('existing');
      setSelectedHouse(null);
      setHouseInputValue('');
      setProposedHouseName('');
      setProposedHouseOriginTier('Filipino Artisan');
      setProposedHouseCountry('Philippines');
      setName(initialFragranceName.trim());
      setConcentration('EDP');
      setPriceTier(null);
      setInspiredQuery('');
      setInspiredResults([]);
      setLoadingInspired(false);
      setSelectedInspired(null);
      setSelectedAccords([]);
      setTopNotesInput('');
      setHeartNotesInput('');
      setBaseNotesInput('');
      setDescription('');
      setShelfStatus('Owned');
      setBottleFormat('Full Bottle');
      setPhotoState({ status: 'idle' });
      setSubmitting(false);
      setError(null);
      if (houses.length === 0) {
        setLoadingHouses(true);
        setHousesLoadFailed(false);
      }
    }
  }

  // Abort in-flight photo uploads and revoke temporary preview URL on close.
  useEffect(() => {
    if (!open) {
      photoUploadSeqRef.current += 1;
      if (photoUploadAbortRef.current) {
        photoUploadAbortRef.current.abort();
        photoUploadAbortRef.current = null;
      }
      if (previewBlobUrlRef.current) {
        URL.revokeObjectURL(previewBlobUrlRef.current);
        previewBlobUrlRef.current = null;
      }
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (photoUploadAbortRef.current) {
        photoUploadAbortRef.current.abort();
      }
      if (previewBlobUrlRef.current) {
        URL.revokeObjectURL(previewBlobUrlRef.current);
        previewBlobUrlRef.current = null;
      }
      if (inspiredDebounceRef.current) {
        clearTimeout(inspiredDebounceRef.current);
      }
      if (inspiredAbortRef.current) {
        inspiredAbortRef.current.abort();
      }
    };
  }, []);

  // Lazily fetch published Houses when the sheet opens.
  useEffect(() => {
    if (!open || houses.length > 0) return;

    const controller = new AbortController();
    let cancelled = false;

    fetch('/api/catalog/houses', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load Houses.');
        return (await res.json()) as { houses?: PublishedHouseOption[] };
      })
      .then((data) => {
        if (cancelled) return;
        setHouses(Array.isArray(data.houses) ? data.houses : []);
        setLoadingHouses(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setHousesLoadFailed(true);
        setLoadingHouses(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [open, houses.length, housesRetryNonce]);

  function scheduleInspiredSearch(rawInput: string) {
    if (inspiredDebounceRef.current) {
      clearTimeout(inspiredDebounceRef.current);
      inspiredDebounceRef.current = null;
    }
    if (inspiredAbortRef.current) {
      inspiredAbortRef.current.abort();
      inspiredAbortRef.current = null;
    }
    inspiredSeqRef.current += 1;

    const trimmed = normalizeSearchQuery(rawInput);
    if (!trimmed) {
      setInspiredResults([]);
      setLoadingInspired(false);
      return;
    }

    const seq = inspiredSeqRef.current;
    setLoadingInspired(true);

    inspiredDebounceRef.current = setTimeout(async () => {
      const controller = new AbortController();
      inspiredAbortRef.current = controller;
      try {
        const res = await fetch(
          `/api/catalog/search?q=${encodeURIComponent(trimmed)}&limit=8`,
          { signal: controller.signal },
        );
        if (!res.ok) throw new Error('Search failed');
        const data = (await res.json()) as { items?: CatalogAutocompleteItem[] };
        if (seq !== inspiredSeqRef.current) return;
        setInspiredResults(Array.isArray(data.items) ? data.items : []);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (seq !== inspiredSeqRef.current) return;
        setInspiredResults([]);
      } finally {
        if (seq === inspiredSeqRef.current) {
          setLoadingInspired(false);
        }
      }
    }, DEBOUNCE_MS);
  }

  function toggleAccord(accord: string) {
    setSelectedAccords((prev) => {
      if (prev.includes(accord)) {
        return prev.filter((item) => item !== accord);
      }
      if (prev.length >= SUBMISSION_MAX_ACCORDS) {
        return prev;
      }
      return [...prev, accord];
    });
  }

  async function handlePhotoSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!isSubmissionImageMimeType(file.type)) {
      setPhotoState({
        status: 'error',
        message: 'Upload a JPG, PNG, or WebP bottle photo.',
      });
      event.target.value = '';
      return;
    }

    if (file.size < 1 || file.size > SUBMISSION_IMAGE_MAX_BYTES) {
      setPhotoState({
        status: 'error',
        message: 'Bottle photo must be 5 MB or smaller.',
      });
      event.target.value = '';
      return;
    }

    if (photoUploadAbortRef.current) {
      photoUploadAbortRef.current.abort();
      photoUploadAbortRef.current = null;
    }
    photoUploadSeqRef.current += 1;
    const uploadSeq = photoUploadSeqRef.current;
    const controller = new AbortController();
    photoUploadAbortRef.current = controller;

    if (previewBlobUrlRef.current) {
      URL.revokeObjectURL(previewBlobUrlRef.current);
      previewBlobUrlRef.current = null;
    }

    const previewUrl = URL.createObjectURL(file);
    previewBlobUrlRef.current = previewUrl;
    setPhotoState({
      status: 'uploading',
      fileName: file.name,
      previewUrl,
    });
    setError(null);

    try {
      const presignRes = await fetch('/api/uploads/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contentType: file.type,
          byteSize: file.size,
          filename: file.name,
        }),
      });

      const presignData = (await presignRes.json().catch(() => null)) as {
        uploadUrl?: string;
        objectKey?: string;
        publicUrl?: string;
        headers?: Record<string, string>;
        error?: string;
      } | null;

      if (uploadSeq !== photoUploadSeqRef.current) return;

      if (!presignRes.ok || !presignData?.uploadUrl || !presignData.objectKey || !presignData.publicUrl) {
        setPhotoState({
          status: 'error',
          message:
            presignData?.error ?? 'Unable to prepare bottle photo upload right now.',
        });
        return;
      }

      const uploadRes = await fetch(presignData.uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': file.type,
        },
        signal: controller.signal,
        body: file,
      });

      if (uploadSeq !== photoUploadSeqRef.current) return;

      if (!uploadRes.ok) {
        const errJson = (await uploadRes.json().catch(() => null)) as { error?: string } | null;
        setPhotoState({
          status: 'error',
          message:
            errJson?.error ?? 'Photo upload failed validation. Try another JPG, PNG, or WebP image.',
        });
        return;
      }

      if (previewBlobUrlRef.current) {
        URL.revokeObjectURL(previewBlobUrlRef.current);
        previewBlobUrlRef.current = null;
      }

      setPhotoState({
        status: 'ready',
        fileName: file.name,
        objectKey: presignData.objectKey,
        publicUrl: presignData.publicUrl,
      });
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (uploadSeq !== photoUploadSeqRef.current) return;
      setPhotoState({
        status: 'error',
        message: 'Network error while uploading bottle photo. Please try again.',
      });
    } finally {
      if (photoUploadAbortRef.current === controller) {
        photoUploadAbortRef.current = null;
      }
      event.target.value = '';
    }
  }

  function handleClearPhoto() {
    photoUploadSeqRef.current += 1;
    if (photoUploadAbortRef.current) {
      photoUploadAbortRef.current.abort();
      photoUploadAbortRef.current = null;
    }
    if (previewBlobUrlRef.current) {
      URL.revokeObjectURL(previewBlobUrlRef.current);
      previewBlobUrlRef.current = null;
    }
    setPhotoState({ status: 'idle' });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  const isUploading = photoState.status === 'uploading';
  const submitDisabled =
    submitting ||
    isUploading ||
    (houseMode === 'existing' && housesLoadFailed && houses.length === 0);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitDisabled) return;

    setError(null);

    if (houseMode === 'existing' && !selectedHouse) {
      setError('Select an existing House or switch to Propose New House.');
      return;
    }
    if (houseMode === 'new' && proposedHouseName.trim().length < 2) {
      setError('Enter a proposed House name (at least 2 characters).');
      return;
    }
    if (name.trim().length < 2) {
      setError('Enter a Fragrance name (at least 2 characters).');
      return;
    }
    if (inspiredQuery.trim().length > 0 && !selectedInspired) {
      setError(
        'Select a published Fragrance from the Inspired-By list, or clear the field.',
      );
      return;
    }
    if (photoState.status === 'error') {
      setError(
        'Bottle photo upload failed. Try uploading again, or clear the photo to submit without one.',
      );
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch('/api/catalog/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          houseMode,
          houseId: houseMode === 'existing' ? selectedHouse?.id ?? null : null,
          proposedHouseName: houseMode === 'new' ? proposedHouseName.trim() : null,
          proposedHouseOriginTier:
            houseMode === 'new' ? proposedHouseOriginTier : null,
          proposedHouseCountry:
            houseMode === 'new' ? proposedHouseCountry.trim() || null : null,
          name: name.trim(),
          concentration,
          priceTier,
          inspiredByFragranceId: selectedInspired?.id ?? null,
          accords: selectedAccords,
          notes: {
            top: parseCommaSeparatedList(topNotesInput, SUBMISSION_MAX_NOTES_PER_TIER),
            heart: parseCommaSeparatedList(heartNotesInput, SUBMISSION_MAX_NOTES_PER_TIER),
            base: parseCommaSeparatedList(baseNotesInput, SUBMISSION_MAX_NOTES_PER_TIER),
          },
          description: description.trim() || null,
          imageKey: photoState.status === 'ready' ? photoState.objectKey : null,
          shelfStatus,
          bottleFormat,
        }),
      });

      const payload = (await response.json().catch(() => null)) as
        | (CatalogSubmissionSuccessPayload & { error?: string })
        | null;

      if (!response.ok || !payload?.entry) {
        setError(
          payload?.error ?? 'Unable to submit this Fragrance right now. Please try again.',
        );
        setSubmitting(false);
        return;
      }

      onSubmitted(payload);
      onOpenChange(false);
      toastManager.add({
        id: `catalog-submission-${payload.fragrance.id}`,
        title: 'Submitted as Pending',
        description: `${payload.house.name} ${payload.fragrance.name} added to your Shelf while awaiting moderation.`,
        timeout: 4200,
      });
    } catch {
      setError('Network error while submitting. Please try again.');
      setSubmitting(false);
    }
  }

  const footer = (
    <div className="rsheet-foot-row">
      <button
        type="button"
        className="btn-secondary"
        onClick={() => onOpenChange(false)}
        disabled={submitting}
      >
        Cancel
      </button>
      <button
        type="submit"
        form={formId}
        className="btn-primary rsheet-submit-btn"
        disabled={submitDisabled}
      >
        {isUploading
          ? 'Uploading photo…'
          : submitting
            ? 'Submitting…'
            : 'Submit & Add to Shelf'}
      </button>
    </div>
  );

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Submit Missing Fragrance"
      description="Appears immediately on your own Shelf as Pending while staying hidden publicly until moderation."
      footer={footer}
      snapPoints={[0.78, 1]}
      defaultSnapPoint={1}
      maxWidth="md"
    >
      <form id={formId} className="rsheet-form" onSubmit={handleSubmit} noValidate>
        {error ? (
          <div className="rsheet-alert" role="alert">
            <span>{error}</span>
          </div>
        ) : null}

        {/* 1. House (Existing or Proposed New) */}
        <div className="rsheet-group">
          <span className="rsheet-label">1. House</span>
          <div className="rsheet-pill-row is-two" role="group" aria-label="House source">
            <button
              type="button"
              className="rsheet-seg-btn"
              aria-pressed={houseMode === 'existing'}
              disabled={submitting}
              onClick={() => setHouseMode('existing')}
            >
              Existing House
            </button>
            <button
              type="button"
              className="rsheet-seg-btn"
              aria-pressed={houseMode === 'new'}
              disabled={submitting}
              onClick={() => setHouseMode('new')}
            >
              Propose New House
            </button>
          </div>

          {houseMode === 'existing' ? (
            <div className="rsheet-subgroup">
              {housesLoadFailed ? (
                <div className="rsheet-alert" role="alert">
                  <div className="rsheet-alert-row">
                    <span>Could not load published Houses.</span>
                    <button
                      type="button"
                      className="rsheet-retry-btn"
                      onClick={() => {
                        setLoadingHouses(true);
                        setHousesLoadFailed(false);
                        setHousesRetryNonce((n) => n + 1);
                      }}
                    >
                      Retry
                    </button>
                  </div>
                </div>
              ) : (
                <Combobox.Root<PublishedHouseOption>
                  items={houses}
                  value={selectedHouse}
                  onValueChange={(next) => {
                    setSelectedHouse(next ?? null);
                    if (next) setHouseInputValue(next.name);
                  }}
                  inputValue={houseInputValue}
                  onInputValueChange={(nextValue, details) => {
                    setHouseInputValue(nextValue);
                    if (details.reason === 'input-change' && selectedHouse && nextValue !== selectedHouse.name) {
                      setSelectedHouse(null);
                    }
                  }}
                  itemToStringLabel={(house) => house.name}
                  isItemEqualToValue={(a, b) => a.id === b.id}
                >
                  <div className="rsheet-combobox-wrap">
                    <span className="rsheet-combobox-icon" aria-hidden="true">
                      <MagnifyingGlass size={15} weight="light" />
                    </span>
                    <Combobox.Input
                      id={`${idPrefix}-house-combo`}
                      className="rsheet-input is-combobox"
                      aria-label="Search existing House"
                      placeholder={
                        loadingHouses
                          ? 'Loading published Houses…'
                          : 'Search published House (e.g., Wren Atelier, Lattafa)…'
                      }
                      disabled={submitting || loadingHouses}
                    />
                    {selectedHouse || houseInputValue ? (
                      <Combobox.Clear
                        className="rsheet-combobox-clear"
                        aria-label="Clear House selection"
                        onClick={() => {
                          setSelectedHouse(null);
                          setHouseInputValue('');
                        }}
                      >
                        <X size={13} weight="light" />
                      </Combobox.Clear>
                    ) : null}
                  </div>
                  <Combobox.Portal>
                    <Combobox.Positioner
                      className="rsheet-combobox-positioner"
                      sideOffset={6}
                      align="start"
                    >
                      <Combobox.Popup className="rsheet-combobox-popup">
                        <Combobox.Empty className="rsheet-combobox-empty">
                          No published House matches. Switch to “Propose New House” above.
                        </Combobox.Empty>
                        <Combobox.List className="rsheet-combobox-list">
                          {(house: PublishedHouseOption) => (
                            <Combobox.Item
                              key={house.id}
                              value={house}
                              className="rsheet-combobox-item"
                            >
                              <div className="rsheet-combobox-item-copy">
                                <span className="rsheet-combobox-item-title">
                                  {house.name}
                                </span>
                                <span className="rsheet-combobox-item-meta">
                                  {house.originTier} · {house.country}
                                </span>
                              </div>
                              <Combobox.ItemIndicator className="rsheet-combobox-check">
                                <Check size={13} weight="light" />
                              </Combobox.ItemIndicator>
                            </Combobox.Item>
                          )}
                        </Combobox.List>
                      </Combobox.Popup>
                    </Combobox.Positioner>
                  </Combobox.Portal>
                </Combobox.Root>
              )}
            </div>
          ) : (
            <div className="rsheet-subgroup">
              <label htmlFor={`${idPrefix}-proposed-house`} className="rsheet-sublabel">
                Proposed House Name
              </label>
              <input
                id={`${idPrefix}-proposed-house`}
                type="text"
                className="rsheet-input"
                maxLength={SUBMISSION_HOUSE_NAME_MAX_LENGTH}
                value={proposedHouseName}
                onChange={(e) => setProposedHouseName(e.target.value)}
                placeholder="e.g., Atelier Intramuros or Scentiments PH"
                disabled={submitting}
              />

              <span className="rsheet-sublabel">Origin Classification</span>
              <div
                className="rsheet-chip-grid"
                role="group"
                aria-label="Proposed House Origin Tier"
              >
                {HOUSE_ORIGIN_TIERS.map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    className="rsheet-chip-btn"
                    aria-pressed={proposedHouseOriginTier === tier}
                    disabled={submitting}
                    onClick={() => {
                      setProposedHouseOriginTier(tier);
                      setProposedHouseCountry(defaultCountryForOriginTier(tier));
                    }}
                  >
                    {tier}
                  </button>
                ))}
              </div>

              <label htmlFor={`${idPrefix}-proposed-country`} className="rsheet-sublabel">
                Country (Optional)
              </label>
              <input
                id={`${idPrefix}-proposed-country`}
                type="text"
                className="rsheet-input"
                maxLength={60}
                value={proposedHouseCountry}
                onChange={(e) => setProposedHouseCountry(e.target.value)}
                placeholder="e.g., Philippines"
                disabled={submitting}
              />
            </div>
          )}
        </div>

        {/* 2. Fragrance Name */}
        <div className="rsheet-group">
          <label htmlFor={`${idPrefix}-name`} className="rsheet-label">
            2. Fragrance Name
          </label>
          <input
            id={`${idPrefix}-name`}
            type="text"
            className="rsheet-input"
            maxLength={SUBMISSION_FRAGRANCE_NAME_MAX_LENGTH}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Sampaguita Dusk or Club de Nuit Precieux"
            disabled={submitting}
            required
          />
        </div>

        {/* 3. Concentration */}
        <div className="rsheet-group">
          <span className="rsheet-label">3. Concentration</span>
          <div
            className="rsheet-preset-row"
            role="group"
            aria-label="Fragrance Concentration"
          >
            {CONCENTRATIONS.map((option) => (
              <button
                key={option}
                type="button"
                className="rsheet-seg-btn"
                aria-pressed={concentration === option}
                disabled={submitting}
                onClick={() => setConcentration(option)}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        {/* 4. Optional PHP Price Tier */}
        <div className="rsheet-group">
          <div className="rsheet-label-row">
            <span className="rsheet-label">PHP Price Tier (Optional)</span>
            {priceTier ? (
              <button
                type="button"
                className="rsheet-clear-link"
                onClick={() => setPriceTier(null)}
                disabled={submitting}
              >
                Clear
              </button>
            ) : null}
          </div>
          <div
            className="rsheet-pill-row is-four"
            role="group"
            aria-label="Optional PHP Price Tier"
          >
            {PRICE_TIERS.map((tier) => (
              <button
                key={tier}
                type="button"
                className="rsheet-seg-btn tabular"
                aria-pressed={priceTier === tier}
                title={PRICE_TIER_BANDS[tier]}
                disabled={submitting}
                onClick={() => setPriceTier(priceTier === tier ? null : tier)}
              >
                <span>{tier}</span>
              </button>
            ))}
          </div>
          <span className="rsheet-hint">
            {priceTier
              ? `${priceTier} (${PRICE_TIER_BANDS[priceTier]}) · informational filter band only`
              : 'Optional approximate retail band — leave unselected if unsure.'}
          </span>
        </div>

        {/* 5. Optional Inspired-By Link target (Base UI Combobox) */}
        <div className="rsheet-group">
          <div className="rsheet-label-row">
            <label htmlFor={`${idPrefix}-inspired-combo`} className="rsheet-label">
              Inspired-By Link Target (Optional)
            </label>
            {selectedInspired ? (
              <button
                type="button"
                className="rsheet-clear-link"
                onClick={() => {
                  setSelectedInspired(null);
                  setInspiredQuery('');
                  setInspiredResults([]);
                }}
                disabled={submitting}
              >
                Clear
              </button>
            ) : null}
          </div>

          <Combobox.Root<CatalogAutocompleteItem>
            items={inspiredResults}
            value={selectedInspired}
            onValueChange={(next) => {
              setSelectedInspired(next ?? null);
              if (next) {
                setInspiredQuery(`${next.houseName} — ${next.name}`);
              }
            }}
            inputValue={inspiredQuery}
            onInputValueChange={(nextValue, details) => {
              setInspiredQuery(nextValue);
              if (details.reason === 'input-change') {
                if (selectedInspired) setSelectedInspired(null);
                scheduleInspiredSearch(nextValue);
              }
            }}
            filter={null}
            itemToStringLabel={(item) => `${item.houseName} — ${item.name}`}
            isItemEqualToValue={(a, b) => a.id === b.id}
          >
            <div className="rsheet-combobox-wrap">
              <span className="rsheet-combobox-icon" aria-hidden="true">
                <MagnifyingGlass size={15} weight="light" />
              </span>
              <Combobox.Input
                id={`${idPrefix}-inspired-combo`}
                className="rsheet-input is-combobox"
                aria-label="Inspired-By Link target Fragrance"
                placeholder="Search original Fragrance (e.g., Creed Aventus, Baccarat Rouge)…"
                disabled={submitting}
              />
              {selectedInspired || inspiredQuery ? (
                <Combobox.Clear
                  className="rsheet-combobox-clear"
                  aria-label="Clear Inspired-By target"
                  onClick={() => {
                    setSelectedInspired(null);
                    setInspiredQuery('');
                    setInspiredResults([]);
                  }}
                >
                  <X size={13} weight="light" />
                </Combobox.Clear>
              ) : null}
            </div>
            <Combobox.Portal>
              <Combobox.Positioner
                className="rsheet-combobox-positioner"
                sideOffset={6}
                align="start"
              >
                <Combobox.Popup className="rsheet-combobox-popup">
                  <Combobox.Empty className="rsheet-combobox-empty">
                    {loadingInspired
                      ? 'Searching published Fragrances…'
                      : inspiredQuery.trim().length > 0
                        ? `No published Fragrances matching “${inspiredQuery.trim()}”.`
                        : 'Type to search published catalog Fragrances.'}
                  </Combobox.Empty>
                  <Combobox.List className="rsheet-combobox-list">
                    {(item: CatalogAutocompleteItem) => (
                      <Combobox.Item
                        key={item.id}
                        value={item}
                        className="rsheet-combobox-item"
                      >
                        <div className="rsheet-combobox-item-copy">
                          <span className="rsheet-combobox-item-title">
                            {item.houseName} — {item.name}
                          </span>
                          <span className="rsheet-combobox-item-meta tabular">
                            {item.concentration}
                            {item.priceTier ? ` · ${item.priceTier}` : ''}
                          </span>
                        </div>
                        <Combobox.ItemIndicator className="rsheet-combobox-check">
                          <Check size={13} weight="light" />
                        </Combobox.ItemIndicator>
                      </Combobox.Item>
                    )}
                  </Combobox.List>
                </Combobox.Popup>
              </Combobox.Positioner>
            </Combobox.Portal>
          </Combobox.Root>

          {selectedInspired ? (
            <div className="rsheet-selected-pill" data-inspired-selected={selectedInspired.slug}>
              <span>
                Inspired by <strong>{selectedInspired.houseName} {selectedInspired.name}</strong>
              </span>
            </div>
          ) : null}
        </div>

        {/* 6. Optional Bottle Photo Upload (Cloudflare R2 Presigned PUT) */}
        <div className="rsheet-group">
          <div className="rsheet-label-row">
            <label htmlFor={`${idPrefix}-photo`} className="rsheet-label">
              Bottle Photo (Optional)
            </label>
            <span className="rsheet-hint">JPG, PNG, or WebP · max 5 MB</span>
          </div>

          <input
            ref={fileInputRef}
            id={`${idPrefix}-photo`}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={submitting || isUploading}
            onChange={handlePhotoSelected}
          />

          {photoState.status === 'idle' || photoState.status === 'error' ? (
            <div className="rsheet-upload-dropzone">
              <button
                type="button"
                className="btn-secondary rsheet-upload-btn"
                onClick={() => fileInputRef.current?.click()}
                disabled={submitting}
              >
                <Camera size={15} weight="light" aria-hidden="true" />
                <span>Choose bottle photo</span>
              </button>
              <span className="rsheet-hint">
                Uploaded directly to {BRAND.name} storage — no external URLs. Without a photo, a
                typographic archival box is rendered automatically.
              </span>
            </div>
          ) : (
            <div className="rsheet-upload-preview" data-upload-status={photoState.status}>
              <div className="rsheet-upload-thumb">
                <img
                  src={
                    photoState.status === 'ready'
                      ? photoState.publicUrl
                      : photoState.previewUrl
                  }
                  alt="Uploaded bottle preview"
                />
              </div>
              <div className="rsheet-upload-meta">
                <span className="rsheet-upload-filename">{photoState.fileName}</span>
                <span className="rsheet-upload-status">
                  {photoState.status === 'uploading'
                    ? 'Uploading via presigned storage…'
                    : 'Validated & uploaded · ready to attach'}
                </span>
              </div>
              <button
                type="button"
                className="rsheet-upload-remove"
                aria-label="Remove uploaded bottle photo"
                onClick={handleClearPhoto}
                disabled={submitting || isUploading}
              >
                <Trash size={14} weight="light" aria-hidden="true" />
              </button>
            </div>
          )}

          {photoState.status === 'error' ? (
            <div className="rsheet-alert" role="alert">
              <span>{photoState.message}</span>
            </div>
          ) : null}
        </div>

        {/* 7. Optional Accords & Notes */}
        <div className="rsheet-group">
          <div className="rsheet-label-row">
            <span className="rsheet-label">Accords (Optional)</span>
            <span className="rsheet-hint tabular">
              {selectedAccords.length} / {SUBMISSION_MAX_ACCORDS}
            </span>
          </div>
          <div className="rsheet-chip-grid" role="group" aria-label="Fragrance accords">
            {POPULAR_ACCORDS.map((accord) => {
              const active = selectedAccords.includes(accord);
              const disabled =
                submitting || (!active && selectedAccords.length >= SUBMISSION_MAX_ACCORDS);
              return (
                <button
                  key={accord}
                  type="button"
                  className="rsheet-chip-btn"
                  aria-pressed={active}
                  disabled={disabled}
                  onClick={() => toggleAccord(accord)}
                >
                  {accord}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rsheet-group">
          <span className="rsheet-label">Notes &amp; Short Description (Optional)</span>
          <div className="rsheet-notes-stack">
            <input
              type="text"
              className="rsheet-input"
              aria-label="Top notes"
              value={topNotesInput}
              onChange={(e) => setTopNotesInput(e.target.value)}
              placeholder="Top notes (comma-separated, e.g., Calamansi, Bergamot)"
              disabled={submitting}
            />
            <input
              type="text"
              className="rsheet-input"
              aria-label="Heart notes"
              value={heartNotesInput}
              onChange={(e) => setHeartNotesInput(e.target.value)}
              placeholder="Heart notes (e.g., Sampaguita, Tea)"
              disabled={submitting}
            />
            <input
              type="text"
              className="rsheet-input"
              aria-label="Base notes"
              value={baseNotesInput}
              onChange={(e) => setBaseNotesInput(e.target.value)}
              placeholder="Base notes (e.g., Vetiver, White Musk)"
              disabled={submitting}
            />
            <textarea
              className="rsheet-textarea"
              rows={2}
              aria-label="Short Fragrance description"
              maxLength={SUBMISSION_DESCRIPTION_MAX_LENGTH}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional short olfactory overview or PH release note…"
              disabled={submitting}
            />
          </div>
        </div>

        {/* 8. Instant Pending Shelf Entry placement */}
        <div className="rsheet-group">
          <span className="rsheet-label">Add to Your Shelf As</span>
          <div className="rsheet-seg-row" role="group" aria-label="Initial Shelf Status">
            {SHELF_STATUSES.map((option) => (
              <button
                key={option}
                type="button"
                className="rsheet-seg-btn"
                aria-pressed={shelfStatus === option}
                disabled={submitting}
                onClick={() => setShelfStatus(option)}
              >
                {option}
              </button>
            ))}
          </div>
          <div className="rsheet-seg-row" role="group" aria-label="Initial Bottle Format">
            {BOTTLE_FORMATS.map((option) => (
              <button
                key={option}
                type="button"
                className="rsheet-seg-btn"
                aria-pressed={bottleFormat === option}
                disabled={submitting}
                onClick={() => setBottleFormat(option)}
              >
                {option}
              </button>
            ))}
          </div>
        </div>
      </form>
    </ResponsiveSheet>
  );
}
