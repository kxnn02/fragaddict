import { cache } from 'react';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import '@/styles/beli-shelf.css';
import { CollectorShelfClient } from '@/components/shelf/CollectorShelfClient';
import { OwnedShelfBreakdown } from '@/components/shelf/OwnedShelfBreakdown';
import { BRAND } from '@/config/brand';
import {
  getOwnerPendingShelfEntries,
  getOwnerShelfPrivateNotes,
  getPublicCollectorShelf,
} from '@/db/queries/shelf';
import { truncateMetaDescription } from '@/domain/catalog';
import {
  OG_CARD_HEIGHT,
  OG_CARD_WIDTH,
  buildCollectorOgImagePath,
  computeOwnedShelfBreakdown,
  formatCollectorHandle,
  parseBottleFormatFilter,
  parseShelfStatus,
  parseShelfViewMode,
  parseWallClimateFilter,
  resolveSiteOriginFromHeaders,
} from '@/domain/shelf';
import { getViewerContext } from '@/lib/session';

export const dynamic = 'force-dynamic';

const loadCollectorShelf = cache(getPublicCollectorShelf);

type CollectorShelfPageProps = {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{
    mode?: string | string[];
    tab?: string | string[];
    format?: string | string[];
    climate?: string | string[];
    entry?: string | string[];
  }>;
};

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export async function generateMetadata({
  params,
}: CollectorShelfPageProps): Promise<Metadata> {
  const { handle } = await params;
  const shelf = await loadCollectorShelf(handle);

  if (!shelf) {
    return {
      title: 'Collector Not Found',
      robots: { index: false, follow: false },
    };
  }

  const displayHandle = formatCollectorHandle(shelf.collector.handle);
  const topAccords = shelf.breakdown.dominantAccords
    .slice(0, 3)
    .map((item) => item.accord)
    .join(', ');
  const summary = [
    `${shelf.counts.Owned} Owned, ${shelf.counts.Wishlist} Wishlist, ${shelf.counts.Tried} Tried.`,
    topAccords ? `Top accords: ${topAccords}.` : '',
    shelf.collector.bio ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const title = `${displayHandle} — ${shelf.collector.displayName}’s Shelf`;
  const description = truncateMetaDescription(summary);
  const headerList = await headers();
  const origin = resolveSiteOriginFromHeaders(
    headerList,
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.PORT,
  );
  const canonicalUrl = `${origin}/${displayHandle}`;
  const ogImageUrl = `${origin}${buildCollectorOgImagePath(shelf.collector.handle)}`;
  const ogImageAlt = `${displayHandle}’s Collector Shelf on ${BRAND.name} (${shelf.counts.Owned} Owned)`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title,
      description,
      type: 'profile',
      url: canonicalUrl,
      siteName: BRAND.name,
      images: [
        {
          url: ogImageUrl,
          width: OG_CARD_WIDTH,
          height: OG_CARD_HEIGHT,
          alt: ogImageAlt,
          type: 'image/png',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [{ url: ogImageUrl, alt: ogImageAlt }],
    },
  };
}

export default async function CollectorShelfPage({
  params,
  searchParams,
}: CollectorShelfPageProps) {
  const [{ handle }, query, viewer] = await Promise.all([
    params,
    searchParams,
    getViewerContext(),
  ]);
  const shelf = await loadCollectorShelf(handle);

  if (!shelf) {
    notFound();
  }

  // Cross-ticket contracts #1 & #4 (ADR-0003):
  // Fetch privateNote AND owner-submitted Pending Shelf Entries strictly for the verified owner.
  const isOwner = Boolean(viewer.collector && viewer.collector.id === shelf.collector.id);
  const [ownerPrivateNotes, ownerPendingEntries] = isOwner
    ? await Promise.all([
        getOwnerShelfPrivateNotes(viewer.collector!.id),
        getOwnerPendingShelfEntries(viewer.collector!.id),
      ])
    : [undefined, []];

  const displayEntries =
    isOwner && ownerPendingEntries.length > 0
      ? [...shelf.entries, ...ownerPendingEntries].sort(
          (a, b) =>
            a.displayOrder - b.displayOrder ||
            a.fragrance.name.localeCompare(b.fragrance.name),
        )
      : shelf.entries;

  const displayBreakdown =
    isOwner && ownerPendingEntries.length > 0
      ? computeOwnedShelfBreakdown(displayEntries)
      : shelf.breakdown;

  const initialMode = parseShelfViewMode(firstParam(query.mode));
  const initialTab = parseShelfStatus(firstParam(query.tab));
  const initialFormat = parseBottleFormatFilter(firstParam(query.format));
  const initialClimate = parseWallClimateFilter(firstParam(query.climate));
  const rawEntry = firstParam(query.entry);
  const initialEntrySlug = rawEntry && rawEntry.trim() ? rawEntry.trim() : null;

  return (
    <div className="collector-shelf-page">
      <CollectorShelfClient
        collector={shelf.collector}
        entries={displayEntries}
        initialMode={initialMode}
        initialTab={initialTab}
        initialFormat={initialFormat}
        initialClimate={initialClimate}
        initialEntrySlug={initialEntrySlug}
        isOwner={isOwner}
        ownerPrivateNotes={ownerPrivateNotes}
      />

      <OwnedShelfBreakdown
        collector={shelf.collector}
        breakdown={displayBreakdown}
      />
    </div>
  );
}
