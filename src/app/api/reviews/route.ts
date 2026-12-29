import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { refreshFragranceEmbedding } from '@/db/queries/copilot';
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

  try {
    const result = await upsertCollectorReview(auth.collector.id, parsed.data);
    if (!result.ok) {
      if (result.code === 'review_hidden') {
        return NextResponse.json(
          { error: 'Your previous Review for this Fragrance was hidden by moderation.' },
          { status: 403, headers: PRIVATE_SHELF_HEADERS },
        );
      }
      if (result.code === 'collector_not_found') {
        return NextResponse.json(
          { error: 'Collector profile not found.' },
          { status: 404, headers: PRIVATE_SHELF_HEADERS },
        );
      }
      return NextResponse.json(
        { error: 'Fragrance not found in the published catalog.' },
        { status: 404, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    revalidatePath(`/fragrances/${result.fragranceSlug}`);
    // Best-effort refresh of pgvector + FTS document so Copilot sees the new Review impressions (#26).
    refreshFragranceEmbedding(parsed.data.fragranceId).catch((err) => {
      console.warn('[POST /api/reviews] Failed to refresh fragrance embedding:', err);
    });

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
  } catch (error) {
    console.error('[POST /api/reviews] Failed to save review:', error);
    return NextResponse.json(
      { error: 'Unable to save your Review right now. Please try again.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
