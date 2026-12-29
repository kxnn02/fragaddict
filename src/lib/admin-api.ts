import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { isAdminCollector } from '@/domain/admin';
import { getCollectorByAuthUserId, getSessionFromHeaders } from '@/lib/session';
import { PRIVATE_SHELF_HEADERS, revalidateCollectorShelfPaths } from '@/lib/shelf-api';

/**
 * Enforces admin-only access on `/api/admin/**` routes.
 * Rejects both signed-out and non-admin requests with HTTP 403 and `no-store, private`.
 */
export async function requireAdminCollector(request: Request) {
  const session = await getSessionFromHeaders(request.headers);
  if (!session) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          code: 'forbidden',
          error: 'Admin moderator access required.',
        },
        { status: 403, headers: PRIVATE_SHELF_HEADERS },
      ),
    };
  }

  const collector = await getCollectorByAuthUserId(session.user.id);
  if (!collector || !isAdminCollector(collector)) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          code: 'forbidden',
          error: 'Admin moderator access required.',
        },
        { status: 403, headers: PRIVATE_SHELF_HEADERS },
      ),
    };
  }

  return { ok: true as const, collector };
}

export function revalidateCatalogModerationPaths(options: {
  fragranceSlugs?: string[];
  houseSlugs?: string[];
  collectorHandles?: string[];
  recRequestIds?: string[];
}): void {
  revalidatePath('/admin');
  revalidatePath('/');
  revalidatePath('/catalog');

  for (const slug of options.fragranceSlugs ?? []) {
    if (slug) revalidatePath(`/fragrances/${slug}`);
  }
  for (const slug of options.houseSlugs ?? []) {
    if (slug) revalidatePath(`/houses/${slug}`);
  }
  for (const handle of options.collectorHandles ?? []) {
    if (handle) revalidateCollectorShelfPaths(handle);
  }
  if ((options.recRequestIds?.length ?? 0) > 0) {
    revalidatePath('/recs');
    for (const id of options.recRequestIds ?? []) {
      if (id) revalidatePath(`/recs/${id}`);
    }
  }
}
