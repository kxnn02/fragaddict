import type { Metadata } from 'next';
import Link from 'next/link';
import { CaretLeft } from '@phosphor-icons/react/ssr';
import { CatalogControls } from '@/components/catalog/CatalogControls';
import { CatalogSpecimenCard } from '@/components/discover/CatalogSpecimenCard';
import { searchCatalog } from '@/db/queries/catalog';
import {
  buildCatalogMetaDescription,
  buildCatalogPageTitle,
  hasActiveCatalogFilters,
  parseCatalogSearchParams,
} from '@/domain/catalog-search';

export const dynamic = 'force-dynamic';

type CatalogPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({
  searchParams,
}: CatalogPageProps): Promise<Metadata> {
  const filters = parseCatalogSearchParams(await searchParams);
  const title = buildCatalogPageTitle(filters);
  const description = buildCatalogMetaDescription(filters);

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'website',
    },
  };
}

export default async function CatalogPage({ searchParams }: CatalogPageProps) {
  const filters = parseCatalogSearchParams(await searchParams);
  const { items, totalPublished } = await searchCatalog(filters);
  const hasFilters = hasActiveCatalogFilters(filters);

  return (
    <>
      <div className="detail-topbar">
        <Link href="/" className="back-btn">
          <CaretLeft size={15} weight="light" aria-hidden="true" />
          <span>Back to Discover</span>
        </Link>
        <span className="detail-route-meta">/catalog</span>
      </div>

      <header className="catalog-header">
        <h1 className="catalog-title">Catalog</h1>
        <p className="catalog-subtitle">
          Typo-tolerant search across published Houses, Fragrances, and aliases.
        </p>
      </header>

      <CatalogControls
        filters={filters}
        resultCount={items.length}
        totalCount={totalPublished}
      />

      <section className="catalog-grid" aria-label="Catalog search results">
        {items.length > 0 ? (
          items.map((item) => <CatalogSpecimenCard key={item.id} item={item} />)
        ) : (
          <div className="catalog-empty">
            <p>
              {filters.q
                ? `No published Fragrances match “${filters.q}” with the selected filters.`
                : 'No published Fragrances match those filters yet.'}{' '}
              Try clearing a Price Tier, Concentration, Wear Context, House origin, or Inspired-By
              filter.
            </p>
            {hasFilters ? (
              <Link href="/catalog" className="btn-secondary">
                Clear all filters
              </Link>
            ) : null}
          </div>
        )}
      </section>
    </>
  );
}
