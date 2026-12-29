import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { upsertCollectorReview } from '@/db/queries/reviews';
import { ReviewUpsertSchema } from '@/domain/reviews';
import { PRIVATE_SHELF_HEADERS, requireAuthenticatedCollector } from '@/lib/shelf-api';

export async function POST(request: Request) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Please sign in to write a Review.',
    needsOnboarding: 'Claim your @handle first to write a Review.',
  });
  if (!auth.ok) {
    return auth.response;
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

  const parsed = ReviewUpsertSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      {
        field: typeof issue?.path[0] === 'string' ? issue.path[0] : undefined,
        error: issue?.message ?? 'Invalid Review payload.',
      },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  const result = await upsertCollectorReview(auth.collector.id, parsed.data);
  if (!result.ok) {
    return NextResponse.json(
      { error: 'Fragrance not found in the published catalog.' },
      { status: 404, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  revalidatePath(`/fragrances/${result.fragranceSlug}`);

  return NextResponse.json(
    {
      review: result.review,
      created: result.created,
    },
    {
      status: result.created ? 201 : 200,
      headers: PRIVATE_SHELF_HEADERS,
    },
  );
}
