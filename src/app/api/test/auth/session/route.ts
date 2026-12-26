import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { publishedFragrancesWhere } from '@/db/queries/catalog';
import { collectors, fragrances, shelfEntries, user } from '@/db/schema';
import {
  SEEDED_COLLECTOR_HANDLES,
  isTestAuthSeamEnabled,
  validateCollectorHandle,
} from '@/domain/auth';
import { COLLECTOR_ROLES, normalizeCollectorHandle } from '@/domain/shelf';
import { getAuth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const DEFAULT_TEST_PASSWORD = 'FragAddictTest!2345';

const TestAuthPostSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8).max(128).optional(),
  name: z.string().trim().min(1).max(60).optional(),
  role: z.enum(COLLECTOR_ROLES).optional(),
  handle: z.string().trim().min(1).max(64).optional(),
  displayName: z.string().trim().min(1).max(60).optional(),
  location: z.string().trim().max(60).optional().nullable(),
  starterFragranceSlugs: z.array(z.string().trim().min(1)).max(20).optional(),
});

const TestAuthDeleteSchema = z.object({
  email: z.string().trim().email().optional(),
  handle: z.string().trim().min(1).max(64).optional(),
});

function guardTestAuthRequest(request: Request): NextResponse | null {
  if (!isTestAuthSeamEnabled()) {
    return NextResponse.json(
      { error: 'Not found' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const expectedSecret = process.env.FRAGADDICT_TEST_AUTH_SECRET?.trim();
  if (expectedSecret) {
    const supplied = request.headers.get('x-test-auth-secret')?.trim() ?? '';
    const expectedBuf = Buffer.from(expectedSecret, 'utf8');
    const suppliedBuf = Buffer.from(supplied, 'utf8');
    const match =
      expectedBuf.length === suppliedBuf.length &&
      crypto.timingSafeEqual(expectedBuf, suppliedBuf);

    if (!match) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } },
      );
    }
  }

  return null;
}

function isSeededHandle(handle: string): boolean {
  return (SEEDED_COLLECTOR_HANDLES as readonly string[]).includes(handle);
}

export async function POST(request: Request) {
  const denied = guardTestAuthRequest(request);
  if (denied) return denied;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON payload.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const parsed = TestAuthPostSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request body.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const normalizedEmail = parsed.data.email.toLowerCase();
  const password = parsed.data.password ?? DEFAULT_TEST_PASSWORD;
  const fallbackName = normalizedEmail.split('@')[0] || 'Test Collector';
  const displayName = parsed.data.displayName ?? parsed.data.name ?? fallbackName;

  if (parsed.data.handle) {
    const handleCheck = validateCollectorHandle(parsed.data.handle);
    if (!handleCheck.ok) {
      return NextResponse.json(
        { code: handleCheck.code, error: handleCheck.message },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    if (isSeededHandle(handleCheck.normalized)) {
      return NextResponse.json(
        { error: 'Cannot link or mutate seeded sample Collector handles via test auth seam.' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }
  }

  const db = getDb();
  const [existingUser] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, normalizedEmail))
    .limit(1);

  const auth = getAuth();
  const authResponse = existingUser
    ? await auth.api.signInEmail({
        body: { email: normalizedEmail, password },
        headers: request.headers,
        asResponse: true,
      })
    : await auth.api.signUpEmail({
        body: {
          email: normalizedEmail,
          password,
          name: displayName,
        },
        headers: request.headers,
        asResponse: true,
      });

  const authData = (await authResponse.json().catch(() => null)) as {
    user?: { id: string; email: string; name: string };
    message?: string;
    error?: string;
  } | null;

  if (!authResponse.ok || !authData?.user) {
    return NextResponse.json(
      { error: authData?.message ?? authData?.error ?? 'Failed to establish test session.' },
      { status: authResponse.status || 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const setCookies =
    typeof authResponse.headers.getSetCookie === 'function'
      ? authResponse.headers.getSetCookie()
      : [];

  let collector: {
    id: string;
    handle: string;
    role: 'collector' | 'admin';
    displayName: string;
    location: string | null;
  } | null = null;

  if (parsed.data.handle) {
    const normalizedHandle = normalizeCollectorHandle(parsed.data.handle);
    const desiredRole = parsed.data.role ?? 'collector';

    const [byHandle] = await db
      .select({
        id: collectors.id,
        authUserId: collectors.authUserId,
        handle: collectors.handle,
      })
      .from(collectors)
      .where(eq(collectors.handle, normalizedHandle))
      .limit(1);

    if (byHandle && byHandle.authUserId !== authData.user.id) {
      return NextResponse.json(
        { error: `@${normalizedHandle} is already owned by another account.` },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const [byAuthUser] = await db
      .select({ id: collectors.id, handle: collectors.handle })
      .from(collectors)
      .where(eq(collectors.authUserId, authData.user.id))
      .limit(1);

    if (byAuthUser) {
      const [updated] = await db
        .update(collectors)
        .set({
          handle: normalizedHandle,
          role: desiredRole,
          displayName,
          location: parsed.data.location?.trim() || null,
          updatedAt: new Date(),
        })
        .where(eq(collectors.id, byAuthUser.id))
        .returning({
          id: collectors.id,
          handle: collectors.handle,
          role: collectors.role,
          displayName: collectors.displayName,
          location: collectors.location,
        });
      collector = updated;
    } else {
      const [inserted] = await db
        .insert(collectors)
        .values({
          authUserId: authData.user.id,
          handle: normalizedHandle,
          role: desiredRole,
          displayName,
          location: parsed.data.location?.trim() || null,
        })
        .returning({
          id: collectors.id,
          handle: collectors.handle,
          role: collectors.role,
          displayName: collectors.displayName,
          location: collectors.location,
        });
      collector = inserted;
    }

    const slugs = Array.from(new Set(parsed.data.starterFragranceSlugs ?? []));
    if (collector && slugs.length > 0) {
      const publishedRows = await db
        .select({ id: fragrances.id, slug: fragrances.slug })
        .from(fragrances)
        .where(and(inArray(fragrances.slug, slugs), publishedFragrancesWhere()));

      const idBySlug = new Map(publishedRows.map((row) => [row.slug, row.id]));
      const orderedIds = slugs
        .map((slug) => idBySlug.get(slug))
        .filter((id): id is string => Boolean(id));

      for (let idx = 0; idx < orderedIds.length; idx += 1) {
        await db
          .insert(shelfEntries)
          .values({
            collectorId: collector.id,
            fragranceId: orderedIds[idx],
            status: 'Owned',
            bottleFormat: 'Full Bottle',
            personalRating: null,
            privateNote: null,
            displayOrder: idx,
            isSignatureTray: idx < 4,
          })
          .onConflictDoUpdate({
            target: [shelfEntries.collectorId, shelfEntries.fragranceId],
            set: {
              displayOrder: idx,
              isSignatureTray: idx < 4,
              updatedAt: new Date(),
            },
          });
      }
    }
  } else {
    const [existingCollector] = await db
      .select({
        id: collectors.id,
        handle: collectors.handle,
        role: collectors.role,
        displayName: collectors.displayName,
        location: collectors.location,
      })
      .from(collectors)
      .where(eq(collectors.authUserId, authData.user.id))
      .limit(1);

    if (existingCollector && parsed.data.role) {
      const [updated] = await db
        .update(collectors)
        .set({ role: parsed.data.role, updatedAt: new Date() })
        .where(eq(collectors.id, existingCollector.id))
        .returning({
          id: collectors.id,
          handle: collectors.handle,
          role: collectors.role,
          displayName: collectors.displayName,
          location: collectors.location,
        });
      collector = updated;
    } else {
      collector = existingCollector ?? null;
    }
  }

  const response = NextResponse.json(
    {
      user: {
        id: authData.user.id,
        email: authData.user.email,
        name: authData.user.name,
      },
      collector,
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );

  for (const cookie of setCookies) {
    response.headers.append('Set-Cookie', cookie);
  }

  return response;
}

export async function DELETE(request: Request) {
  const denied = guardTestAuthRequest(request);
  if (denied) return denied;

  let rawBody: unknown = {};
  try {
    const text = await request.text();
    if (text.trim()) {
      rawBody = JSON.parse(text);
    }
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON payload.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const parsed = TestAuthDeleteSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request body.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const db = getDb();

  if (parsed.data.handle) {
    const normalizedHandle = normalizeCollectorHandle(parsed.data.handle);
    if (isSeededHandle(normalizedHandle)) {
      return NextResponse.json(
        { error: 'Cannot delete seeded sample Collector handles.' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    await db.delete(collectors).where(eq(collectors.handle, normalizedHandle));
  }

  if (parsed.data.email) {
    const normalizedEmail = parsed.data.email.toLowerCase();
    const [targetUser] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, normalizedEmail))
      .limit(1);

    if (targetUser) {
      const linkedCollectors = await db
        .select({ id: collectors.id, handle: collectors.handle })
        .from(collectors)
        .where(eq(collectors.authUserId, targetUser.id));

      for (const linked of linkedCollectors) {
        if (!isSeededHandle(linked.handle)) {
          await db.delete(collectors).where(eq(collectors.id, linked.id));
        }
      }

      await db.delete(user).where(eq(user.id, targetUser.id));
    }
  }

  return NextResponse.json(
    { ok: true },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}
