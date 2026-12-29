import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { createRecReply } from '@/db/queries/recs';
import { RecReplyCreateSchema, RecRequestIdSchema } from '@/domain/recs';
import { PRIVATE_SHELF_HEADERS, requireAuthenticatedCollector } from '@/lib/shelf-api';

export const dynamic = 'force-dynamic';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Please sign in to reply with Fragrance picks.',
    needsOnboarding: 'Claim your @handle first to reply to Rec Requests.',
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

  const parsed = RecReplyCreateSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      {
        field: typeof issue?.path[0] === 'string' ? issue.path[0] : undefined,
        error: issue?.message ?? 'Check your reply details and try again.',
      },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  try {
    const result = await createRecReply(auth.collector.id, parsedId.data, parsed.data);
    if (!result.ok) {
      if (result.code === 'request_not_found') {
        return NextResponse.json(
          { error: 'Rec Request not found.' },
          { status: 404, headers: PRIVATE_SHELF_HEADERS },
        );
      }
      if (result.code === 'invalid_fragrances') {
        return NextResponse.json(
          {
            field: 'fragranceIds',
            error: 'All tagged Fragrances must exist in the published catalog.',
          },
          { status: 400, headers: PRIVATE_SHELF_HEADERS },
        );
      }
      return NextResponse.json(
        { error: 'Collector profile not found.' },
        { status: 404, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    revalidatePath('/recs');
    revalidatePath(`/recs/${parsedId.data}`);

    return NextResponse.json(
      { reply: result.reply },
      { status: 201, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (error) {
    console.error('[POST /api/recs/[id]/replies] Failed to create reply:', error);
    return NextResponse.json(
      { error: 'Unable to post your reply right now. Please try again.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
