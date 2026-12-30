'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Select } from '@base-ui/react/select';
import { CaretDown, Check, Plus } from '@phosphor-icons/react';
import { LazyPostRecRequestSheet } from '@/components/recs/LazyPostRecRequestSheet';
import { resolveViewerAuthRedirect } from '@/components/shelf/LazyShelfEntrySheet';
import {
  PRICE_TIERS,
  PRICE_TIER_COMPACT_BANDS,
  PRICE_TIER_LEGEND_TEXT,
  WEAR_CONTEXTS,
  type PriceTier,
  type WearContext,
} from '@/domain/catalog';
import {
  buildRecListHref,
  hasActiveRecFilters,
  type RecListFilters,
} from '@/domain/recs';
import type { ViewerShelfAuthState } from '@/domain/shelf';

type RecsFeedClientProps = {
  viewerAuth: ViewerShelfAuthState;
  ownedShelfCount: number;
  filters: RecListFilters;
  resultCount: number;
  totalOpen: number;
  initialComposeOpen?: boolean;
  initialPrompt?: string;
};

export function RecsFeedClient({
  viewerAuth,
  ownedShelfCount,
  filters,
  resultCount,
  totalOpen,
  initialComposeOpen = false,
  initialPrompt = '',
}: RecsFeedClientProps) {
  const router = useRouter();
  const shouldAutoOpen = initialComposeOpen && viewerAuth.kind === 'collector';
  const [prevShouldAutoOpen, setPrevShouldAutoOpen] = useState(shouldAutoOpen);
  const [sheetOpen, setSheetOpen] = useState(shouldAutoOpen);
  const [sheetMounted, setSheetMounted] = useState(shouldAutoOpen);

  if (prevShouldAutoOpen !== shouldAutoOpen) {
    setPrevShouldAutoOpen(shouldAutoOpen);
    if (shouldAutoOpen) {
      setSheetMounted(true);
      setSheetOpen(true);
    }
  }

  const activeFilters = hasActiveRecFilters(filters);

  function handleOpenPostSheet() {
    const currentPath =
      typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}`
        : buildRecListHref(filters);
    const redirectHref = resolveViewerAuthRedirect(viewerAuth, currentPath);
    if (redirectHref) {
      router.push(redirectHref);
      return;
    }
    setSheetMounted(true);
    setSheetOpen(true);
  }

  return (
    <section className="recs-controls" aria-label="Rec Request filters and actions">
      <div className="recs-toolbar">
        <div className="recs-count-meta tabular">
          {activeFilters
            ? `Showing ${resultCount} of ${totalOpen} open Rec ${totalOpen === 1 ? 'Request' : 'Requests'}`
            : `${totalOpen} open Rec ${totalOpen === 1 ? 'Request' : 'Requests'}`}
          {activeFilters ? (
            <>
              {' · '}
              <Link href="/recs" className="recs-clear-link">
                Clear filters
              </Link>
            </>
          ) : null}
        </div>

        <button
          type="button"
          className="btn-primary recs-post-btn"
          data-post-rec-btn="true"
          onClick={handleOpenPostSheet}
        >
          <Plus size={15} weight="light" aria-hidden="true" />
          <span>Post Rec Request</span>
        </button>
      </div>

      <div className="recs-mobile-filters" aria-label="Filter Rec Requests">
        <Select.Root
          value={filters.wearContext ?? 'All'}
          onValueChange={(nextValue) => {
            if (typeof nextValue !== 'string') return;
            const nextWear =
              nextValue === 'All' ? null : (nextValue as WearContext);
            router.push(
              buildRecListHref({
                wearContext: nextWear,
                priceTier: filters.priceTier,
              }),
            );
          }}
        >
          <Select.Trigger
            className="facet-select-trigger recs-mobile-select-trigger"
            aria-label="Filter by Wear Context"
            data-rec-wear-select="true"
          >
            <Select.Value>
              {() => filters.wearContext ?? 'All Contexts'}
            </Select.Value>
            <Select.Icon aria-hidden="true">
              <CaretDown size={12} weight="light" />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner
              className="facet-select-positioner"
              sideOffset={4}
              align="start"
            >
              <Select.Popup className="facet-select-popup">
                <Select.List>
                  <Select.Item value="All" className="facet-select-item">
                    <Select.ItemText>All Contexts</Select.ItemText>
                    <Select.ItemIndicator>
                      <Check size={13} weight="light" />
                    </Select.ItemIndicator>
                  </Select.Item>
                  {WEAR_CONTEXTS.map((ctx: WearContext) => (
                    <Select.Item
                      key={ctx}
                      value={ctx}
                      className="facet-select-item"
                    >
                      <Select.ItemText>{ctx}</Select.ItemText>
                      <Select.ItemIndicator>
                        <Check size={13} weight="light" />
                      </Select.ItemIndicator>
                    </Select.Item>
                  ))}
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>

        <Select.Root
          value={filters.priceTier ?? 'All'}
          onValueChange={(nextValue) => {
            if (typeof nextValue !== 'string') return;
            const nextPrice =
              nextValue === 'All' ? null : (nextValue as PriceTier);
            router.push(
              buildRecListHref({
                wearContext: filters.wearContext,
                priceTier: nextPrice,
              }),
            );
          }}
        >
          <Select.Trigger
            className="facet-select-trigger recs-mobile-select-trigger"
            aria-label="Filter by PHP Price Tier"
            data-rec-price-select="true"
          >
            <Select.Value>
              {() =>
                filters.priceTier
                  ? `${filters.priceTier} (${PRICE_TIER_COMPACT_BANDS[filters.priceTier]})`
                  : 'All Budgets'
              }
            </Select.Value>
            <Select.Icon aria-hidden="true">
              <CaretDown size={12} weight="light" />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner
              className="facet-select-positioner"
              sideOffset={4}
              align="start"
            >
              <Select.Popup className="facet-select-popup">
                <Select.List>
                  <Select.Item value="All" className="facet-select-item">
                    <Select.ItemText>All Budgets</Select.ItemText>
                    <Select.ItemIndicator>
                      <Check size={13} weight="light" />
                    </Select.ItemIndicator>
                  </Select.Item>
                  {PRICE_TIERS.map((tier: PriceTier) => (
                    <Select.Item
                      key={tier}
                      value={tier}
                      className="facet-select-item tabular"
                    >
                      <Select.ItemText>
                        {tier} ({PRICE_TIER_COMPACT_BANDS[tier]})
                      </Select.ItemText>
                      <Select.ItemIndicator>
                        <Check size={13} weight="light" />
                      </Select.ItemIndicator>
                    </Select.Item>
                  ))}
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      </div>

      <p
        className="price-tier-legend recs-mobile-price-legend tabular"
        data-price-tier-legend="true"
        data-price-tier-legend-viewport="mobile"
      >
        {PRICE_TIER_LEGEND_TEXT}
      </p>

      <div className="recs-filter-stack">
        <div className="recs-filter-row" role="group" aria-label="Filter by Wear Context">
          <span className="recs-filter-label">Wear Context</span>
          <div className="chip-scroll recs-chip-row">
            <Link
              href={buildRecListHref({ wearContext: null, priceTier: filters.priceTier })}
              className={`filter-chip ${filters.wearContext === null ? 'is-active' : ''}`.trim()}
              aria-current={filters.wearContext === null ? 'true' : undefined}
              data-rec-wear-filter="all"
            >
              All
            </Link>
            {WEAR_CONTEXTS.map((ctx: WearContext) => {
              const active = filters.wearContext === ctx;
              return (
                <Link
                  key={ctx}
                  href={buildRecListHref({
                    wearContext: active ? null : ctx,
                    priceTier: filters.priceTier,
                  })}
                  className={`filter-chip ${active ? 'is-active' : ''}`.trim()}
                  aria-current={active ? 'true' : undefined}
                  data-rec-wear-filter={ctx}
                >
                  {ctx}
                </Link>
              );
            })}
          </div>
        </div>

        <div className="recs-filter-row" role="group" aria-label="Filter by PHP Price Tier">
          <div className="filter-label-row">
            <span className="recs-filter-label">Price Tier</span>
            <span
              className="price-tier-legend tabular"
              data-price-tier-legend="true"
              data-price-tier-legend-viewport="desktop"
            >
              {PRICE_TIER_LEGEND_TEXT}
            </span>
          </div>
          <div className="chip-scroll recs-chip-row">
            <Link
              href={buildRecListHref({ wearContext: filters.wearContext, priceTier: null })}
              className={`filter-chip ${filters.priceTier === null ? 'is-active' : ''}`.trim()}
              aria-current={filters.priceTier === null ? 'true' : undefined}
              data-rec-price-filter="all"
            >
              All
            </Link>
            {PRICE_TIERS.map((tier: PriceTier) => {
              const active = filters.priceTier === tier;
              return (
                <Link
                  key={tier}
                  href={buildRecListHref({
                    wearContext: filters.wearContext,
                    priceTier: active ? null : tier,
                  })}
                  className={`filter-chip tabular ${active ? 'is-active' : ''}`.trim()}
                  aria-current={active ? 'true' : undefined}
                  data-rec-price-filter={tier}
                >
                  {tier}
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {sheetMounted && viewerAuth.kind === 'collector' ? (
        <LazyPostRecRequestSheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          collectorHandle={viewerAuth.handle}
          ownedShelfCount={ownedShelfCount}
          initialPrompt={initialPrompt}
          initialWearContext={filters.wearContext}
          initialPriceTier={filters.priceTier}
        />
      ) : null}
    </section>
  );
}
