'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ChatCircleText,
  MagnifyingGlass,
  Sparkle,
  WarningCircle,
} from '@phosphor-icons/react';
import { CatalogSpecimenCard } from '@/components/discover/CatalogSpecimenCard';
import { CatalogShelfQuickAddProvider } from '@/components/shelf/CatalogShelfQuickAdd';
import { resolveViewerAuthRedirect } from '@/components/shelf/LazyShelfEntrySheet';
import type { DiscoverSpecimen } from '@/db/queries/catalog';
import {
  PRICE_TIERS,
  WEAR_CONTEXTS,
  type LongevityBand,
  type PriceTier,
  type ProjectionBand,
  type WearContext,
} from '@/domain/catalog';
import {
  COPILOT_STARTER_PROMPTS,
  type CopilotFinderMode,
  type CopilotQuotaSnapshot,
  type HybridRetrievalMetrics,
} from '@/domain/copilot';
import type {
  ViewerShelfAuthState,
  ViewerShelfEntryBadge,
} from '@/domain/shelf';

type HydratedRecommendation = {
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

type CopilotApiSuccess =
  | {
      kind: 'grounded';
      summary: string;
      recommendations: HydratedRecommendation[];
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

type CopilotClientProps = {
  viewerAuth: ViewerShelfAuthState;
  initialQuota: CopilotQuotaSnapshot;
  initialShelfEntries: ViewerShelfEntryBadge[];
};

export function CopilotClient({
  viewerAuth,
  initialQuota,
  initialShelfEntries,
}: CopilotClientProps) {
  const router = useRouter();
  const [mode, setMode] = useState<CopilotFinderMode>('vibe');
  const [prompt, setPrompt] = useState('');
  const [wearContext, setWearContext] = useState<WearContext | null>(null);
  const [priceTier, setPriceTier] = useState<PriceTier | null>(null);
  const [quota, setQuota] = useState<CopilotQuotaSnapshot>(initialQuota);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<CopilotApiSuccess | null>(null);
  const [errorState, setErrorState] = useState<{
    code?: string;
    message: string;
    recRequestHref?: string;
  } | null>(null);

  const isQuotaExhausted = viewerAuth.kind === 'collector' && quota.remaining <= 0;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const redirectHref = resolveViewerAuthRedirect(viewerAuth, '/copilot');
    if (redirectHref) {
      router.push(redirectHref);
      return;
    }

    const trimmed = prompt.trim();
    if (trimmed.length < 3) {
      setErrorState({
        message: 'Describe a scent vibe, note, occasion, or bottle to match (at least 3 characters).',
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

    setLoading(true);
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
        setResult(null);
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

      setResult(data as CopilotApiSuccess);
    } catch {
      setResult(null);
      setErrorState({
        message: 'Network error while reaching Copilot. Please try again.',
      });
    } finally {
      setLoading(false);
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
              Catalog-grounded Vibe &amp; Dupe Finder backed by published Fragrances
              and Philippine community Reviews—never hallucinated bottles.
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
                {quota.remaining} / {quota.limit} daily calls remaining
              </span>
            ) : (
              <span className="tabular">
                {quota.limit} daily calls ·{' '}
                <Link
                  href={
                    viewerAuth.kind === 'needs-onboarding'
                      ? '/onboarding?next=%2Fcopilot'
                      : '/login?next=%2Fcopilot'
                  }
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
            aria-selected="true"
            className="pill-tab is-active"
          >
            Vibe / Dupe Finder
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="false"
            disabled
            className="pill-tab is-disabled"
            title="Coming in #27"
          >
            Shelf Audit · Soon
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="false"
            disabled
            className="pill-tab is-disabled"
            title="Coming in #27"
          >
            What to Wear Today · Soon
          </button>
        </div>

        <section className="copilot-composer-card" aria-label="Vibe and Dupe Finder">
          <form onSubmit={handleSubmit} className="copilot-form" noValidate>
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
                disabled={loading}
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

            <div className="copilot-filters-stack">
              <div className="copilot-filter-row" role="group" aria-label="Optional Wear Context">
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

              <div className="copilot-filter-row" role="group" aria-label="Optional Price Tier">
                <span className="copilot-filter-label">Price Tier</span>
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

            <div className="copilot-submit-row">
              <p className="copilot-grounding-note">
                Only published catalog Fragrances are returned. Private Shelf notes are
                never sent to AI providers.
              </p>

              <button
                type="submit"
                className="btn-primary copilot-submit-btn"
                data-copilot-submit="true"
                disabled={loading || isQuotaExhausted}
              >
                <MagnifyingGlass size={15} weight="light" aria-hidden="true" />
                <span>
                  {loading
                    ? 'Searching Catalog…'
                    : isQuotaExhausted
                      ? 'Daily Quota Reached'
                      : 'Find Matches'}
                </span>
              </button>
            </div>
          </form>
        </section>

        {isQuotaExhausted ? (
          <section
            className="copilot-banner is-quota"
            role="status"
            data-copilot-quota-blocked="true"
          >
            <div className="copilot-banner-head">
              <WarningCircle size={16} weight="light" aria-hidden="true" />
              <strong className="tabular">0 / {quota.limit} daily Copilot calls remaining</strong>
            </div>
            <p className="copilot-banner-copy">
              You have used all {quota.limit} free-tier Copilot calls for today. Your daily
              quota resets at midnight (Asia/Manila). In the meantime, browse the full catalog
              or ask human Collectors on Rec Requests.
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

        {result?.kind === 'sparse' ? (
          <section
            className="copilot-sparse-card"
            data-copilot-sparse="true"
            aria-label="Sparse catalog matches"
          >
            <div className="copilot-sparse-label">Limited Catalog Match · 0 Calls Used</div>
            <h2 className="copilot-sparse-title">
              We won&apos;t guess uncataloged bottles.
            </h2>
            <p className="copilot-sparse-copy">{result.summary}</p>
            <div className="copilot-sparse-actions">
              <Link
                href={result.recRequestHref}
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

        {result?.kind === 'grounded' ? (
          <section
            className="copilot-results"
            data-copilot-results="true"
            aria-label="Grounded Copilot recommendations"
          >
            <div className="copilot-summary-box" data-copilot-summary="true">
              <p className="copilot-summary-text">{result.summary}</p>
              <div className="copilot-summary-meta tabular">
                Grounded in {result.retrievalMeta.totalPublishedIndexed} published
                Fragrances · Hybrid pgvector + FTS retrieval
              </div>
            </div>

            <div className="copilot-rec-grid">
              {result.recommendations.map((rec) => (
                <div
                  key={rec.fragrance.id}
                  className="copilot-rec-item"
                  data-copilot-rec-slug={rec.fragrance.slug}
                  data-copilot-rec-id={rec.fragrance.id}
                >
                  <CatalogSpecimenCard item={rec.fragrance} enableQuickShelf />

                  <div className="copilot-rec-dossier">
                    <div className="copilot-rec-badges">
                      <span className="ownership-badge">{rec.matchLabel}</span>
                      {rec.reviewCount > 0 ? (
                        <span className="mini-tag tabular">
                          {rec.avgRating !== null ? `★ ${rec.avgRating.toFixed(1)} · ` : ''}
                          {rec.reviewCount} {rec.reviewCount === 1 ? 'review' : 'reviews'}
                          {rec.topLongevity ? ` · ${rec.topLongevity}` : ''}
                        </span>
                      ) : null}
                    </div>
                    <p className="copilot-rec-reason">{rec.reason}</p>
                    <p className="copilot-rec-tip">{rec.wearTip}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="copilot-results-footer">
              <span>Want human Collector takes with your Owned Shelf attached?</span>
              <Link
                href={result.recRequestHref}
                className="copilot-rec-bridge-link"
                data-copilot-rec-cta="true"
              >
                <span>Post a Rec Request on /recs</span>
                <ArrowRight size={13} weight="light" aria-hidden="true" />
              </Link>
            </div>
          </section>
        ) : null}
      </div>
    </CatalogShelfQuickAddProvider>
  );
}
