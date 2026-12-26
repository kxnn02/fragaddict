import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CollectorShelfClient } from '@/components/shelf/CollectorShelfClient';
import { OwnedShelfBreakdown } from '@/components/shelf/OwnedShelfBreakdown';
import { getPublicCollectorShelf } from '@/db/queries/shelf';
import { truncateMetaDescription } from '@/domain/catalog';
import {
  formatCollectorHandle,
  parseBottleFormatFilter,
  parseShelfStatus,
  parseShelfViewMode,
  parseWallClimateFilter,
} from '@/domain/shelf';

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

  return {
    title,
    description,
    alternates: {
      canonical: `/${displayHandle}`,
    },
    openGraph: {
      title,
      description,
      type: 'profile',
    },
  };
}

export default async function CollectorShelfPage({
  params,
  searchParams,
}: CollectorShelfPageProps) {
  const [{ handle }, query] = await Promise.all([params, searchParams]);
  const shelf = await loadCollectorShelf(handle);

  if (!shelf) {
    notFound();
  }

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
        entries={shelf.entries}
        counts={shelf.counts}
        breakdown={shelf.breakdown}
        initialMode={initialMode}
        initialTab={initialTab}
        initialFormat={initialFormat}
        initialClimate={initialClimate}
        initialEntrySlug={initialEntrySlug}
      />

      <OwnedShelfBreakdown
        collector={shelf.collector}
        breakdown={shelf.breakdown}
      />
    </div>
  );
}
