import { NextResponse } from 'next/server';
import { createPendingCatalogSubmission } from '@/db/queries/submissions';
import {
  CatalogSubmissionCreateSchema,
  isCollectorSubmissionObjectKey,
} from '@/domain/submissions';
import {
  PRIVATE_SHELF_HEADERS,
  requireAuthenticatedCollector,
  revalidateCollectorShelfPaths,
} from '@/lib/shelf-api';
import { getStorageAdapter } from '@/lib/storage/r2';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Please sign in to submit a missing Fragrance.',
    needsOnboarding: 'Claim your @handle first to submit a Fragrance to your Shelf.',
  });
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON payload.' },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  const parsed = CatalogSubmissionCreateSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        field: firstIssue?.path[0] ? String(firstIssue.path[0]) : undefined,
        error: firstIssue?.message ?? 'Check your Fragrance submission details and try again.',
      },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  let resolvedImageUrl: string | null = null;
  if (parsed.data.imageKey) {
    if (!isCollectorSubmissionObjectKey(parsed.data.imageKey, auth.collector.id)) {
      return NextResponse.json(
        {
          field: 'imageKey',
          error: 'Bottle photo reference does not belong to your session. Please re-upload.',
        },
        { status: 400, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    const storage = getStorageAdapter();
    if (!storage) {
      return NextResponse.json(
        {
          field: 'imageKey',
          error: 'Bottle photo storage is not configured right now.',
        },
        { status: 503, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    const exists = await storage.verifyObjectExists(parsed.data.imageKey);
    if (!exists) {
      return NextResponse.json(
        {
          field: 'imageKey',
          error: 'Uploaded bottle photo was not found. Please upload the image again.',
        },
        { status: 400, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    resolvedImageUrl = storage.getPublicUrl(parsed.data.imageKey);
  }

  try {
    const result = await createPendingCatalogSubmission(
      auth.collector.id,
      parsed.data,
      resolvedImageUrl,
    );

    if (!result.ok) {
      return NextResponse.json(
        { code: result.code, error: result.error },
        { status: result.code === 'house_not_found' ? 404 : 400, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    revalidateCollectorShelfPaths(auth.collector.handle);

    const shelfUrl = `/@${auth.collector.handle}?mode=spotlight&tab=${encodeURIComponent(result.entry.status)}&entry=${encodeURIComponent(result.fragrance.slug)}`;

    return NextResponse.json(
      {
        entry: result.entry,
        fragrance: result.fragrance,
        house: result.house,
        collectorHandle: auth.collector.handle,
        shelfUrl,
      },
      { status: 201, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (err) {
    console.error('Failed to create pending Catalog Submission:', err);
    return NextResponse.json(
      { error: 'Unable to submit this Fragrance right now. Please try again.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
