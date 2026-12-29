import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { upsertCollectorInspiredByRating } from '@/db/queries/reviews';
import { InspiredByRatingUpsertSchema } from '@/domain/reviews';
import { PRIVATE_SHELF_HEADERS, requireAuthenticatedCollector } from '@/lib/shelf-api';

const LinkIdSchema = z.string().uuid('Invalid Inspired-By Link ID.');

type RouteContext = {
  params: Promise<{ linkId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Please sign in to rate an Inspired-By Link.',
    needsOnboarding: 'Claim your @handle first to rate an Inspired-By Link.',
  });
  if (!auth.ok) {
    return auth.response;
  }

  const { linkId } = await context.params;
  const parsedId = LinkIdSchema.safeParse(linkId);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: parsedId.error.issues[0]?.message ?? 'Invalid Inspired-By Link ID.' },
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

  const parsed = InspiredByRatingUpsertSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      {
        field: typeof issue?.path[0] === 'string' ? issue.path[0] : undefined,
        error: issue?.message ?? 'Invalid Inspired-By rating payload.',
      },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  try {
    const result = await upsertCollectorInspiredByRating(
      auth.collector.id,
      parsedId.data,
      parsed.data,
    );
    if (!result.ok) {
      return NextResponse.json(
        { error: 'Inspired-By Link not found.' },
        { status: 404, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    for (const slug of result.fragranceSlugs) {
      revalidatePath(`/fragrances/${slug}`);
    }

    return NextResponse.json(
      {
        inspiredByLinkId: parsedId.data,
        aggregate: result.aggregate,
        viewerRating: result.viewerRating,
      },
      { status: 200, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (error) {
    console.error('[POST /api/inspired-by-links/[linkId]/rating] Failed to save rating:', error);
    return NextResponse.json(
      { error: 'Unable to save your Closeness rating right now. Please try again.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
