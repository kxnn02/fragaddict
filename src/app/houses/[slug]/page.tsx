import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CaretLeft } from '@phosphor-icons/react/ssr';
import { ReferenceLinksBox } from '@/components/detail/ReferenceLinksBox';
import { CatalogSpecimenCard } from '@/components/discover/CatalogSpecimenCard';
import { CatalogShelfQuickAddProvider } from '@/components/shelf/CatalogShelfQuickAdd';
import { getHouseDetailBySlug } from '@/db/queries/catalog';
import { getViewerShelfEntryBadges } from '@/db/queries/shelf';
import { formatPriceTierRange, truncateMetaDescription } from '@/domain/catalog';
import { toViewerShelfAuthState } from '@/domain/shelf';
import { getViewerContext } from '@/lib/session';

export const dynamic = 'force-dynamic';

const loadHouse = cache(getHouseDetailBySlug);

type HousePageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: HousePageProps): Promise<Metadata> {
  const { slug } = await params;
  const house = await loadHouse(slug);

  if (!house) {
    return {
      title: 'House Not Found',
      robots: { index: false, follow: false },
    };
  }

  const title = `${house.name} (${house.originTier})`;
  const description = truncateMetaDescription(
    `${house.name} — ${house.originTier} perfumery from ${house.country}. ${house.summary}`,
  );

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

export default async function HouseDetailPage({ params }: HousePageProps) {
  const { slug } = await params;
  const [house, viewer] = await Promise.all([loadHouse(slug), getViewerContext()]);

  if (!house) {
    notFound();
  }

  const viewerAuth = toViewerShelfAuthState(viewer);

  const initialShelfEntries = viewer.collector
    ? await getViewerShelfEntryBadges(
        viewer.collector.id,
        house.fragrances.map((item) => item.id),
      )
    : [];

  const count = house.fragrances.length;
  const priceRange = formatPriceTierRange(house.fragrances.map((item) => item.priceTier));
  const hasReferences = house.sources.length > 0 || house.whereToSniff.length > 0;

  return (
    <>
      <div className="detail-topbar">
        <Link href="/" className="back-btn">
          <CaretLeft size={15} weight="light" aria-hidden="true" />
          <span>Back to Discover</span>
        </Link>
        <nav className="detail-breadcrumb" aria-label="Breadcrumb">
          <Link href="/catalog" className="detail-breadcrumb-link">
            Catalog
          </Link>
          <span className="detail-breadcrumb-sep" aria-hidden="true">
            /
          </span>
          <span aria-current="page">{house.originTier}</span>
        </nav>
      </div>

      <header className="house-header">
        <div className="detail-house-row">
          <span className="origin-pill">{house.originTier}</span>
          <span>{house.country}</span>
          {house.foundedYear ? <span className="tabular">Est. {house.foundedYear}</span> : null}
        </div>

        <h1 className="house-title">{house.name}</h1>

        <p className="prose">{house.summary}</p>

        <div className="spec-ledger">
          <div className="spec-cell">
            <span className="spec-label">Origin Classification</span>
            <span className="spec-val">{house.originTier}</span>
          </div>
          <div className="spec-cell">
            <span className="spec-label">Published Lineup</span>
            <span className="spec-val">
              {count} {count === 1 ? 'Fragrance' : 'Fragrances'}
            </span>
          </div>
          <div className="spec-cell">
            <span className="spec-label">Price Tier Range</span>
            <span className="spec-val">{priceRange}</span>
          </div>
        </div>
      </header>

      {hasReferences ? (
        <section className="house-references" aria-label="Official House and Where to Sniff">
          <ReferenceLinksBox sources={house.sources} whereToSniff={house.whereToSniff} />
        </section>
      ) : null}

      <section className="house-lineup" aria-label="Published Fragrance Lineup">
        <div className="house-lineup-head">
          <h2 className="section-title">Published Fragrance Lineup</h2>
          <span className="results-meta">
            {count} {count === 1 ? 'Fragrance' : 'Fragrances'}
          </span>
        </div>

        <CatalogShelfQuickAddProvider
          viewerAuth={viewerAuth}
          initialEntries={initialShelfEntries}
        >
          <div className="catalog-grid">
            {house.fragrances.length > 0 ? (
              house.fragrances.map((item) => (
                <CatalogSpecimenCard key={item.id} item={item} enableQuickShelf />
              ))
            ) : (
              <div className="catalog-empty">
                <p>No published Fragrances are cataloged for {house.name} yet.</p>
                <Link href="/" className="btn-secondary">
                  Browse Discover
                </Link>
              </div>
            )}
          </div>
        </CatalogShelfQuickAddProvider>
      </section>
    </>
  );
}
