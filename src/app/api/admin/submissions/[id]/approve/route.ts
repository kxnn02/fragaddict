import { NextResponse } from 'next/server';
import { approveCatalogSubmission } from '@/db/queries/admin';
import { refreshFragranceEmbedding } from '@/db/queries/copilot';
import {
  AdminSubmissionApproveSchema,
  AdminSubmissionIdSchema,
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

  const parsed = AdminSubmissionApproveSchema.safeParse(rawBody);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      {
        field: typeof issue?.path[0] === 'string' ? issue.path[0] : undefined,
        error: issue?.message ?? 'Invalid approval payload.',
      },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  try {
    const result = await approveCatalogSubmission(
      auth.collector.id,
      parsedId.data,
      parsed.data,
    );

    if (!result.ok) {
      const status =
        result.code === 'not_found' || result.code === 'house_not_found' ? 404 : 409;
      return NextResponse.json(
        { code: result.code, error: result.error },
        { status, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    revalidateCatalogModerationPaths({
      fragranceSlugs: [result.slug],
      houseSlugs: [result.houseSlug],
      collectorHandles: result.submitterHandle ? [result.submitterHandle] : [],
    });

    refreshFragranceEmbedding(result.fragranceId).catch((err) => {
      console.warn('[POST /api/admin/submissions/[id]/approve] Failed to refresh fragrance embedding:', err);
    });

    return NextResponse.json(
      {
        ok: true,
        fragranceId: result.fragranceId,
        slug: result.slug,
        houseSlug: result.houseSlug,
        action: result.action,
      },
      { status: 200, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (error) {
    console.error('[POST /api/admin/submissions/[id]/approve] Failed:', error);
    return NextResponse.json(
      { error: 'Unable to approve Catalog Submission right now.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
