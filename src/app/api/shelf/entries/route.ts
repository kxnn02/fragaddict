import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { upsertOwnerShelfEntry } from '@/db/queries/shelf';
import { ShelfEntryUpsertSchema } from '@/domain/shelf';
import { getCollectorByAuthUserId, getSessionFromHeaders } from '@/lib/session';

export const dynamic = 'force-dynamic';

const PRIVATE_HEADERS = {
  'Cache-Control': 'no-store, private',
} as const;

export async function POST(request: Request) {
  const session = await getSessionFromHeaders(request.headers);
  if (!session) {
    return NextResponse.json(
      { code: 'unauthenticated', error: 'Please sign in to update your Shelf.' },
      { status: 401, headers: PRIVATE_HEADERS },
    );
  }

  const collector = await getCollectorByAuthUserId(session.user.id);
  if (!collector) {
    return NextResponse.json(
      {
        code: 'needs_onboarding',
        error: 'Claim your @handle first to add Fragrances to your Shelf.',
        redirectTo: '/onboarding',
      },
      { status: 409, headers: PRIVATE_HEADERS },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON payload.' },
      { status: 400, headers: PRIVATE_HEADERS },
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
      { status: 400, headers: PRIVATE_HEADERS },
    );
  }

  try {
    const result = await upsertOwnerShelfEntry(collector.id, parsed.data);
    if (!result) {
      return NextResponse.json(
        { error: 'Fragrance not found.' },
        { status: 404, headers: PRIVATE_HEADERS },
      );
    }

    revalidatePath(`/@${collector.handle}`);
    revalidatePath(`/collectors/${collector.handle}`);
    revalidatePath('/shelf');

    return NextResponse.json(
      {
        entry: result.entry,
        created: result.created,
        collectorHandle: collector.handle,
      },
      { status: result.created ? 201 : 200, headers: PRIVATE_HEADERS },
    );
  } catch (err) {
    console.error('Failed to upsert Shelf Entry:', err);
    return NextResponse.json(
      { error: 'Unable to save to your Shelf right now. Please try again.' },
      { status: 500, headers: PRIVATE_HEADERS },
    );
  }
}
