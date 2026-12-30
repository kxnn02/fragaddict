import Link from 'next/link';
import { CaretLeft, CaretRight } from '@phosphor-icons/react/ssr';
import {
  buildCatalogHref,
  getPaginationWindow,
  type CatalogPagination,
  type CatalogSearchFilters,
} from '@/domain/catalog-search';

type CatalogPaginationNavProps = {
  filters: CatalogSearchFilters;
  pagination: CatalogPagination;
};

export function CatalogPaginationNav({ filters, pagination }: CatalogPaginationNavProps) {
  if (pagination.totalPages <= 1) {
    return null;
  }

  const windowItems = getPaginationWindow(pagination.page, pagination.totalPages);

  return (
    <nav className="catalog-pagination" aria-label="Catalog pagination">
      <p className="catalog-pagination-summary">
        Page {pagination.page} of {pagination.totalPages} · Showing{' '}
        {pagination.startItem.toLocaleString('en-US')}–
        {pagination.endItem.toLocaleString('en-US')} of{' '}
        {pagination.totalItems.toLocaleString('en-US')}
      </p>

      <div className="catalog-pagination-controls">
        {pagination.hasPrev ? (
          <Link
            href={buildCatalogHref(filters, { page: pagination.page - 1 })}
            className="catalog-page-btn"
            rel="prev"
          >
            <CaretLeft size={14} weight="light" aria-hidden="true" />
            <span>Previous</span>
          </Link>
        ) : (
          <span className="catalog-page-btn is-disabled" aria-disabled="true">
            <CaretLeft size={14} weight="light" aria-hidden="true" />
            <span>Previous</span>
          </span>
        )}

        <div className="catalog-page-numbers">
          {windowItems.map((entry, idx) =>
            entry === 'ellipsis' ? (
              <span
                key={`ellipsis-${idx}`}
                className="catalog-page-ellipsis"
                aria-hidden="true"
              >
                &hellip;
              </span>
            ) : entry === pagination.page ? (
              <span
                key={entry}
                className="catalog-page-num is-current"
                aria-current="page"
              >
                {entry}
              </span>
            ) : (
              <Link
                key={entry}
                href={buildCatalogHref(filters, { page: entry })}
                className="catalog-page-num"
                aria-label={`Page ${entry}`}
              >
                {entry}
              </Link>
            ),
          )}
        </div>

        {pagination.hasNext ? (
          <Link
            href={buildCatalogHref(filters, { page: pagination.page + 1 })}
            className="catalog-page-btn"
            rel="next"
          >
            <span>Next</span>
            <CaretRight size={14} weight="light" aria-hidden="true" />
          </Link>
        ) : (
          <span className="catalog-page-btn is-disabled" aria-disabled="true">
            <span>Next</span>
            <CaretRight size={14} weight="light" aria-hidden="true" />
          </span>
        )}
      </div>
    </nav>
  );
}
