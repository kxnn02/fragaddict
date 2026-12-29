import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { deleteCollectorReview } from '@/db/queries/reviews';
import { PRIVATE_SHELF_HEADERS, requireAuthenticatedCollector } from '@/lib/shelf-api';

const ReviewIdSchema = z.string().uuid('Invalid Review ID.');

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
}
