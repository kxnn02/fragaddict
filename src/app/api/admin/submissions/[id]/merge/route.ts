import { NextResponse } from 'next/server';
import { mergeCatalogSubmission } from '@/db/queries/admin';
import {
  AdminSubmissionIdSchema,
  AdminSubmissionMergeSchema,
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

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  const parsed = AdminSubmissionMergeSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid merge payload.' },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  try {
    const result = await mergeCatalogSubmission(
      auth.collector.id,
      parsedId.data,
      parsed.data.targetFragranceId,
      parsed.data.note,
    );

    if (!result.ok) {
      const status =
        result.code === 'source_not_found' || result.code === 'target_not_found'
          ? 404
          : result.code === 'same_fragrance'
            ? 400
            : 409;
      return NextResponse.json(
        { code: result.code, error: result.error },
        { status, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    revalidateCatalogModerationPaths({
      fragranceSlugs: [result.targetSlug],
      collectorHandles: result.affectedCollectorHandles,
    });

    return NextResponse.json(
      {
        ok: true,
        sourceFragranceId: result.sourceFragranceId,
        targetFragranceId: result.targetFragranceId,
        targetSlug: result.targetSlug,
        repointedShelfEntries: result.repointedShelfEntries,
        dedupedShelfEntries: result.dedupedShelfEntries,
        repointedReviews: result.repointedReviews,
        dedupedReviews: result.dedupedReviews,
      },
      { status: 200, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (error) {
    console.error('[POST /api/admin/submissions/[id]/merge] Failed:', error);
    return NextResponse.json(
      { error: 'Unable to merge Catalog Submission right now.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
