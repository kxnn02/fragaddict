'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Books,
  CaretDown,
  ChatCircleText,
  CheckCircle,
  MagnifyingGlass,
  SlidersHorizontal,
  Sparkle,
  SunHorizon,
  WarningCircle,
} from '@phosphor-icons/react';
import {
  CatalogShelfQuickAddProvider,
  QuickShelfButton,
} from '@/components/shelf/CatalogShelfQuickAdd';
import { resolveViewerAuthRedirect } from '@/components/shelf/LazyShelfEntrySheet';
import { BeliPlinth } from '@/components/ui/BeliPlinth';
import { ScoreRing } from '@/components/ui/ScoreRing';
import type { DiscoverSpecimen } from '@/db/queries/catalog';
import {
  PRICE_TIERS,
  PRICE_TIER_LEGEND_TEXT,
  WEAR_CONTEXTS,
  type LongevityBand,
  type PriceTier,
  type ProjectionBand,
  type WearContext,
} from '@/domain/catalog';
import {
  COPILOT_DRAFT_STORAGE_KEY,
  COPILOT_STARTER_PROMPTS,
  PH_WEATHER_OPTIONS,
  parseCopilotDraftFromStorage,
  serializeCopilotDraftForStorage,
  serializeCopilotDraftToPath,
  type CopilotFinderMode,
  type CopilotQuotaSnapshot,
  type CopilotVibeDraft,
  type HybridRetrievalMetrics,
  type PhWeatherOption,
} from '@/domain/copilot';
import type {
  OwnedShelfBreakdown,
  PublicShelfEntry,
  ViewerShelfAuthState,
  ViewerShelfEntryBadge,
} from '@/domain/shelf';

export type CopilotActiveTab = 'vibe-dupe' | 'shelf-audit' | 'what-to-wear';

type HydratedVibeRecommendation = {
  fragrance: DiscoverSpecimen;
  matchLabel: string;
  reason: string;
  wearTip: string;
  reviewCount: number;
  avgRating: number | null;
  topWearContexts: WearContext[];
  topLongevity: LongevityBand | null;
  topProjection: ProjectionBand | null;
  metrics: HybridRetrievalMetrics;
};

type VibeDupeApiSuccess =
  | {
      kind: 'grounded';
      summary: string;
      recommendations: HydratedVibeRecommendation[];
      recRequestHref: string;
      quota: CopilotQuotaSnapshot;
      retrievalMeta: {
        totalPublishedIndexed: number;
        candidateCount: number;
        provider?: string;
      };
    }
  | {
      kind: 'sparse';
      summary: string;
      recommendations: [];
      recRequestHref: string;
      quota: CopilotQuotaSnapshot;
      retrievalMeta: {
        totalPublishedIndexed: number;
        candidateCount: number;
      };
    };

type ShelfAuditApiSuccess =
  | {
      kind: 'grounded';
      cached: boolean;
      shelfHash: string;
      breakdown: OwnedShelfBreakdown;
      summary: string;
      gapHighlights: string[];
      recommendations: Array<{
        fragrance: DiscoverSpecimen;
        gapAddressed: string;
        reason: string;
        wearTip: string;
      }>;
      quota: CopilotQuotaSnapshot;
      provider?: string;
    }
  | {
      kind: 'empty_shelf' | 'catalog_complete';
      cached: false;
      shelfHash: string;
      breakdown: OwnedShelfBreakdown;
      quota: CopilotQuotaSnapshot;
      message: string;
    };

type WhatToWearApiSuccess =
  | {
      kind: 'grounded';
      summary: string;
      primaryPick: {
        entry: PublicShelfEntry;
        reason: string;
        sprayGuide: string;
      };
      runnerUp: {
        entry: PublicShelfEntry;
        reason: string;
      } | null;
      quota: CopilotQuotaSnapshot;
      provider?: string;
    }
  | {
      kind: 'empty_shelf';
      quota: CopilotQuotaSnapshot;
      message: string;
    };

type CopilotClientProps = {
  viewerAuth: ViewerShelfAuthState;
  initialQuota: CopilotQuotaSnapshot;
  initialShelfEntries: ViewerShelfEntryBadge[];
  initialOwnedBreakdown: OwnedShelfBreakdown;
  initialTab?: CopilotActiveTab;
  initialDraft?: CopilotVibeDraft | null;
};

export function CopilotClient({
  viewerAuth,
  initialQuota,
  initialShelfEntries,
  initialOwnedBreakdown,
  initialTab = 'vibe-dupe',
  initialDraft = null,
}: CopilotClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<CopilotActiveTab>(initialTab);
  const [quota, setQuota] = useState<CopilotQuotaSnapshot>(initialQuota);

  // Vibe / Dupe Finder state
  const [mode, setMode] = useState<CopilotFinderMode>(initialDraft?.mode ?? 'vibe');
  const [prompt, setPrompt] = useState(initialDraft?.prompt ?? '');
  const [wearContext, setWearContext] = useState<WearContext | null>(
    initialDraft?.wearContext ?? null,
  );
  const [priceTier, setPriceTier] = useState<PriceTier | null>(
    initialDraft?.priceTier ?? null,
  );
  const [filtersOpen, setFiltersOpen] = useState(
    Boolean(initialDraft?.wearContext || initialDraft?.priceTier),
  );
  const [vibeLoading, setVibeLoading] = useState(false);
  const [vibeResult, setVibeResult] = useState<VibeDupeApiSuccess | null>(null);
  const activeFilterCount = (wearContext ? 1 : 0) + (priceTier ? 1 : 0);

  // Shelf Audit state
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditResult, setAuditResult] = useState<ShelfAuditApiSuccess | null>(null);

  // What to Wear Today state
  const [wearPickContext, setWearPickContext] =
    useState<WearContext>('Commute / Heat');
  const [wearPickWeather, setWearPickWeather] =
    useState<PhWeatherOption>('Hot & Humid');
  const [wearPickNote, setWearPickNote] = useState('');
  const [wearLoading, setWearLoading] = useState(false);
  const [wearResult, setWearResult] = useState<WhatToWearApiSuccess | null>(null);

  const [errorState, setErrorState] = useState<{
    code?: string;
    message: string;
    recRequestHref?: string;
  } | null>(null);

  const isQuotaExhausted = viewerAuth.kind === 'collector' && quota.remaining <= 0;
  const activeBreakdown =
    auditResult && 'breakdown' in auditResult
      ? auditResult.breakdown
      : initialOwnedBreakdown;

  useEffect(() => {
    let cancelled = false;
    let storedDraft: CopilotVibeDraft | null = null;
    try {
      const storedRaw = window.sessionStorage.getItem(COPILOT_DRAFT_STORAGE_KEY);
      storedDraft = parseCopilotDraftFromStorage(storedRaw);
    } catch {
      // Ignore storage access errors (e.g. restricted private browsing)
      return;
    }

    if (!storedDraft) {
      return;
    }

    const draftToApply = storedDraft;
    queueMicrotask(() => {
      if (cancelled) return;
      if (viewerAuth.kind === 'collector') {
        try {
          window.sessionStorage.removeItem(COPILOT_DRAFT_STORAGE_KEY);
        } catch {
          // Ignore storage access errors
        }
      }
      if (!initialDraft) {
        setMode(draftToApply.mode);
        setPrompt(draftToApply.prompt);
        setWearContext(draftToApply.wearContext);
        setPriceTier(draftToApply.priceTier);
        if (draftToApply.wearContext || draftToApply.priceTier) {
          setFiltersOpen(true);
        }
      } else if (
        draftToApply.prompt.length > initialDraft.prompt.length &&
        draftToApply.prompt.trim().startsWith(initialDraft.prompt.trim())
      ) {
        setPrompt(draftToApply.prompt);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [initialDraft, viewerAuth.kind]);

  function persistDraftAndBuildReturnPath(): string {
    const draft: CopilotVibeDraft = {
      mode,
      prompt,
      wearContext,
      priceTier,
    };
    try {
      const serialized = serializeCopilotDraftForStorage(draft);
      if (serialized) {
        window.sessionStorage.setItem(COPILOT_DRAFT_STORAGE_KEY, serialized);
      } else {
        window.sessionStorage.removeItem(COPILOT_DRAFT_STORAGE_KEY);
      }
    } catch {
      // Ignore storage access errors; URL query params still carry the draft
    }
    return serializeCopilotDraftToPath(draft);
  }

  function switchTab(nextTab: CopilotActiveTab) {
    setActiveTab(nextTab);
    setErrorState(null);
  }

  async function handleVibeSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (viewerAuth.kind !== 'collector') {
      const returnPath = persistDraftAndBuildReturnPath();
      const redirectHref = resolveViewerAuthRedirect(viewerAuth, returnPath);
      if (redirectHref) {
        router.push(redirectHref);
        return;
      }
    }

    const trimmed = prompt.trim();
    if (trimmed.length < 3) {
      setErrorState({
        message:
          'Describe a scent vibe, note, occasion, or bottle to match (at least 3 characters).',
      });
      return;
    }

    if (isQuotaExhausted) {
      setErrorState({
        code: 'quota_exceeded',
        message:
          'Daily limit reached (5/5 Copilot calls used today). Your quota resets at midnight (Asia/Manila).',
      });
      return;
    }

    setVibeLoading(true);
    setErrorState(null);

    try {
      const response = await fetch('/api/copilot/vibe-dupe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: trimmed,
          mode,
          wearContext,
          priceTier,
        }),
      });

      const data = await response.json().catch(() => null);
      if (data?.quota) {
        setQuota(data.quota as CopilotQuotaSnapshot);
      }

      if (!response.ok) {
        setVibeResult(null);
        setErrorState({
          code: typeof data?.code === 'string' ? data.code : undefined,
          message:
            typeof data?.error === 'string'
              ? data.error
              : 'Unable to run Copilot right now. Please try again.',
          recRequestHref:
            typeof data?.recRequestHref === 'string'
              ? data.recRequestHref
              : undefined,
        });
        return;
      }

      setVibeResult(data as VibeDupeApiSuccess);
    } catch {
      setVibeResult(null);
      setErrorState({
        message: 'Network error while reaching Copilot. Please try again.',
      });
    } finally {
      setVibeLoading(false);
    }
  }

  async function handleRunShelfAudit() {
    const redirectHref = resolveViewerAuthRedirect(
      viewerAuth,
      '/copilot?tool=shelf-audit',
    );
    if (redirectHref) {
      router.push(redirectHref);
      return;
    }

    setAuditLoading(true);
    setErrorState(null);

    try {
      const response = await fetch('/api/copilot/shelf-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });

      const data = await response.json().catch(() => null);
      if (data?.quota) {
        setQuota(data.quota as CopilotQuotaSnapshot);
      }

      if (!response.ok) {
        setAuditResult(null);
        setErrorState({
          code: typeof data?.code === 'string' ? data.code : undefined,
          message:
            typeof data?.error === 'string'
              ? data.error
              : 'Unable to run Shelf Audit right now.',
        });
        return;
      }

      setAuditResult(data as ShelfAuditApiSuccess);
    } catch {
      setAuditResult(null);
      setErrorState({
        message: 'Network error while running Shelf Audit. Please try again.',
      });
    } finally {
      setAuditLoading(false);
    }
  }

  async function handleWhatToWearSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const redirectHref = resolveViewerAuthRedirect(
      viewerAuth,
      '/copilot?tool=what-to-wear',
    );
    if (redirectHref) {
      router.push(redirectHref);
      return;
    }

    if (isQuotaExhausted) {
      setErrorState({
        code: 'quota_exceeded',
        message:
          'Daily limit reached (5/5 Copilot calls used today). Your quota resets at midnight (Asia/Manila).',
      });
      return;
    }

    setWearLoading(true);
    setErrorState(null);

    try {
      const response = await fetch('/api/copilot/what-to-wear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          wearContext: wearPickContext,
          weather: wearPickWeather,
          note: wearPickNote.trim(),
        }),
      });

      const data = await response.json().catch(() => null);
      if (data?.quota) {
        setQuota(data.quota as CopilotQuotaSnapshot);
      }

      if (!response.ok) {
        setWearResult(null);
        setErrorState({
          code: typeof data?.code === 'string' ? data.code : undefined,
          message:
            typeof data?.error === 'string'
              ? data.error
              : 'Unable to pick What to Wear Today right now.',
        });
        return;
      }

      setWearResult(data as WhatToWearApiSuccess);
    } catch {
      setWearResult(null);
      setErrorState({
        message: 'Network error while reaching Copilot. Please try again.',
      });
    } finally {
      setWearLoading(false);
    }
  }

  function applyStarterPrompt(
    starter: (typeof COPILOT_STARTER_PROMPTS)[number],
  ) {
    setMode(starter.mode);
    setPrompt(starter.prompt);
    setWearContext(starter.wearContext ?? null);
    setPriceTier(starter.priceTier ?? null);
    setErrorState(null);
  }

  return (
    <CatalogShelfQuickAddProvider
      viewerAuth={viewerAuth}
      initialEntries={initialShelfEntries}
    >
      <div className="copilot-page">
        <header className="copilot-header">
          <div className="copilot-header-copy">
            <h1 className="copilot-title">Copilot</h1>
            <p className="copilot-subtitle">
              Catalog-grounded matches from published Fragrances and your Owned
              Shelf—never invented bottles or private notes.
            </p>
          </div>

          <div
            className={`copilot-quota-pill ${isQuotaExhausted ? 'is-exhausted' : ''}`.trim()}
            data-copilot-quota="true"
            data-quota-remaining={quota.remaining}
            data-quota-limit={quota.limit}
          >
            <Sparkle size={14} weight="light" aria-hidden="true" />
            {viewerAuth.kind === 'collector' ? (
              <span className="tabular">
                {quota.remaining} / {quota.limit} daily calls remaining · Manila
              </span>
            ) : (
              <span className="tabular">
                {quota.limit} daily calls · Manila ·{' '}
                <Link
                  href={
                    resolveViewerAuthRedirect(
                      viewerAuth,
                      serializeCopilotDraftToPath({
                        mode,
                        prompt,
                        wearContext,
                        priceTier,
                      }),
                    ) ?? '/login?next=%2Fcopilot'
                  }
                  onClick={() => {
                    persistDraftAndBuildReturnPath();
                  }}
                  className="copilot-quota-link"
                >
                  {viewerAuth.kind === 'needs-onboarding'
                    ? 'Claim @handle'
                    : 'Sign in'}
                </Link>
              </span>
            )}
          </div>
        </header>

        <div className="copilot-tool-tabs" role="tablist" aria-label="Copilot tools">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'vibe-dupe'}
            data-copilot-tab="vibe-dupe"
            className={`pill-tab ${activeTab === 'vibe-dupe' ? 'is-active' : ''}`.trim()}
            onClick={() => switchTab('vibe-dupe')}
          >
            Vibe / Dupe
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'what-to-wear'}
            data-copilot-tab="what-to-wear"
            className={`pill-tab ${activeTab === 'what-to-wear' ? 'is-active' : ''}`.trim()}
            onClick={() => switchTab('what-to-wear')}
          >
            What to Wear
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'shelf-audit'}
            data-copilot-tab="shelf-audit"
            className={`pill-tab ${activeTab === 'shelf-audit' ? 'is-active' : ''}`.trim()}
            onClick={() => switchTab('shelf-audit')}
          >
            Shelf Audit
          </button>
        </div>

        {/* ============================================================
            TAB 1: VIBE / DUPE FINDER (#26)
           ============================================================ */}
        {activeTab === 'vibe-dupe' ? (
          <>
            <section className="copilot-composer-card" aria-label="Vibe and Dupe Finder">
              <form onSubmit={handleVibeSubmit} className="copilot-form" noValidate>
                <div className="copilot-mode-row" role="group" aria-label="Finder mode">
                  <button
                    type="button"
                    className={`filter-chip ${mode === 'vibe' ? 'is-active' : ''}`.trim()}
                    data-copilot-mode="vibe"
                    aria-pressed={mode === 'vibe'}
                    onClick={() => setMode('vibe')}
                  >
                    Vibe Finder
                  </button>
                  <button
                    type="button"
                    className={`filter-chip ${mode === 'dupe' ? 'is-active' : ''}`.trim()}
                    data-copilot-mode="dupe"
                    aria-pressed={mode === 'dupe'}
                    onClick={() => setMode('dupe')}
                  >
                    Dupe Finder
                  </button>
                </div>

                <div className="copilot-field">
                  <label htmlFor="copilot-prompt-input" className="copilot-label">
                    Describe a scent vibe, note, occasion, or bottle to match
                  </label>
                  <textarea
                    id="copilot-prompt-input"
                    className="copilot-textarea"
                    data-copilot-prompt="true"
                    rows={3}
                    maxLength={500}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder={
                      mode === 'dupe'
                        ? 'e.g. Affordable alternative to Creed Aventus or Baccarat Rouge 540 that holds up in Manila heat…'
                        : 'e.g. Clean citrus-woody daily driver for humid BGC commute and cold office aircon…'
                    }
                    disabled={vibeLoading}
                  />
                </div>

                <div className="copilot-starters" aria-label="Starter prompts">
                  <span className="copilot-filter-label">Try</span>
                  <div className="copilot-starter-list">
                    {COPILOT_STARTER_PROMPTS.map((starter) => (
                      <button
                        key={starter.label}
                        type="button"
                        className="copilot-starter-chip"
                        onClick={() => applyStarterPrompt(starter)}
                      >
                        {starter.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="copilot-filters-disclosure">
                  <button
                    type="button"
                    className="copilot-filters-toggle"
                    data-copilot-filters-toggle="true"
                    aria-expanded={filtersOpen}
                    aria-controls="copilot-optional-filters"
                    onClick={() => setFiltersOpen((prev) => !prev)}
                  >
                    <span className="copilot-filters-toggle-label">
                      <SlidersHorizontal size={14} weight="light" aria-hidden="true" />
                      <span>Filters (optional)</span>
                      {activeFilterCount > 0 ? (
                        <span
                          className="copilot-filter-count-badge tabular"
                          data-copilot-filter-count={activeFilterCount}
                        >
                          {activeFilterCount}
                        </span>
                      ) : null}
                    </span>
                    <CaretDown
                      size={14}
                      weight="light"
                      aria-hidden="true"
                      className={`copilot-filters-caret ${filtersOpen ? 'is-open' : ''}`.trim()}
                    />
                  </button>

                  <div
                    id="copilot-optional-filters"
                    className={`copilot-filters-stack ${filtersOpen ? 'is-open' : ''}`.trim()}
                    data-copilot-filters-panel="true"
                  >
                    <div
                      className="copilot-filter-row"
                      role="group"
                      aria-label="Optional Wear Context"
                    >
                      <span className="copilot-filter-label">Wear Context</span>
                      <div className="chip-scroll copilot-chip-row">
                        <button
                          type="button"
                          className={`filter-chip ${wearContext === null ? 'is-active' : ''}`.trim()}
                          onClick={() => setWearContext(null)}
                        >
                          Any
                        </button>
                        {WEAR_CONTEXTS.map((ctx) => {
                          const active = wearContext === ctx;
                          return (
                            <button
                              key={ctx}
                              type="button"
                              className={`filter-chip ${active ? 'is-active' : ''}`.trim()}
                              data-copilot-wear={ctx}
                              aria-pressed={active}
                              onClick={() => setWearContext(active ? null : ctx)}
                            >
                              {ctx}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div
                      className="copilot-filter-row"
                      role="group"
                      aria-label="Optional Price Tier"
                    >
                      <div className="filter-label-row">
                        <span className="copilot-filter-label">Price Tier</span>
                        <span className="price-tier-legend tabular" data-price-tier-legend="true">
                          {PRICE_TIER_LEGEND_TEXT}
                        </span>
                      </div>
                      <div className="chip-scroll copilot-chip-row">
                        <button
                          type="button"
                          className={`filter-chip ${priceTier === null ? 'is-active' : ''}`.trim()}
                          onClick={() => setPriceTier(null)}
                        >
                          Any
                        </button>
                        {PRICE_TIERS.map((tier) => {
                          const active = priceTier === tier;
                          return (
                            <button
                              key={tier}
                              type="button"
                              className={`filter-chip tabular ${active ? 'is-active' : ''}`.trim()}
                              data-copilot-price={tier}
                              aria-pressed={active}
                              onClick={() => setPriceTier(active ? null : tier)}
                            >
                              {tier}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="copilot-submit-row">
                  <p className="copilot-grounding-note">
                    Only published catalog Fragrances are returned. Private Shelf notes
                    are never sent to AI providers.
                  </p>

                  <button
                    type="submit"
                    className="btn-primary copilot-submit-btn"
                    data-copilot-submit="true"
                    disabled={vibeLoading || isQuotaExhausted}
                  >
                    <MagnifyingGlass size={15} weight="light" aria-hidden="true" />
                    <span>
                      {vibeLoading
                        ? 'Searching Catalog…'
                        : viewerAuth.kind === 'signed-out'
                          ? 'Sign in to Find Matches'
                          : viewerAuth.kind === 'needs-onboarding'
                            ? 'Claim @handle to Find Matches'
                            : isQuotaExhausted
                              ? 'Daily Quota Reached'
                              : 'Find Matches'}
                    </span>
                  </button>
                </div>
              </form>
            </section>

            {vibeResult?.kind === 'sparse' ? (
              <section
                className="copilot-sparse-card"
                data-copilot-sparse="true"
                aria-label="Sparse catalog matches"
              >
                <div className="copilot-sparse-label">
                  Limited Catalog Match · 0 Calls Used
                </div>
                <h2 className="copilot-sparse-title">
                  We won&apos;t guess uncataloged bottles.
                </h2>
                <p className="copilot-sparse-copy">{vibeResult.summary}</p>
                <div className="copilot-sparse-actions">
                  <Link
                    href={vibeResult.recRequestHref}
                    className="btn-primary"
                    data-copilot-rec-cta="true"
                  >
                    <ChatCircleText size={15} weight="light" aria-hidden="true" />
                    <span>Post Pre-Filled Rec Request on /recs</span>
                    <ArrowRight size={14} weight="light" aria-hidden="true" />
                  </Link>
                  <Link href="/catalog" className="btn-secondary">
                    Explore Published Catalog
                  </Link>
                </div>
              </section>
            ) : null}

            {vibeResult?.kind === 'grounded' ? (
              <section
                className="copilot-results"
                data-copilot-results="true"
                aria-label="Grounded Copilot recommendations"
              >
                <div className="copilot-summary-box" data-copilot-summary="true">
                  <p className="copilot-summary-text">{vibeResult.summary}</p>
                  <div className="copilot-summary-meta tabular">
                    Grounded in {vibeResult.retrievalMeta.totalPublishedIndexed} published
                    Fragrances · Hybrid pgvector + FTS retrieval
                  </div>
                </div>

                <div className="copilot-rec-grid">
                  {vibeResult.recommendations.map((rec) => (
                    <article
                      key={rec.fragrance.id}
                      className="copilot-rec-item"
                      data-copilot-rec-slug={rec.fragrance.slug}
                      data-copilot-rec-id={rec.fragrance.id}
                    >
                      <div className="copilot-match-media">
                        <Link
                          href={`/fragrances/${rec.fragrance.slug}`}
                          className="copilot-match-media-link"
                          prefetch={false}
                        >
                          <BeliPlinth
                            name={rec.fragrance.name}
                            houseName={rec.fragrance.house.name}
                            imageUrl={rec.fragrance.imageUrl}
                            imageFraming={rec.fragrance.imageFraming}
                            imageWidePad={rec.fragrance.imageWidePad}
                            imageSoftBg={rec.fragrance.imageSoftBg}
                            accords={rec.fragrance.accords}
                            topNotes={rec.fragrance.notes.top}
                            size="card"
                          />
                        </Link>
                        <QuickShelfButton
                          fragrance={{
                            id: rec.fragrance.id,
                            slug: rec.fragrance.slug,
                            name: rec.fragrance.name,
                            houseName: rec.fragrance.house.name,
                          }}
                        />
                      </div>

                      <div className="copilot-match-head">
                        <div className="copilot-match-identity">
                          <span className="copilot-match-house">
                            {rec.fragrance.house.name}
                          </span>
                          <Link
                            href={`/fragrances/${rec.fragrance.slug}`}
                            className="copilot-match-name"
                            prefetch={false}
                          >
                            {rec.fragrance.name}
                          </Link>
                          <span className="copilot-match-specs tabular">
                            {rec.fragrance.concentration}
                            {rec.fragrance.priceTier
                              ? ` · ${rec.fragrance.priceTier}`
                              : ''}
                          </span>
                        </div>
                        <ScoreRing
                          score={rec.avgRating}
                          scale="5"
                          size="sm"
                          ariaLabel={`${rec.fragrance.house.name} ${rec.fragrance.name} score`}
                        />
                      </div>

                      <div className="copilot-rec-dossier">
                        <div className="copilot-rec-badges">
                          <span className="ownership-badge">{rec.matchLabel}</span>
                          {rec.reviewCount > 0 ? (
                            <span className="mini-tag tabular">
                              {rec.reviewCount}{' '}
                              {rec.reviewCount === 1 ? 'review' : 'reviews'}
                              {rec.topLongevity ? ` · ${rec.topLongevity}` : ''}
                            </span>
                          ) : null}
                        </div>
                        <p className="copilot-rec-reason">{rec.reason}</p>
                        <p className="copilot-rec-tip">{rec.wearTip}</p>
                      </div>
                    </article>
                  ))}
                </div>

                <div className="copilot-results-footer">
                  <span>Want human Collector takes with your Owned Shelf attached?</span>
                  <Link
                    href={vibeResult.recRequestHref}
                    className="copilot-rec-bridge-link"
                    data-copilot-rec-cta="true"
                  >
                    <span>Post a Rec Request on /recs</span>
                    <ArrowRight size={13} weight="light" aria-hidden="true" />
                  </Link>
                </div>
              </section>
            ) : null}
          </>
        ) : null}

        {/* ============================================================
            TAB 2: SHELF AUDIT (shelfHash CACHED, #27)
           ============================================================ */}
        {activeTab === 'shelf-audit' ? (
          <>
            <section
              className="copilot-composer-card"
              aria-label="Shelf Audit"
              data-copilot-audit-panel="true"
            >
              <div className="copilot-audit-intro">
                <div>
                  <h2 className="copilot-section-heading">Shelf Audit</h2>
                  <p className="copilot-section-copy">
                    Pairs your deterministic Owned Shelf breakdown with catalog-grounded
                    additions that fill missing Philippine Wear Contexts. Repeat audits
                    with an unchanged Owned Shelf return instantly from cache and use 0
                    daily calls.
                  </p>
                </div>

                <button
                  type="button"
                  className="btn-primary copilot-submit-btn"
                  data-audit-submit="true"
                  disabled={auditLoading}
                  onClick={handleRunShelfAudit}
                >
                  <Books size={15} weight="light" aria-hidden="true" />
                  <span>{auditLoading ? 'Auditing Shelf…' : 'Run Shelf Audit'}</span>
                </button>
              </div>

              {viewerAuth.kind === 'collector' ? (
                <div className="copilot-deterministic-strip">
                  <div className="copilot-metric-box">
                    <span className="copilot-filter-label">Owned Bottles</span>
                    <strong className="copilot-metric-val tabular">
                      {activeBreakdown.totalOwned}
                    </strong>
                  </div>
                  <div className="copilot-metric-box">
                    <span className="copilot-filter-label">Wear Context Gaps</span>
                    <strong className="copilot-metric-val">
                      {activeBreakdown.totalOwned === 0
                        ? 'Add Owned scents first'
                        : activeBreakdown.wearContextGaps.length > 0
                          ? activeBreakdown.wearContextGaps.join(', ')
                          : `Lightest: ${activeBreakdown.lightestWearContext ?? 'Balanced'}`}
                    </strong>
                  </div>
                  <div className="copilot-metric-box">
                    <span className="copilot-filter-label">Top Accords</span>
                    <strong className="copilot-metric-val">
                      {activeBreakdown.dominantAccords.length > 0
                        ? activeBreakdown.dominantAccords
                            .slice(0, 3)
                            .map((a) => a.accord)
                            .join(' · ')
                        : '—'}
                    </strong>
                  </div>
                </div>
              ) : null}

              <p className="copilot-grounding-note">
                Private Shelf Entry notes are never read or sent to AI providers.
              </p>
            </section>

            {auditResult?.kind === 'empty_shelf' ||
            auditResult?.kind === 'catalog_complete' ? (
              <section
                className="copilot-sparse-card"
                data-audit-empty="true"
                aria-label="Shelf Audit guidance"
              >
                <div className="copilot-sparse-label">0 Daily Calls Used</div>
                <h2 className="copilot-sparse-title">
                  {auditResult.kind === 'empty_shelf'
                    ? 'Add Owned Fragrances to unlock Shelf Audit'
                    : 'Your Owned Shelf covers the starter catalog'}
                </h2>
                <p className="copilot-sparse-copy">{auditResult.message}</p>
                <div className="copilot-sparse-actions">
                  <Link href="/catalog" className="btn-primary">
                    Browse Catalog &amp; Add to Shelf
                  </Link>
                </div>
              </section>
            ) : null}

            {auditResult?.kind === 'grounded' ? (
              <section
                className="copilot-results"
                data-audit-results="true"
                data-audit-cached={auditResult.cached ? 'true' : 'false'}
                data-audit-hash={auditResult.shelfHash}
                aria-label="Shelf Audit results"
              >
                <div className="copilot-summary-box">
                  <div className="copilot-audit-meta-row">
                    <span className="ownership-badge" data-audit-cache-badge="true">
                      <CheckCircle size={12} weight="fill" aria-hidden="true" />
                      <span>
                        {auditResult.cached
                          ? 'Served from Shelf cache · 0 calls used'
                          : 'Fresh Shelf Audit · Cached for current Shelf'}
                      </span>
                    </span>
                  </div>
                  <p className="copilot-summary-text">{auditResult.summary}</p>
                  {auditResult.gapHighlights.length > 0 ? (
                    <ul className="copilot-gap-list">
                      {auditResult.gapHighlights.map((gap) => (
                        <li key={gap}>{gap}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>

                <div className="copilot-rec-grid">
                  {auditResult.recommendations.map((rec) => (
                    <article
                      key={rec.fragrance.id}
                      className="copilot-rec-item"
                      data-audit-rec-id={rec.fragrance.id}
                      data-audit-rec-slug={rec.fragrance.slug}
                    >
                      <div className="copilot-match-media">
                        <Link
                          href={`/fragrances/${rec.fragrance.slug}`}
                          className="copilot-match-media-link"
                          prefetch={false}
                        >
                          <BeliPlinth
                            name={rec.fragrance.name}
                            houseName={rec.fragrance.house.name}
                            imageUrl={rec.fragrance.imageUrl}
                            imageFraming={rec.fragrance.imageFraming}
                            imageWidePad={rec.fragrance.imageWidePad}
                            imageSoftBg={rec.fragrance.imageSoftBg}
                            accords={rec.fragrance.accords}
                            topNotes={rec.fragrance.notes.top}
                            size="card"
                          />
                        </Link>
                        <QuickShelfButton
                          fragrance={{
                            id: rec.fragrance.id,
                            slug: rec.fragrance.slug,
                            name: rec.fragrance.name,
                            houseName: rec.fragrance.house.name,
                          }}
                        />
                      </div>

                      <div className="copilot-match-head">
                        <div className="copilot-match-identity">
                          <span className="copilot-match-house">
                            {rec.fragrance.house.name}
                          </span>
                          <Link
                            href={`/fragrances/${rec.fragrance.slug}`}
                            className="copilot-match-name"
                            prefetch={false}
                          >
                            {rec.fragrance.name}
                          </Link>
                          <span className="copilot-match-specs tabular">
                            {rec.fragrance.concentration}
                            {rec.fragrance.priceTier
                              ? ` · ${rec.fragrance.priceTier}`
                              : ''}
                          </span>
                        </div>
                        <ScoreRing
                          score={null}
                          size="sm"
                          ariaLabel={`${rec.fragrance.house.name} ${rec.fragrance.name} score`}
                        />
                      </div>

                      <div className="copilot-rec-dossier">
                        <div className="copilot-rec-badges">
                          <span className="ownership-badge">{rec.gapAddressed}</span>
                        </div>
                        <p className="copilot-rec-reason">{rec.reason}</p>
                        <p className="copilot-rec-tip">{rec.wearTip}</p>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ) : null}
          </>
        ) : null}

        {/* ============================================================
            TAB 3: WHAT TO WEAR TODAY (OWNED SHELF ONLY, #27)
           ============================================================ */}
        {activeTab === 'what-to-wear' ? (
          <>
            <section
              className="copilot-composer-card"
              aria-label="What to Wear Today"
              data-copilot-wear-panel="true"
            >
              <form
                onSubmit={handleWhatToWearSubmit}
                className="copilot-form"
                noValidate
              >
                <div className="copilot-audit-intro">
                  <div>
                    <h2 className="copilot-section-heading">What to Wear Today</h2>
                    <p className="copilot-section-copy">
                      Picks strictly from your Owned Shelf ({initialOwnedBreakdown.totalOwned}{' '}
                      {initialOwnedBreakdown.totalOwned === 1 ? 'bottle' : 'bottles'}) for
                      today&apos;s Philippine context and weather.
                    </p>
                  </div>
                </div>

                <div className="copilot-filters-stack">
                  <div
                    className="copilot-filter-row"
                    role="group"
                    aria-label="Today Wear Context"
                  >
                    <span className="copilot-filter-label">Wear Context</span>
                    <div className="chip-scroll copilot-chip-row">
                      {WEAR_CONTEXTS.map((ctx) => {
                        const active = wearPickContext === ctx;
                        return (
                          <button
                            key={ctx}
                            type="button"
                            className={`filter-chip ${active ? 'is-active' : ''}`.trim()}
                            data-wear-context={ctx}
                            aria-pressed={active}
                            onClick={() => setWearPickContext(ctx)}
                          >
                            {ctx}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div
                    className="copilot-filter-row"
                    role="group"
                    aria-label="Philippine Weather"
                  >
                    <span className="copilot-filter-label">Philippine Weather</span>
                    <div className="chip-scroll copilot-chip-row">
                      {PH_WEATHER_OPTIONS.map((w) => {
                        const active = wearPickWeather === w;
                        return (
                          <button
                            key={w}
                            type="button"
                            className={`filter-chip ${active ? 'is-active' : ''}`.trim()}
                            data-wear-weather={w}
                            aria-pressed={active}
                            onClick={() => setWearPickWeather(w)}
                          >
                            {w}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="copilot-field">
                  <label htmlFor="copilot-wear-note" className="copilot-label">
                    Optional plans for today
                  </label>
                  <input
                    id="copilot-wear-note"
                    type="text"
                    className="copilot-input"
                    data-wear-note="true"
                    maxLength={240}
                    value={wearPickNote}
                    onChange={(e) => setWearPickNote(e.target.value)}
                    placeholder="e.g. Morning BGC client meeting then outdoor dinner in Poblacion…"
                    disabled={wearLoading}
                  />
                </div>

                <div className="copilot-submit-row">
                  <p className="copilot-grounding-note">
                    Constrained strictly to your Owned Shelf. Private Shelf notes are
                    never sent to AI providers.
                  </p>

                  <button
                    type="submit"
                    className="btn-primary copilot-submit-btn"
                    data-wear-submit="true"
                    disabled={wearLoading || isQuotaExhausted}
                  >
                    <SunHorizon size={15} weight="light" aria-hidden="true" />
                    <span>
                      {wearLoading
                        ? 'Checking Your Shelf…'
                        : isQuotaExhausted
                          ? 'Daily Quota Reached'
                          : 'Pick From My Shelf'}
                    </span>
                  </button>
                </div>
              </form>
            </section>

            {wearResult?.kind === 'empty_shelf' ? (
              <section
                className="copilot-sparse-card"
                data-wear-empty="true"
                aria-label="Empty Owned Shelf guidance"
              >
                <div className="copilot-sparse-label">0 Daily Calls Used</div>
                <h2 className="copilot-sparse-title">
                  Your Owned Shelf is empty
                </h2>
                <p className="copilot-sparse-copy">{wearResult.message}</p>
                <div className="copilot-sparse-actions">
                  <Link href="/catalog" className="btn-primary">
                    Add Your Owned Bottles
                  </Link>
                </div>
              </section>
            ) : null}

            {wearResult?.kind === 'grounded' ? (
              <section
                className="copilot-results"
                data-wear-results="true"
                aria-label="What to Wear Today recommendation"
              >
                <div className="copilot-summary-box">
                  <p className="copilot-summary-text">{wearResult.summary}</p>
                  <div className="copilot-summary-meta">
                    Strictly constrained to your Owned Shelf
                  </div>
                </div>

                <article
                  className="copilot-wear-hero-card"
                  data-wear-primary-id={wearResult.primaryPick.entry.fragrance.id}
                  data-wear-primary-slug={wearResult.primaryPick.entry.fragrance.slug}
                >
                  <Link
                    href={`/fragrances/${wearResult.primaryPick.entry.fragrance.slug}`}
                    className="copilot-wear-hero-media"
                  >
                    <BeliPlinth
                      name={wearResult.primaryPick.entry.fragrance.name}
                      houseName={wearResult.primaryPick.entry.fragrance.house.name}
                      imageUrl={wearResult.primaryPick.entry.fragrance.imageUrl}
                      imageFraming={wearResult.primaryPick.entry.fragrance.imageFraming}
                      imageWidePad={wearResult.primaryPick.entry.fragrance.imageWidePad}
                      imageSoftBg={wearResult.primaryPick.entry.fragrance.imageSoftBg}
                      accords={wearResult.primaryPick.entry.fragrance.accords}
                      topNotes={wearResult.primaryPick.entry.fragrance.notes.top}
                      size="card"
                    />
                  </Link>

                  <div className="copilot-wear-hero-body">
                    <div className="copilot-wear-hero-top">
                      <div>
                        <div className="copilot-rec-badges">
                          <span className="ownership-badge">
                            Today&apos;s Pick · Owned {wearResult.primaryPick.entry.bottleFormat}
                          </span>
                          <span className="mini-tag tabular">
                            {wearResult.primaryPick.entry.fragrance.concentration}
                          </span>
                        </div>

                        <div className="copilot-match-house">
                          {wearResult.primaryPick.entry.fragrance.house.name}
                        </div>
                        <h3 className="copilot-wear-hero-title">
                          <Link
                            href={`/fragrances/${wearResult.primaryPick.entry.fragrance.slug}`}
                            className="copilot-wear-title-link"
                          >
                            {wearResult.primaryPick.entry.fragrance.name}
                          </Link>
                        </h3>
                      </div>

                      <ScoreRing
                        score={wearResult.primaryPick.entry.personalRating}
                        scale="5"
                        size="md"
                        ariaLabel={`${wearResult.primaryPick.entry.fragrance.name} personal rating`}
                      />
                    </div>

                    <p className="copilot-rec-reason">
                      {wearResult.primaryPick.reason}
                    </p>
                    <p className="copilot-wear-spray">
                      <strong>Application:</strong> {wearResult.primaryPick.sprayGuide}
                    </p>

                    <Link
                      href={`/fragrances/${wearResult.primaryPick.entry.fragrance.slug}`}
                      className="btn-secondary copilot-wear-detail-btn"
                    >
                      Open Fragrance Dossier
                    </Link>
                  </div>
                </article>

                {wearResult.runnerUp ? (
                  <article
                    className="copilot-wear-runnerup"
                    data-wear-runnerup-id={wearResult.runnerUp.entry.fragrance.id}
                  >
                    <div className="copilot-filter-label">Backup From Your Shelf</div>
                    <div className="copilot-wear-runnerup-row">
                      <div>
                        <Link
                          href={`/fragrances/${wearResult.runnerUp.entry.fragrance.slug}`}
                          className="copilot-wear-runnerup-name"
                        >
                          {wearResult.runnerUp.entry.fragrance.house.name} ·{' '}
                          {wearResult.runnerUp.entry.fragrance.name}
                        </Link>
                        <p className="copilot-rec-reason">
                          {wearResult.runnerUp.reason}
                        </p>
                      </div>
                      <span className="mini-tag">
                        Owned {wearResult.runnerUp.entry.bottleFormat}
                      </span>
                    </div>
                  </article>
                ) : null}
              </section>
            ) : null}
          </>
        ) : null}

        {/* Shared Quota Exceeded & Error Banners */}
        {isQuotaExhausted ? (
          <section
            className="copilot-banner is-quota"
            role="status"
            data-copilot-quota-blocked="true"
          >
            <div className="copilot-banner-head">
              <WarningCircle size={16} weight="light" aria-hidden="true" />
              <strong className="tabular">
                0 / {quota.limit} daily Copilot calls remaining
              </strong>
            </div>
            <p className="copilot-banner-copy">
              You have used all {quota.limit} free-tier Copilot calls for today. Your
              daily quota resets at midnight (Asia/Manila). Cached Shelf Audits with an
              unchanged Owned Shelf still load for free, or you can ask human Collectors
              on Rec Requests.
            </p>
            <div className="copilot-banner-actions">
              <Link href="/recs" className="btn-primary">
                <ChatCircleText size={15} weight="light" aria-hidden="true" />
                <span>Ask Humans on /recs</span>
              </Link>
              <Link href="/catalog" className="btn-secondary">
                Browse Catalog
              </Link>
            </div>
          </section>
        ) : null}

        {errorState && errorState.code !== 'quota_exceeded' ? (
          <section
            className="copilot-banner is-error"
            role="alert"
            data-copilot-error="true"
            data-error-code={errorState.code ?? ''}
          >
            <div className="copilot-banner-head">
              <WarningCircle size={16} weight="light" aria-hidden="true" />
              <strong>
                {errorState.code === 'grounding_validation_failed'
                  ? 'Unverified Recommendation Rejected'
                  : 'Unable to Complete Request'}
              </strong>
            </div>
            <p className="copilot-banner-copy">{errorState.message}</p>
            {errorState.recRequestHref ? (
              <div className="copilot-banner-actions">
                <Link
                  href={errorState.recRequestHref}
                  className="btn-secondary"
                  data-copilot-rec-cta="true"
                >
                  <span>Post a Human Rec Request on /recs</span>
                  <ArrowRight size={14} weight="light" aria-hidden="true" />
                </Link>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </CatalogShelfQuickAddProvider>
  );
}
