'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Check, MagnifyingGlass, Plus, X } from '@phosphor-icons/react';
import { BeliPlinth } from '@/components/ui/BeliPlinth';
import { ChipRow, FilterPill } from '@/components/ui/ChipRow';
import type { DiscoverSpecimen } from '@/db/queries/catalog';
import { validateCollectorHandle } from '@/domain/auth';
import { getFlatTopNotes, type HouseOriginTier } from '@/domain/catalog';
import { formatCollectorHandle, normalizeCollectorHandle } from '@/domain/shelf';

type OnboardingClientProps = {
  initialDisplayName: string;
  catalog: DiscoverSpecimen[];
  nextPath?: string;
};

type OnboardingOriginFilter = 'All' | HouseOriginTier | 'Global';

type HandleStatus =
  | { kind: 'idle' }
  | { kind: 'checking'; normalized: string }
  | { kind: 'available'; normalized: string; message: string }
  | { kind: 'unchecked'; normalized: string; message: string }
  | { kind: 'error'; normalized: string; code: string; message: string };

const ORIGIN_PILLS: readonly { value: OnboardingOriginFilter; label: string }[] = [
  { value: 'All', label: 'All' },
  { value: 'Filipino Artisan', label: 'Filipino Artisan' },
  { value: 'Filipino Inspired-By', label: 'Filipino Inspired-By' },
  { value: 'Middle Eastern', label: 'Middle Eastern' },
  { value: 'Global', label: 'Global' },
];

const GLOBAL_TIERS: ReadonlySet<HouseOriginTier> = new Set<HouseOriginTier>([
  'Global Niche',
  'Global Designer',
  'Mass-Market',
]);

export function OnboardingClient({
  initialDisplayName,
  catalog,
  nextPath = '/collection',
}: OnboardingClientProps) {
  const [handleInput, setHandleInput] = useState('');
  const [handleStatus, setHandleStatus] = useState<HandleStatus>({ kind: 'idle' });
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [location, setLocation] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [originFilter, setOriginFilter] = useState<OnboardingOriginFilter>('All');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleInputRef = useRef<HTMLInputElement>(null);
  const checkSeqRef = useRef(0);

  function handleHandleChange(nextValue: string) {
    setHandleInput(nextValue);
    setFormError(null);

    const raw = nextValue.trim();
    if (!raw) {
      checkSeqRef.current += 1;
      setHandleStatus({ kind: 'idle' });
      return;
    }

    const validation = validateCollectorHandle(raw);
    if (!validation.ok) {
      checkSeqRef.current += 1;
      setHandleStatus({
        kind: 'error',
        normalized: validation.normalized,
        code: validation.code,
        message: validation.message,
      });
      return;
    }

    setHandleStatus({ kind: 'checking', normalized: validation.normalized });
  }

  useEffect(() => {
    const raw = handleInput.trim();
    if (!raw) return;

    const validation = validateCollectorHandle(raw);
    if (!validation.ok) return;

    const seq = checkSeqRef.current + 1;
    checkSeqRef.current = seq;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/handles/check?handle=${encodeURIComponent(validation.normalized)}`,
          { signal: controller.signal, cache: 'no-store' },
        );
        if (!res.ok) {
          if (checkSeqRef.current !== seq) return;
          setHandleStatus({
            kind: 'unchecked',
            normalized: validation.normalized,
            message:
              'Could not verify availability right now. You can still submit and we will check on save.',
          });
          return;
        }
        const data = (await res.json()) as {
          available: boolean;
          normalized: string;
          code: string;
          message: string;
        };
        if (checkSeqRef.current !== seq) return;
        if (data.available) {
          setHandleStatus({
            kind: 'available',
            normalized: data.normalized,
            message: data.message,
          });
        } else {
          setHandleStatus({
            kind: 'error',
            normalized: data.normalized,
            code: data.code,
            message: data.message,
          });
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (checkSeqRef.current !== seq) return;
        setHandleStatus({
          kind: 'unchecked',
          normalized: validation.normalized,
          message:
            'Could not verify availability right now. You can still submit and we will check on save.',
        });
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [handleInput]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((item) => {
      if (originFilter !== 'All') {
        if (originFilter === 'Global') {
          if (!GLOBAL_TIERS.has(item.house.originTier)) return false;
        } else if (item.house.originTier !== originFilter) {
          return false;
        }
      }
      if (!q) return true;
      const haystack = `${item.house.name} ${item.name} ${item.accords.join(' ')} ${getFlatTopNotes(item.notes, 6).join(' ')}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [catalog, originFilter, query]);

  function toggleFragrance(id: string) {
    setFormError(null);
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 20) {
        setFormError('You can pick up to 20 starter Fragrances during onboarding.');
        return prev;
      }
      return [...prev, id];
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const validation = validateCollectorHandle(handleInput);
    if (!validation.ok) {
      setHandleStatus({
        kind: 'error',
        normalized: validation.normalized,
        code: validation.code,
        message: validation.message,
      });
      handleInputRef.current?.focus();
      return;
    }

    if (handleStatus.kind === 'error' && handleStatus.normalized === validation.normalized) {
      handleInputRef.current?.focus();
      return;
    }

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setFormError('Enter a display name for your collection.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handle: validation.normalized,
          displayName: trimmedName,
          location: location.trim() || null,
          starterFragranceIds: selectedIds,
          next: nextPath,
        }),
      });

      const data = (await res.json().catch(() => null)) as {
        code?: string;
        field?: string;
        error?: string;
        redirectTo?: string;
      } | null;

      if (!res.ok) {
        if (data?.field === 'handle') {
          setHandleStatus({
            kind: 'error',
            normalized: validation.normalized,
            code: data.code ?? 'invalid',
            message: data.error ?? 'Choose a different @handle.',
          });
          handleInputRef.current?.focus();
        } else {
          setFormError(data?.error ?? 'Unable to complete setup. Try again in a moment.');
        }
        setSubmitting(false);
        return;
      }

      const redirectTo =
        data?.redirectTo ?? `/${formatCollectorHandle(validation.normalized)}`;
      window.location.assign(redirectTo);
    } catch {
      setFormError('Unable to reach the server. Check your connection and try again.');
      setSubmitting(false);
    }
  }

  const normalizedPreview = normalizeCollectorHandle(handleInput);
  const submitLabel =
    selectedIds.length > 0
      ? normalizedPreview
        ? `Claim ${formatCollectorHandle(normalizedPreview)} with ${selectedIds.length} bottle${selectedIds.length === 1 ? '' : 's'}`
        : `Save ${selectedIds.length} starter bottle${selectedIds.length === 1 ? '' : 's'}`
      : normalizedPreview
        ? `Claim ${formatCollectorHandle(normalizedPreview)} & open Collection`
        : 'Claim @handle & open Collection';

  const handleInvalid = handleStatus.kind === 'error';

  return (
    <div className="onboard-page">
      <section className="onboard-hero">
        <h1 className="onboard-title">Reserve your @handle</h1>
        <p className="onboard-subtitle">
          Pick a unique public link, then optionally choose 3 or more starter fragrances from the
          catalog. You can edit or add bottles anytime from your collection.
        </p>
      </section>

      <form className="onboard-form" onSubmit={handleSubmit} noValidate>
        <section className="onboard-section" aria-labelledby="onboard-identity-heading">
          <div className="onboard-section-head">
            <h2 id="onboard-identity-heading" className="onboard-section-title">
              Collector Identity
            </h2>
            <span className="onboard-section-meta">
              Public link: <strong>/@{normalizedPreview || 'yourhandle'}</strong>
            </span>
          </div>

          <div className="onboard-fields-grid">
            <div className="auth-field onboard-field-full">
              <label htmlFor="onboard-handle" className="auth-label">
                Handle
              </label>
              <div
                className={`handle-input-wrap${handleInvalid ? ' is-error' : handleStatus.kind === 'available' ? ' is-available' : ''}`}
              >
                <span className="handle-prefix" aria-hidden="true">
                  @
                </span>
                <input
                  ref={handleInputRef}
                  id="onboard-handle"
                  name="handle"
                  type="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="username"
                  className="handle-input"
                  value={handleInput}
                  onChange={(event) => handleHandleChange(event.target.value)}
                  placeholder="your.scent"
                  aria-invalid={handleInvalid ? 'true' : undefined}
                  aria-describedby="onboard-handle-feedback"
                  disabled={submitting}
                  required
                />
              </div>

              <div id="onboard-handle-feedback" className="handle-feedback-slot">
                {handleStatus.kind === 'idle' ? (
                  <p className="auth-hint">
                    3–30 lowercase letters, numbers, dots, underscores, or hyphens.
                  </p>
                ) : null}
                {handleStatus.kind === 'checking' ? (
                  <p className="auth-hint" aria-live="polite">
                    Checking availability for {formatCollectorHandle(handleStatus.normalized)}…
                  </p>
                ) : null}
                {handleStatus.kind === 'available' ? (
                  <p className="handle-status is-available" aria-live="polite">
                    <Check size={13} weight="light" aria-hidden="true" />
                    <span>{handleStatus.message}</span>
                  </p>
                ) : null}
                {handleStatus.kind === 'unchecked' ? (
                  <p className="handle-status is-unchecked" aria-live="polite">
                    {handleStatus.message}
                  </p>
                ) : null}
                {handleStatus.kind === 'error' ? (
                  <p className="handle-status is-error" role="alert">
                    {handleStatus.message}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor="onboard-display-name" className="auth-label">
                Display name
              </label>
              <input
                id="onboard-display-name"
                name="displayName"
                type="text"
                autoComplete="name"
                className="auth-input"
                value={displayName}
                onChange={(event) => {
                  setDisplayName(event.target.value);
                  setFormError(null);
                }}
                placeholder="Miko Reyes"
                maxLength={60}
                disabled={submitting}
                required
              />
            </div>

            <div className="auth-field">
              <label htmlFor="onboard-location" className="auth-label">
                Location (optional)
              </label>
              <input
                id="onboard-location"
                name="location"
                type="text"
                autoComplete="address-level2"
                className="auth-input"
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                placeholder="Makati · BGC · Cebu"
                maxLength={60}
                disabled={submitting}
              />
            </div>
          </div>
        </section>

        <section className="onboard-section" aria-labelledby="onboard-picker-heading">
          <div className="onboard-section-head">
            <div>
              <h2 id="onboard-picker-heading" className="onboard-section-title">
                Pick 3 bottles you own
              </h2>
              <p className="onboard-picker-note">
                Selected entries start in your collection as <strong>Owned · Full Bottle</strong>.
              </p>
            </div>
            <span
              className={`onboard-count-pill tabular${selectedIds.length >= 3 ? ' is-ready' : ''}`}
              aria-live="polite"
            >
              {selectedIds.length} selected · 3+ recommended
            </span>
          </div>

          <div className="onboard-filter-bar">
            <div className="search-wrap onboard-search-wrap">
              <span className="search-icon" aria-hidden="true">
                <MagnifyingGlass size={16} weight="light" />
              </span>
              <input
                type="search"
                className="search-input"
                aria-label="Filter starter Fragrances"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search house, name, accord, or note…"
              />
              {query ? (
                <button
                  type="button"
                  className="search-clear"
                  onClick={() => setQuery('')}
                  aria-label="Clear starter search"
                >
                  <X size={14} weight="light" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <ChipRow ariaLabel="Origin filter" className="onboard-origin-chips">
              {ORIGIN_PILLS.map((pill) => (
                <FilterPill
                  key={pill.value}
                  label={pill.label}
                  active={originFilter === pill.value}
                  onClick={() => setOriginFilter(pill.value)}
                />
              ))}
            </ChipRow>
          </div>

          <div className="onboard-grid" role="group" aria-label="Published starter Fragrances">
            {filteredCatalog.length > 0 ? (
              filteredCatalog.map((item) => {
                const isSelected = selectedSet.has(item.id);

                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`onboard-card${isSelected ? ' is-selected' : ''}`}
                    aria-pressed={isSelected}
                    data-starter-slug={item.slug}
                    onClick={() => toggleFragrance(item.id)}
                  >
                    <BeliPlinth
                      name={item.name}
                      houseName={item.house.name}
                      imageUrl={item.imageUrl}
                      imageFraming={item.imageFraming}
                      imageWidePad={item.imageWidePad}
                      imageSoftBg={item.imageSoftBg}
                      accords={item.accords}
                      topNotes={getFlatTopNotes(item.notes, 3)}
                      size="card"
                    />

                    <span className="onboard-pick-indicator" aria-hidden="true">
                      {isSelected ? (
                        <Check size={14} weight="light" />
                      ) : (
                        <Plus size={14} weight="light" />
                      )}
                    </span>

                    <div className="onboard-card-meta">
                      <span className="frag-house">{item.house.name}</span>
                      <span className="frag-name">{item.name}</span>
                      <span className="onboard-card-specs tabular">
                        {item.concentration}
                        {item.priceTier ? ` · ${item.priceTier}` : ''}
                      </span>
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="catalog-empty">
                <p>No fragrances match that search. Clear your filter to browse all.</p>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setQuery('');
                    setOriginFilter('All');
                  }}
                >
                  Show all fragrances
                </button>
              </div>
            )}
          </div>
        </section>

        {formError ? (
          <div className="auth-alert onboard-form-alert" role="alert">
            {formError}
          </div>
        ) : null}

        <div className="onboard-submit-bar">
          <div className="onboard-submit-meta">
            <span className="onboard-submit-count tabular">
              {selectedIds.length} starter bottle{selectedIds.length === 1 ? '' : 's'} selected
            </span>
            <span>
              {selectedIds.length >= 3
                ? 'Ready for Wall, Tray, and Spotlight.'
                : 'Pick 3+ now or start empty and add later.'}
            </span>
          </div>

          <button type="submit" className="btn-primary onboard-submit-btn" disabled={submitting}>
            <span>{submitting ? 'Setting up your collection…' : submitLabel}</span>
            {!submitting ? <ArrowRight size={15} weight="light" aria-hidden="true" /> : null}
          </button>
        </div>
      </form>
    </div>
  );
}
