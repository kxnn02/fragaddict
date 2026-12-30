import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import {
  listAdminCollectors,
  searchLinkableCollectors,
  setCollectorAdminRole,
} from '@/db/queries/admin';
import {
  ADMIN_COLLECTOR_SEARCH_MAX_RESULTS,
  AdminCollectorSearchQuerySchema,
  AdminRoleMutationSchema,
  getAdminRoleErrorHttpStatus,
} from '@/domain/admin';
import { requireAdminCollector } from '@/lib/admin-api';
import { PRIVATE_SHELF_HEADERS } from '@/lib/shelf-api';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireAdminCollector(request);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const rawQuery = url.searchParams.get('q') ?? '';
  const parsedQuery = AdminCollectorSearchQuerySchema.safeParse(rawQuery);
  if (!parsedQuery.success) {
    return NextResponse.json(
      {
        error:
          parsedQuery.error.issues[0]?.message ??
          'Invalid Collector search query.',
      },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  const rawLimit = Number(url.searchParams.get('limit'));
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.min(Math.trunc(rawLimit), ADMIN_COLLECTOR_SEARCH_MAX_RESULTS)
      : 10;

  try {
    const [admins, matches] = await Promise.all([
      listAdminCollectors(),
      parsedQuery.data
        ? searchLinkableCollectors(parsedQuery.data, limit)
        : Promise.resolve([]),
    ]);

    return NextResponse.json(
      {
        admins,
        matches,
        currentAdminCollectorId: auth.collector.id,
      },
      { status: 200, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (error) {
    console.error('[GET /api/admin/roles] Failed:', error);
    return NextResponse.json(
      { error: 'Unable to load Admin Collectors right now.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}

async function handleRoleMutation(request: Request) {
  const auth = await requireAdminCollector(request);
  if (!auth.ok) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  const parsed = AdminRoleMutationSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? 'Invalid Admin Role update payload.',
      },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  const target = parsed.data.collectorId
    ? { collectorId: parsed.data.collectorId }
    : { handle: parsed.data.handle! };

  try {
    const result = await setCollectorAdminRole({
      target,
      nextRole: parsed.data.role,
      source: 'admin_ui',
      actorCollectorId: auth.collector.id,
      reason: parsed.data.reason,
    });

    if (!result.ok) {
      return NextResponse.json(
        { code: result.code, error: result.error },
        {
          status: getAdminRoleErrorHttpStatus(result.code),
          headers: PRIVATE_SHELF_HEADERS,
        },
      );
    }

    revalidatePath('/admin');
    const admins = await listAdminCollectors();

    return NextResponse.json(
      {
        ok: true,
        changed: result.changed,
        collector: result.collector,
        previousRole: result.previousRole,
        nextRole: result.nextRole,
        auditLogId: result.auditLogId,
        admins,
      },
      { status: 200, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (error) {
    console.error(`[${request.method} /api/admin/roles] Failed:`, error);
    return NextResponse.json(
      { error: 'Unable to update Collector role right now.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}

export async function POST(request: Request) {
  return handleRoleMutation(request);
}

export async function PATCH(request: Request) {
  return handleRoleMutation(request);
}
