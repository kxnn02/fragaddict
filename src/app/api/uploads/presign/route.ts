import { NextResponse } from 'next/server';
import { UploadPresignRequestSchema } from '@/domain/submissions';
import {
  PRIVATE_SHELF_HEADERS,
  requireAuthenticatedCollector,
} from '@/lib/shelf-api';
import { getStorageAdapter } from '@/lib/storage/r2';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Please sign in to upload a bottle photo.',
    needsOnboarding: 'Claim your @handle first before uploading a bottle photo.',
  });
  if (!auth.ok) return auth.response;

  const storage = getStorageAdapter();
  if (!storage) {
    return NextResponse.json(
      {
        code: 'storage_unconfigured',
        error:
          'Bottle photo upload storage is not configured right now. You can still submit without a photo.',
      },
      { status: 503, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON payload.' },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  const parsed = UploadPresignRequestSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        field: firstIssue?.path[0] ? String(firstIssue.path[0]) : undefined,
        error: firstIssue?.message ?? 'Invalid bottle photo upload metadata.',
      },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  try {
    const target = await storage.createPresignedUpload({
      collectorId: auth.collector.id,
      contentType: parsed.data.contentType,
      byteSize: parsed.data.byteSize,
    });

    return NextResponse.json(target, {
      status: 200,
      headers: PRIVATE_SHELF_HEADERS,
    });
  } catch (err) {
    console.error('Failed to presign bottle upload:', err);
    return NextResponse.json(
      { error: 'Unable to prepare bottle photo upload. Please try again.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
