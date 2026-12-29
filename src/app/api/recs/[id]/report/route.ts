import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { createRecRequestReport } from '@/db/queries/admin';
import { RecReplyReportCreateSchema, RecRequestIdSchema } from '@/domain/recs';
import { PRIVATE_SHELF_HEADERS, requireAuthenticatedCollector } from '@/lib/shelf-api';

export const dynamic = 'force-dynamic';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Please sign in to report a Rec Request.',
    needsOnboarding: 'Claim your @handle first to report a Rec Request.',
  });
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  const parsedId = RecRequestIdSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: parsedId.error.issues[0]?.message ?? 'Invalid Rec Request ID.' },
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
    const result = await createRecRequestReport(
      auth.collector.id,
      parsedId.data,
      parsed.data,
    );

    if (!result.ok) {
      if (result.code === 'request_not_found') {
        return NextResponse.json(
          { error: 'Rec Request not found.' },
          { status: 404, headers: PRIVATE_SHELF_HEADERS },
        );
      }
      if (result.code === 'self_report') {
        return NextResponse.json(
          { error: 'You cannot report your own Rec Request.' },
          { status: 400, headers: PRIVATE_SHELF_HEADERS },
        );
      }
      return NextResponse.json(
        { code: 'already_reported', error: 'You have already reported this Rec Request.' },
        { status: 409, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    revalidatePath('/admin');
    revalidatePath(`/recs/${parsedId.data}`);

    return NextResponse.json(
      { reported: true, reportId: result.reportId },
      { status: 201, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (error) {
    console.error('[POST /api/recs/[id]/report] Failed:', error);
    return NextResponse.json(
      { error: 'Unable to submit your report right now. Please try again.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
