import { NextResponse } from 'next/server';
import { moderateFlaggedReport } from '@/db/queries/admin';
import {
  AdminReportActionSchema,
  AdminReportIdSchema,
  AdminReportTypeSchema,
} from '@/domain/admin';
import {
  requireAdminCollector,
  revalidateCatalogModerationPaths,
} from '@/lib/admin-api';
import { PRIVATE_SHELF_HEADERS } from '@/lib/shelf-api';

export const dynamic = 'force-dynamic';

type RouteContext = {
  params: Promise<{ type: string; id: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAdminCollector(request);
  if (!auth.ok) return auth.response;

  const { type, id } = await context.params;

  const parsedType = AdminReportTypeSchema.safeParse(type);
  if (!parsedType.success) {
    return NextResponse.json(
      { error: 'Invalid report type.' },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  const parsedId = AdminReportIdSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: parsedId.error.issues[0]?.message ?? 'Invalid report ID.' },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  const parsed = AdminReportActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid moderation action.' },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  try {
    const result = await moderateFlaggedReport(
      auth.collector.id,
      parsedType.data,
      parsedId.data,
      parsed.data.action,
      parsed.data.note,
    );

    if (!result.ok) {
      const status = result.code === 'not_found' ? 404 : 409;
      return NextResponse.json(
        { code: result.code, error: result.error },
        { status, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    revalidateCatalogModerationPaths({
      fragranceSlugs: result.fragranceSlug ? [result.fragranceSlug] : [],
      recRequestIds: result.recRequestId ? [result.recRequestId] : [],
    });

    return NextResponse.json(
      {
        ok: true,
        reportId: result.reportId,
        reportType: result.reportType,
        action: result.action,
      },
      { status: 200, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (error) {
    console.error('[POST /api/admin/reports/[type]/[id]] Failed:', error);
    return NextResponse.json(
      { error: 'Unable to process this report right now.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
