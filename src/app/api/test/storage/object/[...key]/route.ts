import { NextResponse } from 'next/server';
import {
  isR2StorageStubEnabled,
  isSafeSubmissionObjectKey,
} from '@/domain/submissions';
import { readStubStorageObject } from '@/lib/storage/r2';

export const dynamic = 'force-dynamic';

type RouteContext = {
  params: Promise<{ key: string[] }>;
};

export async function GET(_request: Request, context: RouteContext) {
  if (!isR2StorageStubEnabled()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const { key: segments } = await context.params;
  const objectKey = segments.join('/');
  if (!isSafeSubmissionObjectKey(objectKey)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const stored = await readStubStorageObject(objectKey);
  if (!stored) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(stored.bytes), {
    status: 200,
    headers: {
      'Content-Type': stored.contentType,
      'Content-Length': String(stored.bytes.byteLength),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
}
