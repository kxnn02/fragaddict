'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Select } from '@base-ui/react/select';
import { Toggle } from '@base-ui/react/toggle';
import { CaretDown, Check, MagnifyingGlass, X } from '@phosphor-icons/react';
import { WEAR_CONTEXTS } from '@/domain/catalog';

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
  const [query, setQuery] = useState(initialQuery);
  const [prevInitialQuery, setPrevInitialQuery] = useState(initialQuery);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (initialQuery !== prevInitialQuery) {
    setPrevInitialQuery(initialQuery);
    setQuery(initialQuery);
  }

  const wear = initialWear || 'All';
  const origin = initialOrigin || 'All';
  const price = initialPrice || 'All';
  const dupe = initialDupe;

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  function navigateWith(overrides: Partial<FilterState>) {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const next: FilterState = {
      q: overrides.q ?? query,
      wear: overrides.wear ?? wear,
      origin: overrides.origin ?? origin,
      price: overrides.price ?? price,
      dupe: overrides.dupe ?? dupe,
    };
    router.replace(buildDiscoverHref(next), { scroll: false });
  }

  function handleQueryChange(nextValue: string) {
    setQuery(nextValue);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      router.replace(
        buildDiscoverHref({ q: nextValue, wear, origin, price, dupe }),
        { scroll: false },
      );
    }, 180);
  }

  const hasActiveFilters = Boolean(
    query.trim() || wear !== 'All' || origin !== 'All' || price !== 'All' || dupe,
  );

  const wearOptions = ['All', ...WEAR_CONTEXTS];

  return (
    <section className="discover-controls" aria-label="Search and filter catalog">
      <div className="search-wrap">
        <span className="search-icon" aria-hidden="true">
          <MagnifyingGlass size={16} weight="light" />
        </span>
        <input
          type="search"
          className="search-input"
          aria-label="Search catalog"
          placeholder="Search House, Fragrance, or note…"
          value={query}
          onChange={(e) => handleQueryChange(e.target.value)}
          autoComplete="off"
        />
        {query ? (
          <button
            type="button"
            className="search-clear"
            aria-label="Clear search"
            onClick={() => {
              setQuery('');
              navigateWith({ q: '' });
            }}
          >
            <X size={14} weight="light" />
          </button>
        ) : null}
      </div>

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
              <Select.Positioner sideOffset={4} align="start">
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
              <Select.Positioner sideOffset={4} align="start">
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
                setQuery('');
                navigateWith({ q: '', wear: 'All', origin: 'All', price: 'All', dupe: false });
              }}
            >
              Clear all
            </button>
          ) : null}
          <span className="results-meta">
            {resultCount} of {totalCount} Fragrances
          </span>
        </div>
      </div>
    </section>
  );
}
