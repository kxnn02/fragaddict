import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  isR2StorageStubEnabled,
  isSafeSubmissionObjectKey,
} from '@/domain/submissions';
import {
  deleteStubStorageObject,
  readStubStorageObject,
} from '@/lib/storage/r2';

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

export async function DELETE(request: Request, context: RouteContext) {
  const expectedSecret = process.env.FRAGADDICT_TEST_AUTH_SECRET?.trim();
  if (!isR2StorageStubEnabled() || !expectedSecret) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const supplied = request.headers.get('x-test-auth-secret')?.trim() ?? '';
  const expectedBuf = Buffer.from(expectedSecret, 'utf8');
  const suppliedBuf = Buffer.from(supplied, 'utf8');
  const match =
    expectedBuf.length === suppliedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, suppliedBuf);

  if (!match) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { key: segments } = await context.params;
  const objectKey = segments.join('/');
  if (!isSafeSubmissionObjectKey(objectKey)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  await deleteStubStorageObject(objectKey);
  return NextResponse.json({ ok: true }, { status: 200 });
}
