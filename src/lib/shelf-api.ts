import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCollectorByAuthUserId, getSessionFromHeaders } from '@/lib/session';

export const PRIVATE_SHELF_HEADERS = {
  'Cache-Control': 'no-store, private',
} as const;

export const FragranceIdSchema = z.string().uuid('Select a valid Fragrance.');

type AuthMessages = {
  unauthenticated?: string;
  needsOnboarding?: string;
};

export async function requireAuthenticatedCollector(
  request: Request,
  messages: AuthMessages = {},
) {
  const session = await getSessionFromHeaders(request.headers);
  if (!session) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          code: 'unauthenticated',
          error: messages.unauthenticated ?? 'Please sign in to update your Shelf.',
        },
        { status: 401, headers: PRIVATE_SHELF_HEADERS },
      ),
    };
  }

  const collector = await getCollectorByAuthUserId(session.user.id);
  if (!collector) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          code: 'needs_onboarding',
          error:
            messages.needsOnboarding ??
            'Claim your @handle first to manage your Shelf.',
          redirectTo: '/onboarding',
        },
        { status: 409, headers: PRIVATE_SHELF_HEADERS },
      ),
    };
  }

  return { ok: true as const, collector };
}

export function parseFragranceIdParam(fragranceId: string) {
  const parsed = FragranceIdSchema.safeParse(fragranceId);
  if (!parsed.success) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid Fragrance ID.' },
        { status: 400, headers: PRIVATE_SHELF_HEADERS },
      ),
    };
  }

  return { ok: true as const, fragranceId: parsed.data };
}

export function revalidateCollectorShelfPaths(handle: string): void {
  revalidatePath(`/@${handle}`);
  revalidatePath(`/collectors/${handle}`);
  revalidatePath('/collection');
}
