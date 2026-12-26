import { ImageResponse } from 'next/og';
import { getPublicCollectorShelf } from '@/db/queries/shelf';
import {
  OG_CARD_HEIGHT,
  OG_CARD_WIDTH,
  selectOgShowcaseEntries,
} from '@/domain/shelf';
import {
  loadOgFonts,
  prepareOgBottleAsset,
  type PreparedOgBottleAsset,
} from '@/lib/og/assets';
import { renderShelfOgCard } from '@/lib/og/shelf-og-card';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type OgImageRouteContext = {
  params: Promise<{ handle: string }>;
};

export async function GET(
  _request: Request,
  context: OgImageRouteContext,
): Promise<Response> {
  const { handle } = await context.params;
  const shelf = await getPublicCollectorShelf(handle);

  if (!shelf) {
    return new Response('Collector not found', {
      status: 404,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  const showcaseEntries = selectOgShowcaseEntries(shelf.entries, 4);
  const fullBottleEntries = showcaseEntries.filter(
    (entry) => entry.bottleFormat === 'Full Bottle',
  );

  const [fonts, preparedEntries] = await Promise.all([
    loadOgFonts(),
    Promise.all(
      fullBottleEntries.map(async (entry) => ({
        slug: entry.fragrance.slug,
        asset: await prepareOgBottleAsset(entry.fragrance),
      })),
    ),
  ]);

  const assetsBySlug = new Map<string, PreparedOgBottleAsset>();
  for (const item of preparedEntries) {
    if (item.asset) {
      assetsBySlug.set(item.slug, item.asset);
    }
  }

  return new ImageResponse(
    renderShelfOgCard({ shelf, showcaseEntries, assetsBySlug }),
    {
      width: OG_CARD_WIDTH,
      height: OG_CARD_HEIGHT,
      fonts,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600',
      },
    },
  );
}
