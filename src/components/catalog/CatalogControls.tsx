'use client';

import { useRouter } from 'next/navigation';
import { Select } from '@base-ui/react/select';
import { CaretDown, Check, X } from '@phosphor-icons/react';
import { CatalogSearchAutocomplete } from '@/components/catalog/CatalogSearchAutocomplete';
import {
  CONCENTRATIONS,
  HOUSE_ORIGIN_TIERS,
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
  type CatalogSearchFilters,
} from '@/domain/catalog-search';

const ORIGIN_OPTIONS = [
  { value: 'All', label: 'All Houses' },
  ...HOUSE_ORIGIN_TIERS.map((tier) => ({ value: tier, label: tier })),
  { value: 'Global', label: 'All Global' },
] as const;

const PRICE_OPTIONS = [
  { value: 'All', label: 'All Tiers' },
  { value: '₱', label: '₱ (< ₱1k)' },
  { value: '₱₱', label: '₱₱ (₱1k–₱3k)' },
  { value: '₱₱₱', label: '₱₱₱ (₱3k–₱8k)' },
  { value: '₱₱₱₱', label: '₱₱₱₱ (₱8k+)' },
] as const;

const CONCENTRATION_OPTIONS = [
  { value: 'All', label: 'All Concentrations' },
  ...CONCENTRATIONS.map((c) => ({ value: c, label: c })),
] as const;

const DUPE_OPTIONS = [
  { value: 'All', label: 'All Dupe Status' },
  { value: 'has-dupes', label: 'Has Dupes' },
  { value: 'is-dupe', label: 'Is Dupe Of' },
  { value: 'any', label: 'Has or Is Dupe' },
] as const;

type CatalogControlsProps = {
  filters: CatalogSearchFilters;
  resultCount: number;
  totalCount: number;
};

function findOptionLabel(
  options: readonly { value: string; label: string }[],
  value: string,
): string {
  return options.find((opt) => opt.value === value)?.label ?? options[0].label;
}

type FilterSelectProps = {
  ariaLabel: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (nextValue: string) => void;
};

function FilterSelect({ ariaLabel, value, options, onChange }: FilterSelectProps) {
  return (
    <Select.Root
      value={value}
      onValueChange={(nextValue) => {
        if (typeof nextValue === 'string') {
          onChange(nextValue);
        }
      }}
    >
      <Select.Trigger className="facet-select-trigger" aria-label={ariaLabel}>
        <Select.Value>{() => findOptionLabel(options, value)}</Select.Value>
        <Select.Icon aria-hidden="true">
          <CaretDown size={12} weight="light" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner className="facet-select-positioner" sideOffset={4} align="start">
          <Select.Popup className="facet-select-popup">
            <Select.List>
              {options.map((opt) => (
                <Select.Item
                  key={opt.value}
                  value={opt.value}
                  className="facet-select-item"
                >
                  <Select.ItemText>{opt.label}</Select.ItemText>
                  <Select.ItemIndicator>
                    <Check size={13} weight="bold" />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}

export function CatalogControls({
  filters,
  resultCount,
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

  return (
    <section className="discover-controls" aria-label="Search and filter catalog">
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
          <FilterSelect
            ariaLabel="PHP Price Tier"
            value={price}
            options={PRICE_OPTIONS}
            onChange={(nextPrice) => navigateWith({ price: nextPrice })}
          />

          <FilterSelect
            ariaLabel="Concentration"
            value={concentration}
            options={CONCENTRATION_OPTIONS}
            onChange={(nextConcentration) =>
              navigateWith({ concentration: nextConcentration })
            }
          />

          <FilterSelect
            ariaLabel="House origin tier"
            value={origin}
            options={ORIGIN_OPTIONS}
            onChange={(nextOrigin) => navigateWith({ origin: nextOrigin })}
          />

          <FilterSelect
            ariaLabel="Inspired-By status"
            value={dupe}
            options={DUPE_OPTIONS}
            onChange={(nextDupe) => navigateWith({ dupe: nextDupe })}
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
          <span className="results-meta">
            {resultCount} of {totalCount} Fragrances
          </span>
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
