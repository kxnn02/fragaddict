import { revalidatePath } from 'next/cache';
import { NextResponse, type NextRequest } from 'next/server';
import { createRecRequest, listPublicRecRequests } from '@/db/queries/recs';
import {
  parseRecListSearchParams,
  RecRequestCreateSchema,
} from '@/domain/recs';
import { PRIVATE_SHELF_HEADERS, requireAuthenticatedCollector } from '@/lib/shelf-api';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const filters = parseRecListSearchParams({
    wearContext: searchParams.get('wearContext') ?? undefined,
    wear: searchParams.get('wear') ?? undefined,
    priceTier: searchParams.get('priceTier') ?? undefined,
    price: searchParams.get('price') ?? undefined,
  });

  const data = await listPublicRecRequests(filters);

  return NextResponse.json(data, {
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Please sign in to post a Rec Request.',
    needsOnboarding: 'Claim your @handle first to post a Rec Request.',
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

  const parsed = RecRequestCreateSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      {
        field: typeof issue?.path[0] === 'string' ? issue.path[0] : undefined,
        error: issue?.message ?? 'Check your Rec Request details and try again.',
      },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  try {
    const result = await createRecRequest(auth.collector.id, parsed.data);
    if (!result.ok) {
      return NextResponse.json(
        { error: 'Collector profile not found.' },
        { status: 404, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    revalidatePath('/recs');

    return NextResponse.json(
      { recRequest: result.recRequest },
      { status: 201, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (error) {
    console.error('[POST /api/recs] Failed to create Rec Request:', error);
    return NextResponse.json(
      { error: 'Unable to post your Rec Request right now. Please try again.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
