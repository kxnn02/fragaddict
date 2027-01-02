'use client';

import { useRouter } from 'next/navigation';
import type { CatalogFacetCounts } from '@/app/_lib/discover-catalog-metrics';
import {
  CONCENTRATIONS,
  HOUSE_ORIGIN_TIERS,
  WEAR_CONTEXTS,
  type Concentration,
  type HouseOriginTier,
  type PriceTier,
  type WearContext,
} from '@/domain/catalog';
import {
  buildCatalogHref,
  hasActiveCatalogFilters,
  type CatalogSearchFilters,
  type DupeFilter,
} from '@/domain/catalog-search';

type OriginFacetValue = HouseOriginTier | 'Global';

type CatalogFacetSidebarProps = {
  filters: CatalogSearchFilters;
  counts: CatalogFacetCounts;
};

const ORIGIN_ITEMS: readonly { value: OriginFacetValue; label: string }[] = [
  ...HOUSE_ORIGIN_TIERS.map((tier) => ({ value: tier as OriginFacetValue, label: tier })),
  { value: 'Global', label: 'All Global' },
];

const PRICE_ITEMS: readonly { value: PriceTier; label: string }[] = [
  { value: '₱', label: '₱ (< ₱1k)' },
  { value: '₱₱', label: '₱₱ (₱1k–₱3k)' },
  { value: '₱₱₱', label: '₱₱₱ (₱3k–₱8k)' },
  { value: '₱₱₱₱', label: '₱₱₱₱ (₱8k+)' },
];

const DUPE_ITEMS: readonly { value: DupeFilter; label: string }[] = [
  { value: 'has-dupes', label: 'Has Dupes' },
  { value: 'is-dupe', label: 'Is Dupe Of' },
  { value: 'any', label: 'Has or Is Dupe' },
];

export function CatalogFacetSidebar({ filters, counts }: CatalogFacetSidebarProps) {
  const router = useRouter();
  const hasFilters = hasActiveCatalogFilters(filters);

  function applyFilters(next: CatalogSearchFilters) {
    router.replace(buildCatalogHref(next), { scroll: false });
  }

  function toggleOrigin(value: OriginFacetValue) {
    applyFilters({
      ...filters,
      origin: filters.origin === value ? undefined : value,
    });
  }

  function togglePrice(value: PriceTier) {
    applyFilters({
      ...filters,
      price: filters.price === value ? undefined : value,
    });
  }

  function toggleDupe(value: DupeFilter) {
    applyFilters({
      ...filters,
      dupe: filters.dupe === value ? undefined : value,
    });
  }

  function toggleConcentration(value: Concentration) {
    applyFilters({
      ...filters,
      concentration: filters.concentration === value ? undefined : value,
    });
  }

  function toggleWear(value: WearContext) {
    applyFilters({
      ...filters,
      wear: filters.wear === value ? undefined : value,
    });
  }

  return (
    <aside className="beli-catalog-sidebar" aria-label="Catalog facets">
      <div className="beli-sidebar-head">
        <h2 className="beli-sidebar-title">Filters</h2>
        {hasFilters ? (
          <button
            type="button"
            className="beli-sidebar-reset"
            onClick={() => applyFilters({})}
          >
            Reset
          </button>
        ) : null}
      </div>

      <div className="beli-sidebar-group" role="group" aria-label="House origin facets">
        <h3 className="beli-sidebar-group-label">House Origin</h3>
        <div className="beli-sidebar-list">
          {ORIGIN_ITEMS.map((item) => {
            const active = filters.origin === item.value;
            return (
              <button
                key={item.value}
                type="button"
                className={`beli-sidebar-option${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => toggleOrigin(item.value)}
              >
                <span>{item.label}</span>
                <span className="beli-sidebar-count">
                  {counts.origin[item.value] ?? 0}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="beli-sidebar-group" role="group" aria-label="PHP Price Tier facets">
        <h3 className="beli-sidebar-group-label">PHP Price Tier</h3>
        <div className="beli-sidebar-list">
          {PRICE_ITEMS.map((item) => {
            const active = filters.price === item.value;
            return (
              <button
                key={item.value}
                type="button"
                className={`beli-sidebar-option${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => togglePrice(item.value)}
              >
                <span>{item.label}</span>
                <span className="beli-sidebar-count">
                  {counts.price[item.value] ?? 0}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="beli-sidebar-group" role="group" aria-label="Inspired-By status facets">
        <h3 className="beli-sidebar-group-label">Inspired-By Status</h3>
        <div className="beli-sidebar-list">
          {DUPE_ITEMS.map((item) => {
            const active = filters.dupe === item.value;
            return (
              <button
                key={item.value}
                type="button"
                className={`beli-sidebar-option${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => toggleDupe(item.value)}
              >
                <span>{item.label}</span>
                <span className="beli-sidebar-count">
                  {counts.dupe[item.value] ?? 0}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="beli-sidebar-group" role="group" aria-label="Concentration facets">
        <h3 className="beli-sidebar-group-label">Concentration</h3>
        <div className="beli-sidebar-list">
          {CONCENTRATIONS.map((concentration) => {
            const active = filters.concentration === concentration;
            return (
              <button
                key={concentration}
                type="button"
                className={`beli-sidebar-option${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => toggleConcentration(concentration)}
              >
                <span>{concentration}</span>
                <span className="beli-sidebar-count">
                  {counts.concentration[concentration] ?? 0}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="beli-sidebar-group" role="group" aria-label="Wear Context facets">
        <h3 className="beli-sidebar-group-label">Tropical Wear Context</h3>
        <div className="beli-sidebar-list">
          {WEAR_CONTEXTS.map((ctx) => {
            const active = filters.wear === ctx;
            return (
              <button
                key={ctx}
                type="button"
                className={`beli-sidebar-option${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => toggleWear(ctx)}
              >
                <span>{ctx}</span>
                <span className="beli-sidebar-count">
                  {counts.wear[ctx] ?? 0}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
