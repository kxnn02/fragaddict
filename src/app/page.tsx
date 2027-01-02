import Link from 'next/link';
import { ArrowRight } from '@phosphor-icons/react/ssr';
import '@/styles/beli-discover-catalog.css';
import '@/styles/discover-editorial.css';
import { getFragranceScoreSummaries } from '@/app/_lib/discover-catalog-metrics';
import { DiscoverControls } from '@/components/discover/DiscoverControls';
import { DiscoverSpecimenBoard } from '@/components/discover/DiscoverSpecimenBoard';
import { FilipinoHousesSpotlight } from '@/components/discover/FilipinoHousesSpotlight';
import { PopularAlternativesStrip } from '@/components/discover/PopularAlternativesStrip';
import { CatalogShelfQuickAddProvider } from '@/components/shelf/CatalogShelfQuickAdd';
import {
  getDiscoverCatalog,
  getFilipinoHousesSpotlight,
  getPopularAlternatives,
} from '@/db/queries/catalog';
import { getViewerShelfEntryBadges } from '@/db/queries/shelf';
import {
  isValidOriginFilter,
  isValidPriceTier,
  isValidWearContext,
} from '@/domain/catalog';
import {
  DISCOVER_CURATED_LIMIT,
  buildCatalogHref,
  parseDupeFilter,
} from '@/domain/catalog-search';
import { toViewerShelfAuthState } from '@/domain/shelf';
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
  const dupe = parseDupeFilter(firstParam(params.dupe));

  const hasActiveFilters = Boolean(q || wear || origin || price || dupe);

  const [{ items, totalPublished, totalMatched }, viewer, filipinoHouses, popularAlternatives] =
    await Promise.all([
      getDiscoverCatalog(
        {
          q,
          wear,
          origin,
          price,
          dupe,
        },
        { limit: DISCOVER_CURATED_LIMIT },
      ),
      getViewerContext(),
      hasActiveFilters ? Promise.resolve([]) : getFilipinoHousesSpotlight(3),
      hasActiveFilters ? Promise.resolve([]) : getPopularAlternatives(4),
    ]);

  const viewerAuth = toViewerShelfAuthState(viewer);
  const itemIds = items.map((item) => item.id);

  const [initialShelfEntries, scoresById] = await Promise.all([
    viewer.collector
      ? getViewerShelfEntryBadges(viewer.collector.id, itemIds)
      : Promise.resolve([]),
    getFragranceScoreSummaries(itemIds),
  ]);

  const hasMoreFilteredMatches = hasActiveFilters && totalMatched > items.length;
  const catalogBridgeHref = hasMoreFilteredMatches
    ? buildCatalogHref({
        q: q || undefined,
        wear: isValidWearContext(wear) ? wear : undefined,
        origin: isValidOriginFilter(origin) ? origin : undefined,
        price: isValidPriceTier(price) ? price : undefined,
        dupe,
      })
    : '/catalog';

  const catalogBridgeLabel = hasMoreFilteredMatches
    ? `Browse all ${totalMatched.toLocaleString('en-US')} matching fragrances`
    : `Browse all ${totalPublished.toLocaleString('en-US')} fragrances`;

  const catalogBridgeSummary = !hasActiveFilters
    ? `Showing ${items.length.toLocaleString('en-US')} featured picks out of ${totalPublished.toLocaleString('en-US')} fragrances in the catalog.`
    : totalMatched === 0
      ? `Browse all ${totalPublished.toLocaleString('en-US')} fragrances in the catalog.`
      : hasMoreFilteredMatches
        ? `Showing ${items.length.toLocaleString('en-US')} of ${totalMatched.toLocaleString('en-US')} matching fragrances.`
        : `Showing all ${totalMatched.toLocaleString('en-US')} matching ${totalMatched === 1 ? 'fragrance' : 'fragrances'}.`;

  const toolbarLabel = hasActiveFilters
    ? isValidWearContext(wear)
      ? `Best for ${wear}`
      : 'Filtered picks'
    : 'Featured in the Catalog';

  return (
    <>
      <header className="discover-editorial-hero">
        <h1 className="discover-editorial-title">
          Fragrances rated for Philippine weather.
        </h1>
        <p className="discover-editorial-subtitle">
          Explore global, Middle Eastern, and local Filipino houses — built for humid commutes
          and cold office aircon.
        </p>
      </header>

      <DiscoverControls
        initialQuery={q}
        initialWear={wear}
        initialOrigin={origin}
        initialPrice={price}
        initialDupe={dupe ?? ''}
      />

      {!hasActiveFilters ? (
        <>
          <FilipinoHousesSpotlight houses={filipinoHouses} />
          <PopularAlternativesStrip items={popularAlternatives} />
        </>
      ) : null}

      <CatalogShelfQuickAddProvider
        viewerAuth={viewerAuth}
        initialEntries={initialShelfEntries}
      >
        <DiscoverSpecimenBoard
          items={items}
          scoresById={scoresById}
          defaultView="list"
          ariaLabel="Featured in the Catalog"
          toolbarLabel={toolbarLabel}
          enableQuickShelf
          emptyState={
            <div className="catalog-empty beli-empty-recovery">
              <p className="beli-empty-recovery-copy">
                No fragrances match that filter yet. Try another weather tag or browse the full
                catalog.
              </p>
              {hasActiveFilters ? (
                <Link href="/" className="btn-secondary">
                  Clear filter
                </Link>
              ) : null}
            </div>
          }
        />
      </CatalogShelfQuickAddProvider>

      <section className="discover-catalog-cta" aria-label="Browse full catalog">
        <p className="discover-catalog-cta-meta">{catalogBridgeSummary}</p>
        <Link href={catalogBridgeHref} className="btn-secondary discover-catalog-cta-link">
          <span>{catalogBridgeLabel}</span>
          <ArrowRight size={14} weight="light" aria-hidden="true" />
        </Link>
      </section>

      <section className="shelf-nudge" aria-label="Build your Collection">
        <div>
          <h2>Build a shareable Philippine Collection</h2>
          <p>
            Log full bottles, decants, and samples, then share a clean /@handle card on
            r/fragheadph, Facebook groups, or TikTok.
          </p>
        </div>
        <Link href="/collection" className="btn-primary">
          Open Your Collection
        </Link>
      </section>
    </>
  );
}
