'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Select } from '@base-ui/react/select';
import { Toggle } from '@base-ui/react/toggle';
import { CaretDown, Check } from '@phosphor-icons/react';
import { CatalogSearchAutocomplete } from '@/components/catalog/CatalogSearchAutocomplete';
import {
  WEAR_CONTEXTS,
  isValidOriginFilter,
  isValidPriceTier,
  isValidWearContext,
} from '@/domain/catalog';
import { buildCatalogHref } from '@/domain/catalog-search';

const ORIGIN_OPTIONS = [
  { value: 'All', label: 'All Houses' },
  { value: 'Filipino Artisan', label: 'Filipino Artisan' },
  { value: 'Filipino Inspired-By', label: 'Filipino Inspired-By' },
  { value: 'Middle Eastern', label: 'Middle Eastern' },
  { value: 'Global', label: 'Global Designer & Niche' },
] as const;

const PRICE_OPTIONS = [
  { value: 'All', label: 'All Tiers' },
  { value: '₱', label: '₱ (< ₱1k)' },
  { value: '₱₱', label: '₱₱ (₱1k–₱3k)' },
  { value: '₱₱₱', label: '₱₱₱ (₱3k–₱8k)' },
  { value: '₱₱₱₱', label: '₱₱₱₱ (₱8k+)' },
] as const;

type DiscoverControlsProps = {
  initialQuery: string;
  initialWear: string;
  initialOrigin: string;
  initialPrice: string;
  initialDupe: boolean;
  resultCount: number;
  totalCount: number;
};

type FilterState = {
  q: string;
  wear: string;
  origin: string;
  price: string;
  dupe: boolean;
};

function buildDiscoverHref(next: FilterState): string {
  const params = new URLSearchParams();
  if (next.q.trim()) params.set('q', next.q.trim());
  if (next.wear && next.wear !== 'All') params.set('wear', next.wear);
  if (next.origin && next.origin !== 'All') params.set('origin', next.origin);
  if (next.price && next.price !== 'All') params.set('price', next.price);
  if (next.dupe) params.set('dupe', '1');
  const qs = params.toString();
  return qs ? `/?${qs}` : '/';
}

function findOptionLabel(
  options: readonly { value: string; label: string }[],
  value: string,
): string {
  return options.find((opt) => opt.value === value)?.label ?? options[0].label;
}

export function DiscoverControls({
  initialQuery,
  initialWear,
  initialOrigin,
  initialPrice,
  initialDupe,
  resultCount,
  totalCount,
}: DiscoverControlsProps) {
  const router = useRouter();

  const wear = initialWear || 'All';
  const origin = initialOrigin || 'All';
  const price = initialPrice || 'All';
  const dupe = initialDupe;

  function navigateWith(overrides: Partial<FilterState>) {
    const next: FilterState = {
      q: overrides.q ?? initialQuery,
      wear: overrides.wear ?? wear,
      origin: overrides.origin ?? origin,
      price: overrides.price ?? price,
      dupe: overrides.dupe ?? dupe,
    };
    router.replace(buildDiscoverHref(next), { scroll: false });
  }

  function handleAutocompleteSubmit(submittedQuery: string) {
    const href = buildCatalogHref({
      q: submittedQuery || undefined,
      wear: isValidWearContext(wear) ? wear : undefined,
      origin: isValidOriginFilter(origin) ? origin : undefined,
      price: isValidPriceTier(price) ? price : undefined,
      dupe: dupe ? 'any' : undefined,
    });
    router.push(href);
  }

  const catalogJumpHref = buildCatalogHref({
    q: initialQuery || undefined,
    wear: isValidWearContext(wear) ? wear : undefined,
    origin: isValidOriginFilter(origin) ? origin : undefined,
    price: isValidPriceTier(price) ? price : undefined,
    dupe: dupe ? 'any' : undefined,
  });

  const hasActiveFilters = Boolean(
    initialQuery.trim() || wear !== 'All' || origin !== 'All' || price !== 'All' || dupe,
  );

  const wearOptions = ['All', ...WEAR_CONTEXTS];

  return (
    <section className="discover-controls" aria-label="Search and filter catalog">
      <CatalogSearchAutocomplete
        initialQuery={initialQuery}
        onSubmitQuery={handleAutocompleteSubmit}
        onClearQuery={() => {
          if (initialQuery) navigateWith({ q: '' });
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
          <Select.Root
            value={origin}
            onValueChange={(nextValue) => {
              if (typeof nextValue === 'string') {
                navigateWith({ origin: nextValue });
              }
            }}
          >
            <Select.Trigger className="facet-select-trigger" aria-label="House origin tier">
              <Select.Value>
                {() => findOptionLabel(ORIGIN_OPTIONS, origin)}
              </Select.Value>
              <Select.Icon aria-hidden="true">
                <CaretDown size={12} weight="light" />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner className="facet-select-positioner" sideOffset={4} align="start">
                <Select.Popup className="facet-select-popup">
                  <Select.List>
                    {ORIGIN_OPTIONS.map((opt) => (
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

          <Select.Root
            value={price}
            onValueChange={(nextValue) => {
              if (typeof nextValue === 'string') {
                navigateWith({ price: nextValue });
              }
            }}
          >
            <Select.Trigger className="facet-select-trigger" aria-label="PHP Price Tier">
              <Select.Value>
                {() => findOptionLabel(PRICE_OPTIONS, price)}
              </Select.Value>
              <Select.Icon aria-hidden="true">
                <CaretDown size={12} weight="light" />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner className="facet-select-positioner" sideOffset={4} align="start">
                <Select.Popup className="facet-select-popup">
                  <Select.List>
                    {PRICE_OPTIONS.map((opt) => (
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

          <Toggle
            className="facet-toggle"
            pressed={dupe}
            onPressedChange={(pressed) => navigateWith({ dupe: pressed })}
          >
            Has / Is Dupe
          </Toggle>
        </div>

        <div className="results-meta-row">
          {hasActiveFilters ? (
            <button
              type="button"
              className="clear-filters-btn"
              onClick={() => {
                navigateWith({ q: '', wear: 'All', origin: 'All', price: 'All', dupe: false });
              }}
            >
              Clear all
            </button>
          ) : null}
          <Link href={catalogJumpHref} className="catalog-jump-link">
            All filters
          </Link>
          <span className="results-meta">
            {resultCount} of {totalCount} Fragrances
          </span>
        </div>
      </div>
    </section>
  );
}
