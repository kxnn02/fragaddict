'use client';

import { useRouter } from 'next/navigation';
import { CatalogSearchAutocomplete } from '@/components/catalog/CatalogSearchAutocomplete';
import {
  WEAR_CONTEXTS,
  isValidOriginFilter,
  isValidPriceTier,
  isValidWearContext,
  type WearContext,
} from '@/domain/catalog';
import {
  buildCatalogHref,
  parseDupeFilter,
  type DupeFilter,
} from '@/domain/catalog-search';
import {
  DISCOVER_SEARCH_PLACEHOLDER,
  buildDiscoverFilterHref,
  toggleWearContextFilter,
} from '@/domain/discover';

type DiscoverControlsProps = {
  initialQuery: string;
  initialWear: string;
  initialOrigin: string;
  initialPrice: string;
  initialDupe: DupeFilter | '';
};

export function DiscoverControls({
  initialQuery,
  initialWear,
  initialOrigin,
  initialPrice,
  initialDupe,
}: DiscoverControlsProps) {
  const router = useRouter();

  const wear = isValidWearContext(initialWear) ? initialWear : '';
  const hasActiveFilters = Boolean(
    initialQuery.trim() || wear || initialOrigin || initialPrice || initialDupe,
  );

  function handleWearToggle(clickedWear: WearContext) {
    const nextWear = toggleWearContextFilter(wear, clickedWear);
    const href = buildDiscoverFilterHref({
      q: initialQuery,
      wear: nextWear,
      origin: initialOrigin,
      price: initialPrice,
      dupe: initialDupe,
    });
    router.replace(href, { scroll: false });
  }

  function handleClearAll() {
    router.replace('/', { scroll: false });
  }

  function handleAutocompleteSubmit(submittedQuery: string) {
    const href = buildCatalogHref({
      q: submittedQuery || undefined,
      wear: wear || undefined,
      origin: isValidOriginFilter(initialOrigin) ? initialOrigin : undefined,
      price: isValidPriceTier(initialPrice) ? initialPrice : undefined,
      dupe: initialDupe ? parseDupeFilter(initialDupe) : undefined,
    });
    router.push(href);
  }

  return (
    <section
      className="discover-controls beli-controls discover-editorial-controls"
      aria-label="Search and filter by weather"
    >
      <CatalogSearchAutocomplete
        initialQuery={initialQuery}
        placeholder={DISCOVER_SEARCH_PLACEHOLDER}
        ariaLabel="Search fragrances, houses, or aliases"
        onSubmitQuery={handleAutocompleteSubmit}
        onClearQuery={() => {
          if (initialQuery) {
            router.replace(
              buildDiscoverFilterHref({
                q: '',
                wear,
                origin: initialOrigin,
                price: initialPrice,
                dupe: initialDupe,
              }),
              { scroll: false },
            );
          }
        }}
      />

      <div className="discover-best-for-row">
        <span className="discover-best-for-label" id="discover-best-for-label">
          Best for
        </span>
        <div
          className="chip-scroll"
          role="group"
          aria-labelledby="discover-best-for-label"
        >
          {WEAR_CONTEXTS.map((ctx) => (
            <button
              key={ctx}
              type="button"
              className="filter-chip"
              aria-pressed={wear === ctx}
              onClick={() => handleWearToggle(ctx)}
            >
              {ctx}
            </button>
          ))}
          {hasActiveFilters ? (
            <button
              type="button"
              className="clear-filters-btn"
              onClick={handleClearAll}
            >
              Clear filter
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
