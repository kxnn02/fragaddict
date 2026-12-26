import Link from 'next/link';
import { CatalogSpecimenCard } from '@/components/discover/CatalogSpecimenCard';
import { DiscoverControls } from '@/components/discover/DiscoverControls';
import { getDiscoverCatalog } from '@/db/queries/catalog';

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

  const { items, totalPublished } = await getDiscoverCatalog({
    q,
    wear,
    origin,
    price,
    dupe,
  });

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

      <section className="catalog-grid" aria-label="Fragrance catalog">
        {items.length > 0 ? (
          items.map((item) => <CatalogSpecimenCard key={item.id} item={item} />)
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
