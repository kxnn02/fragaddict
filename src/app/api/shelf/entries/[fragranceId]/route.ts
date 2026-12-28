import { NextResponse } from 'next/server';
import {
  deleteOwnerShelfEntry,
  getOwnerShelfEntryByFragranceId,
} from '@/db/queries/shelf';
import {
  PRIVATE_SHELF_HEADERS,
  parseFragranceIdParam,
  requireAuthenticatedCollector,
  revalidateCollectorShelfPaths,
} from '@/lib/shelf-api';

export const dynamic = 'force-dynamic';

type RouteContext = {
  params: Promise<{ fragranceId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Please sign in to read your Shelf Entry.',
  });
  if (!auth.ok) return auth.response;

  const { fragranceId } = await context.params;
  const parsed = parseFragranceIdParam(fragranceId);
  if (!parsed.ok) return parsed.response;

  const entry = await getOwnerShelfEntryByFragranceId(
    auth.collector.id,
    parsed.fragranceId,
  );
  return NextResponse.json({ entry }, { status: 200, headers: PRIVATE_SHELF_HEADERS });
}

export async function DELETE(request: Request, context: RouteContext) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Please sign in to update your Shelf.',
  });
  if (!auth.ok) return auth.response;

  const { fragranceId } = await context.params;
  const parsed = parseFragranceIdParam(fragranceId);
  if (!parsed.ok) return parsed.response;

  try {
    const removed = await deleteOwnerShelfEntry(auth.collector.id, parsed.fragranceId);
    if (!removed) {
      return NextResponse.json(
        { error: 'Shelf Entry not found.' },
        { status: 404, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    revalidateCollectorShelfPaths(auth.collector.handle);

    return NextResponse.json(
      {
        removed: true,
        fragranceId: parsed.fragranceId,
        collectorHandle: auth.collector.handle,
      },
      { status: 200, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (err) {
    console.error('Failed to remove Shelf Entry:', err);
    return NextResponse.json(
      { error: 'Unable to remove this Shelf Entry right now. Please try again.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
