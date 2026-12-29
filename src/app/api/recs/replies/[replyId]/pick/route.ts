import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { toggleRecReplyPicked } from '@/db/queries/recs';
import { RecReplyIdSchema } from '@/domain/recs';
import { PRIVATE_SHELF_HEADERS, requireAuthenticatedCollector } from '@/lib/shelf-api';

export const dynamic = 'force-dynamic';

type RouteContext = {
  params: Promise<{ replyId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Please sign in to mark a reply Picked / Helpful.',
    needsOnboarding: 'Claim your @handle first to manage your Rec Request.',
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
    const result = await toggleRecReplyPicked(auth.collector.id, parsedId.data);
    if (!result.ok) {
      if (result.code === 'forbidden') {
        return NextResponse.json(
          { error: 'Only the Collector who posted this Rec Request can mark replies Picked / Helpful.' },
          { status: 403, headers: PRIVATE_SHELF_HEADERS },
        );
      }
      return NextResponse.json(
        { error: 'Reply not found.' },
        { status: 404, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    revalidatePath('/recs');
    revalidatePath(`/recs/${result.recRequestId}`);

    return NextResponse.json(
      {
        isPicked: result.isPicked,
        pickedAt: result.pickedAt,
      },
      { status: 200, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (error) {
    console.error('[POST /api/recs/replies/[replyId]/pick] Failed:', error);
    return NextResponse.json(
      { error: 'Unable to update Picked status right now. Please try again.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
