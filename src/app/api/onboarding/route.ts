import { NextResponse } from 'next/server';
import { and, eq, inArray } from 'drizzle-orm';
import { getDb } from '@/db';
import { publishedFragrancesWhere } from '@/db/queries/catalog';
import { collectors, fragrances, shelfEntries } from '@/db/schema';
import { OnboardingPayloadSchema, validateCollectorHandle } from '@/domain/auth';
import { formatCollectorHandle } from '@/domain/shelf';
import { getCollectorByAuthUserId, getSessionFromHeaders } from '@/lib/session';

export const dynamic = 'force-dynamic';

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; cause?: { code?: unknown } };
  return record.code === '23505' || record.cause?.code === '23505';
}

export async function POST(request: Request) {
  const session = await getSessionFromHeaders(request.headers);
  if (!session) {
    return NextResponse.json(
      { error: 'Please sign in to claim your @handle.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const existingCollector = await getCollectorByAuthUserId(session.user.id);
  if (existingCollector) {
    return NextResponse.json(
      {
        collector: existingCollector,
        alreadyOnboarded: true,
        redirectTo: `/${formatCollectorHandle(existingCollector.handle)}`,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON payload.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const parsed = OnboardingPayloadSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        field: firstIssue?.path[0] ? String(firstIssue.path[0]) : undefined,
        error: firstIssue?.message ?? 'Check your onboarding details and try again.',
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const handleCheck = validateCollectorHandle(parsed.data.handle);
  if (!handleCheck.ok) {
    return NextResponse.json(
      {
        code: handleCheck.code,
        field: 'handle',
        error: handleCheck.message,
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const db = getDb();
  const [taken] = await db
    .select({ id: collectors.id })
    .from(collectors)
    .where(eq(collectors.handle, handleCheck.normalized))
    .limit(1);

  if (taken) {
    return NextResponse.json(
      {
        code: 'taken',
        field: 'handle',
        error: `${formatCollectorHandle(handleCheck.normalized)} is already claimed. Try another handle.`,
      },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const uniqueStarterIds = Array.from(new Set(parsed.data.starterFragranceIds));

  try {
    const result = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(collectors)
        .values({
          authUserId: session.user.id,
          handle: handleCheck.normalized,
          role: 'collector',
          displayName: parsed.data.displayName,
          location: parsed.data.location?.trim() || null,
        })
        .returning({
          id: collectors.id,
          handle: collectors.handle,
          displayName: collectors.displayName,
          location: collectors.location,
          role: collectors.role,
        });

      let addedCount = 0;

      if (uniqueStarterIds.length > 0) {
        // Cross-ticket contract #1: only published catalog Fragrances may be picked.
        const publishedRows = await tx
          .select({ id: fragrances.id })
          .from(fragrances)
          .where(
            and(
              inArray(fragrances.id, uniqueStarterIds),
              publishedFragrancesWhere(),
            ),
          );

        const publishedIdSet = new Set(publishedRows.map((row) => row.id));
        const orderedIds = uniqueStarterIds.filter((id) => publishedIdSet.has(id));

        if (orderedIds.length > 0) {
          await tx.insert(shelfEntries).values(
            orderedIds.map((fragranceId, idx) => ({
              collectorId: created.id,
              fragranceId,
              status: 'Owned' as const,
              bottleFormat: 'Full Bottle' as const,
              personalRating: null,
              privateNote: null,
              displayOrder: idx,
              isSignatureTray: idx < 4,
            })),
          );
          addedCount = orderedIds.length;
        }
      }

      return { collector: created, addedCount };
    });

    return NextResponse.json(
      {
        collector: result.collector,
        addedCount: result.addedCount,
        redirectTo: `/${formatCollectorHandle(result.collector.handle)}`,
      },
      { status: 201, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    if (isUniqueViolation(err)) {
      return NextResponse.json(
        {
          code: 'taken',
          field: 'handle',
          error: `${formatCollectorHandle(handleCheck.normalized)} is already claimed. Try another handle.`,
        },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    console.error('Failed to complete onboarding:', err);
    return NextResponse.json(
      { error: 'Unable to save your Shelf right now. Please try again.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
