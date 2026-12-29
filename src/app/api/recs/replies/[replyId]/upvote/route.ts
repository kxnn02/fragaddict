import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { toggleRecReplyUpvote } from '@/db/queries/recs';
import { RecReplyIdSchema } from '@/domain/recs';
import { PRIVATE_SHELF_HEADERS, requireAuthenticatedCollector } from '@/lib/shelf-api';

export const dynamic = 'force-dynamic';

type RouteContext = {
  params: Promise<{ replyId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Please sign in to upvote replies.',
    needsOnboarding: 'Claim your @handle first to upvote replies.',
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

  try {
    const result = await toggleRecReplyUpvote(auth.collector.id, parsedId.data);
    if (!result.ok) {
      return NextResponse.json(
        { error: 'Reply not found.' },
        { status: 404, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    revalidatePath(`/recs/${result.recRequestId}`);

    return NextResponse.json(
      {
        upvoted: result.upvoted,
        upvoteCount: result.upvoteCount,
      },
      { status: 200, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (error) {
    console.error('[POST /api/recs/replies/[replyId]/upvote] Failed:', error);
    return NextResponse.json(
      { error: 'Unable to update upvote right now. Please try again.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
