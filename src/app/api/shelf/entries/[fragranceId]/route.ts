import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  deleteOwnerShelfEntry,
  getOwnerShelfEntryByFragranceId,
} from '@/db/queries/shelf';
import { getCollectorByAuthUserId, getSessionFromHeaders } from '@/lib/session';

export const dynamic = 'force-dynamic';

const PRIVATE_HEADERS = {
  'Cache-Control': 'no-store, private',
} as const;

const FragranceIdSchema = z.string().uuid('Select a valid Fragrance.');

type RouteContext = {
  params: Promise<{ fragranceId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  const session = await getSessionFromHeaders(request.headers);
  if (!session) {
    return NextResponse.json(
      { code: 'unauthenticated', error: 'Please sign in to read your Shelf Entry.' },
      { status: 401, headers: PRIVATE_HEADERS },
    );
  }

  const collector = await getCollectorByAuthUserId(session.user.id);
  if (!collector) {
    return NextResponse.json(
      {
        code: 'needs_onboarding',
        error: 'Claim your @handle first to manage your Shelf.',
        redirectTo: '/onboarding',
      },
      { status: 409, headers: PRIVATE_HEADERS },
    );
  }

  const { fragranceId } = await context.params;
  const parsedId = FragranceIdSchema.safeParse(fragranceId);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: parsedId.error.issues[0]?.message ?? 'Invalid Fragrance ID.' },
      { status: 400, headers: PRIVATE_HEADERS },
    );
  }

  const entry = await getOwnerShelfEntryByFragranceId(collector.id, parsedId.data);
  return NextResponse.json({ entry }, { status: 200, headers: PRIVATE_HEADERS });
}

export async function DELETE(request: Request, context: RouteContext) {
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
        error: 'Claim your @handle first to manage your Shelf.',
        redirectTo: '/onboarding',
      },
      { status: 409, headers: PRIVATE_HEADERS },
    );
  }

  const { fragranceId } = await context.params;
  const parsedId = FragranceIdSchema.safeParse(fragranceId);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: parsedId.error.issues[0]?.message ?? 'Invalid Fragrance ID.' },
      { status: 400, headers: PRIVATE_HEADERS },
    );
  }

  try {
    const removed = await deleteOwnerShelfEntry(collector.id, parsedId.data);
    if (!removed) {
      return NextResponse.json(
        { error: 'Shelf Entry not found.' },
        { status: 404, headers: PRIVATE_HEADERS },
      );
    }

    revalidatePath(`/@${collector.handle}`);
    revalidatePath(`/collectors/${collector.handle}`);
    revalidatePath('/shelf');

    return NextResponse.json(
      {
        removed: true,
        fragranceId: parsedId.data,
        collectorHandle: collector.handle,
      },
      { status: 200, headers: PRIVATE_HEADERS },
    );
  } catch (err) {
    console.error('Failed to remove Shelf Entry:', err);
    return NextResponse.json(
      { error: 'Unable to remove this Shelf Entry right now. Please try again.' },
      { status: 500, headers: PRIVATE_HEADERS },
    );
  }
}
