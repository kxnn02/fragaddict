import type { Metadata } from 'next';
import Link from 'next/link';
import { CaretLeft } from '@phosphor-icons/react/ssr';
import { CatalogControls } from '@/components/catalog/CatalogControls';
import { CatalogSpecimenCard } from '@/components/discover/CatalogSpecimenCard';
import { CatalogShelfQuickAddProvider } from '@/components/shelf/CatalogShelfQuickAdd';
import { CatalogSubmitTrigger } from '@/components/submissions/CatalogSubmitTrigger';
import { searchCatalog } from '@/db/queries/catalog';
import { getViewerShelfEntryBadges } from '@/db/queries/shelf';
import {
  buildCatalogMetaDescription,
  buildCatalogPageTitle,
  hasActiveCatalogFilters,
  parseCatalogSearchParams,
} from '@/domain/catalog-search';
import { toViewerShelfAuthState } from '@/domain/shelf';
import { getViewerContext } from '@/lib/session';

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
  const [{ items, totalPublished }, viewer] = await Promise.all([
    searchCatalog(filters),
    getViewerContext(),
  ]);
  const hasFilters = hasActiveCatalogFilters(filters);

  const viewerAuth = toViewerShelfAuthState(viewer);

  const initialShelfEntries = viewer.collector
    ? await getViewerShelfEntryBadges(
        viewer.collector.id,
        items.map((item) => item.id),
      )
    : [];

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
        <div className="catalog-header-row">
          <div>
            <h1 className="catalog-title">Catalog</h1>
            <p className="catalog-subtitle">
              Typo-tolerant search across published Houses, Fragrances, and aliases.
            </p>
          </div>
          <CatalogSubmitTrigger
            viewerAuth={viewerAuth}
            initialQuery={filters.q ?? ''}
            variant="secondary"
            label="Submit missing Fragrance"
          />
        </div>
      </header>

      <CatalogControls
        filters={filters}
        resultCount={items.length}
        totalCount={totalPublished}
      />

      <CatalogShelfQuickAddProvider
        viewerAuth={viewerAuth}
        initialEntries={initialShelfEntries}
      >
        <section className="catalog-grid" aria-label="Catalog search results">
          {items.length > 0 ? (
            items.map((item) => (
              <CatalogSpecimenCard key={item.id} item={item} enableQuickShelf />
            ))
          ) : (
            <div className="catalog-empty">
              <p>
                {filters.q
                  ? `No published Fragrances match “${filters.q}” with the selected filters.`
                  : 'No published Fragrances match those filters yet.'}{' '}
                You can submit a missing Fragrance to add it immediately to your own Shelf as
                Pending, or adjust your filters.
              </p>
              <div className="catalog-empty-actions">
                <CatalogSubmitTrigger
                  viewerAuth={viewerAuth}
                  initialQuery={filters.q ?? ''}
                  variant="primary"
                />
                {hasFilters ? (
                  <Link href="/catalog" className="btn-secondary">
                    Clear all filters
                  </Link>
                ) : null}
              </div>
            </div>
          )}
        </section>
      </CatalogShelfQuickAddProvider>
    </>
  );
}
