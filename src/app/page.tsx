import Link from 'next/link';
import { CatalogSpecimenCard } from '@/components/discover/CatalogSpecimenCard';
import { DiscoverControls } from '@/components/discover/DiscoverControls';
import { CatalogShelfQuickAddProvider } from '@/components/shelf/CatalogShelfQuickAdd';
import { getDiscoverCatalog } from '@/db/queries/catalog';
import { getViewerShelfEntryBadges } from '@/db/queries/shelf';
import type { ViewerShelfAuthState } from '@/domain/shelf';
import { getViewerContext } from '@/lib/session';

export const dynamic = 'force-dynamic';

type HomePageProps = {
  searchParams: Promise<{
    q?: string | string[];
    wear?: string | string[];
    origin?: string | string[];
    price?: string | string[];
    dupe?: string | string[];
  }>;
};

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

export default async function DiscoverPage({ searchParams }: HomePageProps) {
  const params = await searchParams;
  const q = firstParam(params.q);
  const wear = firstParam(params.wear);
  const origin = firstParam(params.origin);
  const price = firstParam(params.price);
  const dupe = firstParam(params.dupe) === '1';

  const [{ items, totalPublished }, viewer] = await Promise.all([
    getDiscoverCatalog({
      q,
      wear,
      origin,
      price,
      dupe,
    }),
    getViewerContext(),
  ]);

  const viewerAuth: ViewerShelfAuthState = !viewer.session
    ? { kind: 'signed-out' }
    : !viewer.collector
      ? { kind: 'needs-onboarding' }
      : { kind: 'collector', handle: viewer.collector.handle };

  const initialShelfEntries = viewer.collector
    ? await getViewerShelfEntryBadges(
        viewer.collector.id,
        items.map((item) => item.id),
      )
    : [];

  const hasActiveFilters = Boolean(q || wear || origin || price || dupe);

  return (
    <>
      <h1 className="sr-only">Discover Philippine, Middle Eastern, and Global Fragrances</h1>
      <DiscoverControls
        initialQuery={q}
        initialWear={wear}
        initialOrigin={origin}
        initialPrice={price}
        initialDupe={dupe}
        resultCount={items.length}
        totalCount={totalPublished}
      />

      <CatalogShelfQuickAddProvider
        viewerAuth={viewerAuth}
        initialEntries={initialShelfEntries}
      >
        <section className="catalog-grid" aria-label="Fragrance catalog">
          {items.length > 0 ? (
            items.map((item) => (
              <CatalogSpecimenCard key={item.id} item={item} enableQuickShelf />
            ))
          ) : (
            <div className="catalog-empty">
              <p>
                No published Fragrances match those filters yet. Try clearing a Wear Context, Origin,
                or Price Tier filter.
              </p>
              {hasActiveFilters ? (
                <Link href="/" className="btn-secondary">
                  Clear all filters
                </Link>
              ) : null}
            </div>
          )}
        </section>
      </CatalogShelfQuickAddProvider>

      <section className="shelf-nudge" aria-label="Build your Shelf">
        <div>
          <h2>Build a shareable Philippine Shelf</h2>
          <p>
            Log Full Bottles, Decants, and Samples, then share a clean /@handle card on
            r/fragheadph, Facebook groups, or TikTok.
          </p>
        </div>
        <Link href="/shelf" className="btn-primary">
          Open Your Shelf
        </Link>
      </section>
    </>
  );
}
