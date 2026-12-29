import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { toggleCollectorSimilarityVote } from '@/db/queries/reviews';
import { PRIVATE_SHELF_HEADERS, requireAuthenticatedCollector } from '@/lib/shelf-api';

const VoteIdSchema = z.string().uuid('Invalid Similarity Vote ID.');

type RouteContext = {
  params: Promise<{ voteId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Please sign in to vote on Similarity pairs.',
    needsOnboarding: 'Claim your @handle first to vote on Similarity pairs.',
  });
  if (!auth.ok) {
    return auth.response;
  }

  const { voteId } = await context.params;
  const parsedId = VoteIdSchema.safeParse(voteId);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: parsedId.error.issues[0]?.message ?? 'Invalid Similarity Vote ID.' },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  try {
    const result = await toggleCollectorSimilarityVote(auth.collector.id, parsedId.data);
    if (!result.ok) {
      return NextResponse.json(
        { error: 'Similarity Vote pair not found.' },
        { status: 404, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    for (const slug of result.fragranceSlugs) {
      revalidatePath(`/fragrances/${slug}`);
    }

    return NextResponse.json(
      {
        similarityVoteId: parsedId.data,
        voted: result.voted,
        voteCount: result.voteCount,
      },
      { status: 200, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (error) {
    console.error('[POST /api/similarity-votes/[voteId]/toggle] Failed to toggle vote:', error);
    return NextResponse.json(
      { error: 'Unable to update your Similarity Vote right now. Please try again.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
