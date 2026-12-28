import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  COLLECTOR_SAFE_COLUMNS,
  insertStarterShelfEntries,
} from '@/db/queries/collectors';
import { collectors } from '@/db/schema';
import {
  OnboardingPayloadSchema,
  resolveOnboardingRedirectTarget,
  validateCollectorHandle,
} from '@/domain/auth';
import { formatCollectorHandle } from '@/domain/shelf';
import { getCollectorByAuthUserId, getSessionFromHeaders } from '@/lib/session';

export const dynamic = 'force-dynamic';

type PgErrorInfo = {
  code?: string;
  constraint?: string;
};

function getPgErrorInfo(err: unknown): PgErrorInfo {
  if (!err || typeof err !== 'object') return {};
  const record = err as {
    code?: unknown;
    constraint?: unknown;
    constraint_name?: unknown;
    cause?: {
      code?: unknown;
      constraint?: unknown;
      constraint_name?: unknown;
    };
  };
  const code =
    typeof record.code === 'string'
      ? record.code
      : typeof record.cause?.code === 'string'
        ? record.cause.code
        : undefined;
  const constraint =
    typeof record.constraint === 'string'
      ? record.constraint
      : typeof record.constraint_name === 'string'
        ? record.constraint_name
        : typeof record.cause?.constraint === 'string'
          ? record.cause.constraint
          : typeof record.cause?.constraint_name === 'string'
            ? record.cause.constraint_name
            : undefined;
  return { code, constraint };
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
    const rawBody = (await request.json().catch(() => null)) as { next?: unknown } | null;
    const rawNext = typeof rawBody?.next === 'string' ? rawBody.next : undefined;
    return NextResponse.json(
      {
        collector: existingCollector,
        alreadyOnboarded: true,
        redirectTo: resolveOnboardingRedirectTarget(existingCollector.handle, rawNext),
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
        .returning(COLLECTOR_SAFE_COLUMNS);

      const addedCount = await insertStarterShelfEntries(tx, created.id, {
        by: 'id',
        values: uniqueStarterIds,
      });

      return { collector: created, addedCount };
    });

    return NextResponse.json(
      {
        collector: result.collector,
        addedCount: result.addedCount,
        redirectTo: resolveOnboardingRedirectTarget(result.collector.handle, parsed.data.next),
      },
      { status: 201, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    const pgErr = getPgErrorInfo(err);
    if (pgErr.code === '23505') {
      const racedCollector = await getCollectorByAuthUserId(session.user.id);
      if (racedCollector) {
        return NextResponse.json(
          {
            collector: racedCollector,
            alreadyOnboarded: true,
            redirectTo: resolveOnboardingRedirectTarget(racedCollector.handle, parsed.data.next),
          },
          { status: 200, headers: { 'Cache-Control': 'no-store' } },
        );
      }

      if (!pgErr.constraint || pgErr.constraint.includes('handle')) {
        return NextResponse.json(
          {
            code: 'taken',
            field: 'handle',
            error: `${formatCollectorHandle(handleCheck.normalized)} is already claimed. Try another handle.`,
          },
          { status: 409, headers: { 'Cache-Control': 'no-store' } },
        );
      }
    }

    console.error('Failed to complete onboarding:', err);
    return NextResponse.json(
      { error: 'Unable to save your Shelf right now. Please try again.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
