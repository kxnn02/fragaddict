import type { Metadata } from 'next';
import Link from 'next/link';
import { CaretLeft } from '@phosphor-icons/react/ssr';
import '@/styles/beli-discover-catalog.css';
import {
  getCatalogFacetCounts,
  getFragranceScoreSummaries,
} from '@/app/_lib/discover-catalog-metrics';
import { CatalogControls } from '@/components/catalog/CatalogControls';
import { CatalogFacetSidebar } from '@/components/catalog/CatalogFacetSidebar';
import { CatalogPaginationNav } from '@/components/catalog/CatalogPaginationNav';
import { DiscoverSpecimenBoard } from '@/components/discover/DiscoverSpecimenBoard';
import { CatalogShelfQuickAddProvider } from '@/components/shelf/CatalogShelfQuickAdd';
import { CatalogSubmitTrigger } from '@/components/submissions/CatalogSubmitTrigger';
import { searchCatalog } from '@/db/queries/catalog';
import { getViewerShelfEntryBadges } from '@/db/queries/shelf';
import {
  CATALOG_PAGE_SIZE,
  buildCatalogMetaDescription,
  buildCatalogPageTitle,
  hasActiveCatalogFilters,
  parseCatalogSearchParams,
  parsePageParam,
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
  const rawParams = await searchParams;
  const filters = parseCatalogSearchParams(rawParams);
  const requestedPage = parsePageParam(rawParams.page);

  const [{ items, totalPublished, pagination }, viewer, facetCounts] = await Promise.all([
    searchCatalog(filters, { page: requestedPage, pageSize: CATALOG_PAGE_SIZE }),
    getViewerContext(),
    getCatalogFacetCounts(filters),
  ]);
  const hasFilters = hasActiveCatalogFilters(filters);

  const viewerAuth = toViewerShelfAuthState(viewer);
  const itemIds = items.map((item) => item.id);

  const [initialShelfEntries, scoresById] = await Promise.all([
    viewer.collector
      ? getViewerShelfEntryBadges(viewer.collector.id, itemIds)
      : Promise.resolve([]),
    getFragranceScoreSummaries(itemIds),
  ]);

  const rankOffset = (pagination.page - 1) * pagination.pageSize;
  const toolbarLabel =
    pagination.totalItems === 0
      ? 'No matching Fragrances'
      : pagination.totalPages > 1
        ? `Page ${pagination.page} of ${pagination.totalPages}`
        : `${pagination.totalItems.toLocaleString('en-US')} ${pagination.totalItems === 1 ? 'Fragrance' : 'Fragrances'}`;

  return (
    <>
      <div className="detail-topbar">
        <Link href="/" className="back-btn">
          <CaretLeft size={15} weight="light" aria-hidden="true" />
          <span>Back to Discover</span>
        </Link>
        <nav className="detail-breadcrumb" aria-label="Breadcrumb">
          <span aria-current="page">
            {totalPublished.toLocaleString('en-US')} published Fragrances
          </span>
        </nav>
      </div>

      <header className="catalog-header beli-catalog-header">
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
        pagination={pagination}
        totalCount={totalPublished}
      />

      <div className="beli-catalog-shell">
        <CatalogFacetSidebar filters={filters} counts={facetCounts} />

        <div className="beli-catalog-main">
          <CatalogShelfQuickAddProvider
            viewerAuth={viewerAuth}
            initialEntries={initialShelfEntries}
          >
            <DiscoverSpecimenBoard
              items={items}
              scoresById={scoresById}
              defaultView="grid"
              rankOffset={rankOffset}
              ariaLabel="Catalog search results"
              toolbarLabel={toolbarLabel}
              enableQuickShelf
              emptyState={
                <div className="catalog-empty beli-empty-recovery">
                  <h2 className="beli-empty-recovery-title">
                    {filters.q
                      ? `No published matches for “${filters.q}”`
                      : 'No published Fragrances match those filters'}
                  </h2>
                  <p className="beli-empty-recovery-copy">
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
                  <div className="beli-empty-recovery-links" aria-label="Quick catalog jumps">
                    <Link
                      href="/catalog?origin=Filipino+Artisan"
                      className="beli-empty-quick-link"
                    >
                      Browse Filipino Artisan
                    </Link>
                    <Link
                      href="/catalog?origin=Middle+Eastern"
                      className="beli-empty-quick-link"
                    >
                      Browse Middle Eastern
                    </Link>
                    <Link
                      href="/catalog?wear=Commute+%2F+Heat"
                      className="beli-empty-quick-link"
                    >
                      Commute / Heat Picks
                    </Link>
                  </div>
                </div>
              }
            />
          </CatalogShelfQuickAddProvider>

          <CatalogPaginationNav filters={filters} pagination={pagination} />
        </div>
      </div>
    </>
  );
}
