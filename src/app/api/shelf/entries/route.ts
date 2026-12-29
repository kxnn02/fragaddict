import { NextResponse } from 'next/server';
import { upsertOwnerShelfEntry } from '@/db/queries/shelf';
import { ShelfEntryUpsertSchema } from '@/domain/shelf';
import {
  PRIVATE_SHELF_HEADERS,
  requireAuthenticatedCollector,
  revalidateCollectorShelfPaths,
} from '@/lib/shelf-api';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Please sign in to update your Shelf.',
    needsOnboarding: 'Claim your @handle first to add Fragrances to your Shelf.',
  });
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON payload.' },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  const parsed = ShelfEntryUpsertSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        field: firstIssue?.path[0] ? String(firstIssue.path[0]) : undefined,
        error: firstIssue?.message ?? 'Check your Shelf Entry details and try again.',
      },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  try {
    const result = await upsertOwnerShelfEntry(auth.collector.id, parsed.data);
    if (!result) {
      return NextResponse.json(
        { error: 'Fragrance not found.' },
        { status: 404, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    revalidateCollectorShelfPaths(auth.collector.handle);

    return NextResponse.json(
      {
        entry: result.entry,
        created: result.created,
        collectorHandle: auth.collector.handle,
      },
      { status: result.created ? 201 : 200, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (err) {
    console.error('Failed to upsert Shelf Entry:', err);
    return NextResponse.json(
      { error: 'Unable to save to your Shelf right now. Please try again.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
