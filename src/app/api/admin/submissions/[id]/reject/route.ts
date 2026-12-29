import { NextResponse } from 'next/server';
import { rejectCatalogSubmission } from '@/db/queries/admin';
import {
  AdminSubmissionIdSchema,
  AdminSubmissionRejectSchema,
} from '@/domain/admin';
import {
  requireAdminCollector,
  revalidateCatalogModerationPaths,
} from '@/lib/admin-api';
import { PRIVATE_SHELF_HEADERS } from '@/lib/shelf-api';

export const dynamic = 'force-dynamic';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAdminCollector(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const parsedId = AdminSubmissionIdSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: parsedId.error.issues[0]?.message ?? 'Invalid submission ID.' },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  let rawBody: unknown = {};
  try {
    const text = await request.text();
    if (text.trim()) {
      rawBody = JSON.parse(text);
    }
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  const parsed = AdminSubmissionRejectSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid rejection payload.' },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  try {
    const result = await rejectCatalogSubmission(
      auth.collector.id,
      parsedId.data,
      parsed.data.reason,
    );

    if (!result.ok) {
      const status = result.code === 'not_found' ? 404 : 409;
      return NextResponse.json(
        { code: result.code, error: result.error },
        { status, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    revalidateCatalogModerationPaths({
      collectorHandles: result.submitterHandle ? [result.submitterHandle] : [],
    });

    return NextResponse.json(
      {
        ok: true,
        fragranceId: result.fragranceId,
      },
      { status: 200, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (error) {
    console.error('[POST /api/admin/submissions/[id]/reject] Failed:', error);
    return NextResponse.json(
      { error: 'Unable to reject Catalog Submission right now.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
