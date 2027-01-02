import Link from 'next/link';
import { ArrowRight } from '@phosphor-icons/react/ssr';
import '@/styles/beli-discover-catalog.css';
import { getFragranceScoreSummaries } from '@/app/_lib/discover-catalog-metrics';
import { DiscoverControls } from '@/components/discover/DiscoverControls';
import { DiscoverSpecimenBoard } from '@/components/discover/DiscoverSpecimenBoard';
import { CatalogShelfQuickAddProvider } from '@/components/shelf/CatalogShelfQuickAdd';
import { getDiscoverCatalog } from '@/db/queries/catalog';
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

  const [{ items, totalPublished, totalMatched }, viewer] = await Promise.all([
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
  ]);

  const viewerAuth = toViewerShelfAuthState(viewer);
  const itemIds = items.map((item) => item.id);

  const [initialShelfEntries, scoresById] = await Promise.all([
    viewer.collector
      ? getViewerShelfEntryBadges(viewer.collector.id, itemIds)
      : Promise.resolve([]),
    getFragranceScoreSummaries(itemIds),
  ]);

  const hasActiveFilters = Boolean(q || wear || origin || price || dupe);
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
    ? `Explore all ${totalMatched.toLocaleString('en-US')} matching Fragrances in Catalog`
    : `Explore all ${totalPublished.toLocaleString('en-US')} Fragrances in Catalog`;

  const catalogBridgeSummary = !hasActiveFilters
    ? `Curated Philippine entry slice — showing ${items.length.toLocaleString('en-US')} of ${totalPublished.toLocaleString('en-US')} published Fragrances.`
    : totalMatched === 0
      ? `No matching Fragrances in this filtered view — browse all ${totalPublished.toLocaleString('en-US')} published Fragrances in Catalog.`
      : hasMoreFilteredMatches
        ? `Showing ${items.length.toLocaleString('en-US')} of ${totalMatched.toLocaleString('en-US')} matching Fragrances (${totalPublished.toLocaleString('en-US')} published total).`
        : `Showing all ${totalMatched.toLocaleString('en-US')} matching ${totalMatched === 1 ? 'Fragrance' : 'Fragrances'} (${totalPublished.toLocaleString('en-US')} published total).`;

  const toolbarLabel = hasActiveFilters ? 'Filtered Leaderboard' : 'Philippine Ranked Leaderboard';

  return (
    <>
      <h1 className="sr-only">Discover Philippine, Middle Eastern, and Global Fragrances</h1>
      <DiscoverControls
        initialQuery={q}
        initialWear={wear}
        initialOrigin={origin}
        initialPrice={price}
        initialDupe={dupe ?? ''}
        resultCount={items.length}
        totalMatched={totalMatched}
        totalCount={totalPublished}
      />

      <CatalogShelfQuickAddProvider
        viewerAuth={viewerAuth}
        initialEntries={initialShelfEntries}
      >
        <DiscoverSpecimenBoard
          items={items}
          scoresById={scoresById}
          defaultView="list"
          ariaLabel="Fragrance catalog"
          toolbarLabel={toolbarLabel}
          enableQuickShelf
          emptyState={
            <div className="catalog-empty beli-empty-recovery">
              <p className="beli-empty-recovery-copy">
                No published Fragrances match those filters yet. Try clearing a Wear Context, Origin,
                or Price Tier filter.
              </p>
              {hasActiveFilters ? (
                <Link href="/" className="btn-secondary">
                  Clear all filters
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

      <section className="shelf-nudge" aria-label="Build your Shelf">
        <div>
          <h2>Build a shareable Philippine Shelf</h2>
          <p>
            Log Full Bottles, Decants, and Samples, then share a clean /@handle card on
            r/fragheadph, Facebook groups, or TikTok.
          </p>
        </div>
        <Link href="/collection" className="btn-primary">
          Open Your Shelf
        </Link>
      </section>
    </>
  );
}
