import { cache } from 'react';
import { headers } from 'next/headers';
import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { collectors } from '@/db/schema';
import type { CollectorRole } from '@/domain/shelf';
import { getAuth } from '@/lib/auth';

export type AuthenticatedSession = {
  sessionId: string;
  user: {
    id: string;
    email: string;
    name: string;
    image: string | null;
  };
};

export type CurrentCollector = {
  id: string;
  handle: string;
  role: CollectorRole;
  displayName: string;
  location: string | null;
  bio: string | null;
};

export type ViewerContext = {
  session: AuthenticatedSession | null;
  collector: CurrentCollector | null;
};

/**
 * Reads the Better Auth session from request headers/cookies.
 * Fast-paths anonymous traffic with zero DB queries when no Better Auth cookie is present.
 */
export async function getSessionFromHeaders(
  headerList: Headers,
): Promise<AuthenticatedSession | null> {
  const cookieHeader = headerList.get('cookie') ?? '';
  if (!cookieHeader.includes('better-auth')) {
    return null;
  }

  try {
    const result = await getAuth().api.getSession({ headers: headerList });
    if (!result?.session || !result?.user) {
      return null;
    }

    return {
      sessionId: result.session.id,
      user: {
        id: result.user.id,
        email: result.user.email,
        name: result.user.name,
        image: result.user.image ?? null,
      },
    };
  } catch {
    return null;
  }
}

/**
 * Loads the linked Collector without projecting `authUserId` onto public or client DTOs.
 */
export async function getCollectorByAuthUserId(
  authUserId: string,
): Promise<CurrentCollector | null> {
  const db = getDb();
  const [row] = await db
    .select({
      id: collectors.id,
      handle: collectors.handle,
      role: collectors.role,
      displayName: collectors.displayName,
      location: collectors.location,
      bio: collectors.bio,
    })
    .from(collectors)
    .where(eq(collectors.authUserId, authUserId))
    .limit(1);

  return row ?? null;
}

export const getCurrentSession = cache(async (): Promise<AuthenticatedSession | null> => {
  const headerList = await headers();
  return getSessionFromHeaders(headerList);
});

export const getCurrentCollector = cache(async (): Promise<CurrentCollector | null> => {
  const session = await getCurrentSession();
  if (!session) {
    return null;
  }
  return getCollectorByAuthUserId(session.user.id);
});

export const getViewerContext = cache(async (): Promise<ViewerContext> => {
  const session = await getCurrentSession();
  if (!session) {
    return { session: null, collector: null };
  }
  const collector = await getCollectorByAuthUserId(session.user.id);
  return { session, collector };
});
