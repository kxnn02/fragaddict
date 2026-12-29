import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { deleteCollectorReview } from '@/db/queries/reviews';
import { ReviewIdSchema } from '@/domain/reviews';
import { PRIVATE_SHELF_HEADERS, requireAuthenticatedCollector } from '@/lib/shelf-api';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function DELETE(request: Request, context: RouteContext) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Please sign in to manage your Review.',
    needsOnboarding: 'Claim your @handle first to manage your Review.',
  });
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  const parsedId = ReviewIdSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: parsedId.error.issues[0]?.message ?? 'Invalid Review ID.' },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  try {
    const result = await deleteCollectorReview(auth.collector.id, parsedId.data);
    if (!result.deleted) {
      return NextResponse.json(
        { error: 'Review not found.' },
        { status: 404, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    if (result.fragranceSlug) {
      revalidatePath(`/fragrances/${result.fragranceSlug}`);
    }

    return NextResponse.json(
      { deleted: true, reviewId: parsedId.data },
      { status: 200, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (error) {
    console.error('[DELETE /api/reviews/[id]] Failed to delete review:', error);
    return NextResponse.json(
      { error: 'Unable to delete your Review right now. Please try again.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
