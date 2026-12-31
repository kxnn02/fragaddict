'use client';

import { useRouter } from 'next/navigation';
import { X } from '@phosphor-icons/react';
import {
  CATALOG_CONCENTRATION_OPTIONS,
  CATALOG_DUPE_OPTIONS,
  CATALOG_ORIGIN_OPTIONS,
  CATALOG_PRICE_OPTIONS,
  CatalogFacetSelect,
} from '@/components/catalog/CatalogFacetSelect';
import { CatalogSearchAutocomplete } from '@/components/catalog/CatalogSearchAutocomplete';
import {
  WEAR_CONTEXTS,
  isValidOriginFilter,
  isValidPriceTier,
  isValidWearContext,
} from '@/domain/catalog';
import {
  buildCatalogHref,
  formatDupeFilterLabel,
  isValidConcentration,
  parseDupeFilter,
  type CatalogPagination,
  type CatalogSearchFilters,
} from '@/domain/catalog-search';

type CatalogControlsProps = {
  filters: CatalogSearchFilters;
  pagination: CatalogPagination;
  totalCount: number;
};

export function CatalogControls({
  filters,
  pagination,
  totalCount,
}: CatalogControlsProps) {
  const router = useRouter();

  const wear = filters.wear ?? 'All';
  const origin = filters.origin ?? 'All';
  const price = filters.price ?? 'All';
  const concentration = filters.concentration ?? 'All';
  const dupe = filters.dupe ?? 'All';

  function navigateWith(overrides: {
    q?: string;
    wear?: string;
    origin?: string;
    price?: string;
    concentration?: string;
    dupe?: string;
  }) {
    const nextWear = overrides.wear ?? wear;
    const nextOrigin = overrides.origin ?? origin;
    const nextPrice = overrides.price ?? price;
    const nextConcentration = overrides.concentration ?? concentration;
    const nextDupe = overrides.dupe ?? dupe;
    const nextQ = overrides.q !== undefined ? overrides.q : (filters.q ?? '');

    const href = buildCatalogHref({
      q: nextQ || undefined,
      wear: nextWear !== 'All' && isValidWearContext(nextWear) ? nextWear : undefined,
      origin: nextOrigin !== 'All' && isValidOriginFilter(nextOrigin) ? nextOrigin : undefined,
      price: nextPrice !== 'All' && isValidPriceTier(nextPrice) ? nextPrice : undefined,
      concentration:
        nextConcentration !== 'All' && isValidConcentration(nextConcentration)
          ? nextConcentration
          : undefined,
      dupe: nextDupe !== 'All' ? parseDupeFilter(nextDupe) : undefined,
    });

    router.replace(href, { scroll: false });
  }

  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (filters.q) {
    activeChips.push({
      key: 'q',
      label: `“${filters.q}”`,
      onRemove: () => navigateWith({ q: '' }),
    });
  }
  if (filters.wear) {
    activeChips.push({
      key: 'wear',
      label: filters.wear,
      onRemove: () => navigateWith({ wear: 'All' }),
    });
  }
  if (filters.origin) {
    activeChips.push({
      key: 'origin',
      label: filters.origin === 'Global' ? 'All Global' : filters.origin,
      onRemove: () => navigateWith({ origin: 'All' }),
    });
  }
  if (filters.price) {
    activeChips.push({
      key: 'price',
      label: `Price: ${filters.price}`,
      onRemove: () => navigateWith({ price: 'All' }),
    });
  }
  if (filters.concentration) {
    activeChips.push({
      key: 'concentration',
      label: filters.concentration,
      onRemove: () => navigateWith({ concentration: 'All' }),
    });
  }
  if (filters.dupe) {
    activeChips.push({
      key: 'dupe',
      label: formatDupeFilterLabel(filters.dupe),
      onRemove: () => navigateWith({ dupe: 'All' }),
    });
  }

  const hasActiveFilters = activeChips.length > 0;
  const wearOptions = ['All', ...WEAR_CONTEXTS];
  const resultsSummary =
    pagination.totalPages > 1
      ? `Showing ${pagination.startItem.toLocaleString('en-US')}–${pagination.endItem.toLocaleString('en-US')} of ${pagination.totalItems.toLocaleString('en-US')} Fragrances`
      : `${pagination.totalItems.toLocaleString('en-US')} of ${totalCount.toLocaleString('en-US')} Fragrances`;

  return (
    <section
      className="discover-controls beli-controls"
      aria-label="Search and filter catalog"
    >
      <CatalogSearchAutocomplete
        initialQuery={filters.q ?? ''}
        onSubmitQuery={(submitted) => navigateWith({ q: submitted })}
        onClearQuery={() => {
          if (filters.q) navigateWith({ q: '' });
        }}
      />

      <div className="chip-scroll" role="group" aria-label="Tropical Wear Context filter">
        {wearOptions.map((ctx) => (
          <button
            key={ctx}
            type="button"
            className="filter-chip"
            aria-pressed={wear === ctx}
            onClick={() => navigateWith({ wear: ctx })}
          >
            {ctx}
          </button>
        ))}
      </div>

      <div className="sub-facets">
        <div className="facet-group">
          <CatalogFacetSelect
            ariaLabel="House origin tier"
            value={origin}
            options={CATALOG_ORIGIN_OPTIONS}
            onChange={(nextOrigin) => navigateWith({ origin: nextOrigin })}
          />

          <CatalogFacetSelect
            ariaLabel="PHP Price Tier"
            value={price}
            options={CATALOG_PRICE_OPTIONS}
            onChange={(nextPrice) => navigateWith({ price: nextPrice })}
          />

          <CatalogFacetSelect
            ariaLabel="Inspired-By status"
            value={dupe}
            options={CATALOG_DUPE_OPTIONS}
            onChange={(nextDupe) => navigateWith({ dupe: nextDupe })}
          />

          <CatalogFacetSelect
            ariaLabel="Concentration"
            value={concentration}
            options={CATALOG_CONCENTRATION_OPTIONS}
            onChange={(nextConcentration) =>
              navigateWith({ concentration: nextConcentration })
            }
          />
        </div>

        <div className="results-meta-row">
          {hasActiveFilters ? (
            <button
              type="button"
              className="clear-filters-btn"
              onClick={() =>
                navigateWith({
                  q: '',
                  wear: 'All',
                  origin: 'All',
                  price: 'All',
                  concentration: 'All',
                  dupe: 'All',
                })
              }
            >
              Clear all
            </button>
          ) : null}
          <span className="results-meta">{resultsSummary}</span>
        </div>
      </div>

      {hasActiveFilters ? (
        <div className="active-filters-row" aria-label="Active filters">
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              className="active-filter-chip"
              onClick={chip.onRemove}
              aria-label={`Remove filter ${chip.label}`}
            >
              <span>{chip.label}</span>
              <X size={11} weight="light" aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
