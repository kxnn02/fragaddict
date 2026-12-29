import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { createRecReplyReport } from '@/db/queries/recs';
import { RecReplyIdSchema, RecReplyReportCreateSchema } from '@/domain/recs';
import { PRIVATE_SHELF_HEADERS, requireAuthenticatedCollector } from '@/lib/shelf-api';

export const dynamic = 'force-dynamic';

type RouteContext = {
  params: Promise<{ replyId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Please sign in to report a reply.',
    needsOnboarding: 'Claim your @handle first to report a reply.',
  });
  if (!auth.ok) {
    return auth.response;
  }

  const { replyId } = await context.params;
  const parsedId = RecReplyIdSchema.safeParse(replyId);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: parsedId.error.issues[0]?.message ?? 'Invalid Reply ID.' },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  const parsed = RecReplyReportCreateSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      {
        field: typeof issue?.path[0] === 'string' ? issue.path[0] : undefined,
        error: issue?.message ?? 'Invalid report payload.',
      },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  try {
    const result = await createRecReplyReport(
      auth.collector.id,
      parsedId.data,
      parsed.data,
    );

    if (!result.ok) {
      if (result.code === 'reply_not_found') {
        return NextResponse.json(
          { error: 'Reply not found.' },
          { status: 404, headers: PRIVATE_SHELF_HEADERS },
        );
      }
      if (result.code === 'self_report') {
        return NextResponse.json(
          { error: 'You cannot report your own reply.' },
          { status: 400, headers: PRIVATE_SHELF_HEADERS },
        );
      }
      return NextResponse.json(
        { code: 'already_reported', error: 'You have already reported this reply.' },
        { status: 409, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    revalidatePath(`/recs/${result.recRequestId}`);

    return NextResponse.json(
      { reported: true, reportId: result.reportId },
      { status: 201, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (error) {
    console.error('[POST /api/recs/replies/[replyId]/report] Failed:', error);
    return NextResponse.json(
      { error: 'Unable to submit your report right now. Please try again.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
