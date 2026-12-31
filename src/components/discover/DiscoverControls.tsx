'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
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
  parseDupeFilter,
  type DupeFilter,
} from '@/domain/catalog-search';

type DiscoverControlsProps = {
  initialQuery: string;
  initialWear: string;
  initialOrigin: string;
  initialPrice: string;
  initialDupe: DupeFilter | '';
  resultCount: number;
  totalMatched: number;
  totalCount: number;
};

type FilterState = {
  q: string;
  wear: string;
  origin: string;
  price: string;
  dupe: string;
};

function buildDiscoverHref(next: FilterState): string {
  const params = new URLSearchParams();
  if (next.q.trim()) params.set('q', next.q.trim());
  if (next.wear && next.wear !== 'All') params.set('wear', next.wear);
  if (next.origin && next.origin !== 'All') params.set('origin', next.origin);
  if (next.price && next.price !== 'All') params.set('price', next.price);
  if (next.dupe && next.dupe !== 'All') {
    const parsedDupe = parseDupeFilter(next.dupe);
    if (parsedDupe) params.set('dupe', parsedDupe);
  }
  const qs = params.toString();
  return qs ? `/?${qs}` : '/';
}

export function DiscoverControls({
  initialQuery,
  initialWear,
  initialOrigin,
  initialPrice,
  initialDupe,
  resultCount,
  totalMatched,
  totalCount,
}: DiscoverControlsProps) {
  const router = useRouter();

  const wear = initialWear || 'All';
  const origin = initialOrigin || 'All';
  const price = initialPrice || 'All';
  const dupe = initialDupe || 'All';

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
      dupe: dupe !== 'All' ? parseDupeFilter(dupe) : undefined,
    });
    router.push(href);
  }

  const catalogJumpHref = buildCatalogHref({
    q: initialQuery || undefined,
    wear: isValidWearContext(wear) ? wear : undefined,
    origin: isValidOriginFilter(origin) ? origin : undefined,
    price: isValidPriceTier(price) ? price : undefined,
    dupe: dupe !== 'All' ? parseDupeFilter(dupe) : undefined,
  });

  const hasActiveFilters = Boolean(
    initialQuery.trim() || wear !== 'All' || origin !== 'All' || price !== 'All' || dupe !== 'All',
  );

  const wearOptions = ['All', ...WEAR_CONTEXTS];
  const resultsSummary =
    resultCount < totalMatched
      ? `Showing ${resultCount.toLocaleString('en-US')} of ${totalMatched.toLocaleString('en-US')} Fragrances`
      : `${resultCount.toLocaleString('en-US')} of ${totalCount.toLocaleString('en-US')} Fragrances`;

  return (
    <section
      className="discover-controls beli-controls"
      aria-label="Search and filter catalog"
    >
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
        </div>

        <div className="results-meta-row">
          {hasActiveFilters ? (
            <button
              type="button"
              className="clear-filters-btn"
              onClick={() => {
                navigateWith({ q: '', wear: 'All', origin: 'All', price: 'All', dupe: 'All' });
              }}
            >
              Clear all
            </button>
          ) : null}
          <Link href={catalogJumpHref} className="catalog-jump-link">
            Full catalog
          </Link>
          <span className="results-meta">{resultsSummary}</span>
        </div>
      </div>
    </section>
  );
}
