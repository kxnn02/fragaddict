import { NextResponse, type NextRequest } from 'next/server';
import { searchCatalogAutocomplete } from '@/db/queries/catalog';
import { normalizeSearchQuery } from '@/domain/catalog-search';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const q = normalizeSearchQuery(searchParams.get('q'));

  const rawLimit = searchParams.get('limit');
  const parsedLimit = rawLimit ? Number.parseInt(rawLimit, 10) : 8;
  const limit = Number.isFinite(parsedLimit) ? Math.min(12, Math.max(1, parsedLimit)) : 8;

  const items = q ? await searchCatalogAutocomplete(q, limit) : [];

  return NextResponse.json(
    { query: q, items },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    },
  );
}
