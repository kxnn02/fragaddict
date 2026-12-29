import { NextResponse, type NextRequest } from 'next/server';
import {
  SUBMISSION_IMAGE_MAX_BYTES,
  isR2StorageStubEnabled,
  isSafeSubmissionObjectKey,
  isSubmissionImageMimeType,
  validateImageMagicBytes,
} from '@/domain/submissions';
import {
  verifyStubUploadToken,
  writeStubStorageObject,
} from '@/lib/storage/r2';

export const dynamic = 'force-dynamic';

const STUB_HEADERS = {
  'Cache-Control': 'no-store',
} as const;

export async function PUT(request: NextRequest) {
  if (!isR2StorageStubEnabled()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404, headers: STUB_HEADERS });
  }

  const { searchParams } = request.nextUrl;
  const key = searchParams.get('key') ?? '';
  const contentTypeParam = searchParams.get('contentType') ?? '';
  const maxBytesRaw = searchParams.get('maxBytes') ?? '';
  const expRaw = searchParams.get('exp') ?? '';
  const sig = searchParams.get('sig') ?? '';

  const maxBytes = Number.parseInt(maxBytesRaw, 10);
  const exp = Number.parseInt(expRaw, 10);

  if (
    !isSafeSubmissionObjectKey(key) ||
    !isSubmissionImageMimeType(contentTypeParam) ||
    !Number.isInteger(maxBytes) ||
    maxBytes < 1 ||
    maxBytes > SUBMISSION_IMAGE_MAX_BYTES ||
    !Number.isInteger(exp) ||
    !sig
  ) {
    return NextResponse.json(
      { error: 'Invalid upload parameters.' },
      { status: 400, headers: STUB_HEADERS },
    );
  }

  const validSig = verifyStubUploadToken(
    {
      key,
      contentType: contentTypeParam,
      maxBytes,
      exp,
    },
    sig,
  );

  if (!validSig) {
    return NextResponse.json(
      { error: 'Invalid or expired presigned upload token.' },
      { status: 403, headers: STUB_HEADERS },
    );
  }

  const requestContentType = (request.headers.get('content-type') ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (requestContentType !== contentTypeParam) {
    return NextResponse.json(
      { error: 'Upload Content-Type does not match presigned URL.' },
      { status: 400, headers: STUB_HEADERS },
    );
  }

  const buffer = Buffer.from(await request.arrayBuffer());
  if (
    buffer.byteLength < 1 ||
    buffer.byteLength > maxBytes ||
    buffer.byteLength > SUBMISSION_IMAGE_MAX_BYTES
  ) {
    return NextResponse.json(
      { error: 'Uploaded image size exceeds presigned limit.' },
      { status: 413, headers: STUB_HEADERS },
    );
  }

  if (!validateImageMagicBytes(buffer, contentTypeParam)) {
    return NextResponse.json(
      { error: 'File contents do not match a valid JPG, PNG, or WebP image.' },
      { status: 400, headers: STUB_HEADERS },
    );
  }

  await writeStubStorageObject({
    objectKey: key,
    contentType: contentTypeParam,
    bytes: buffer,
  });

  return NextResponse.json(
    {
      ok: true,
      objectKey: key,
      publicUrl: `/api/test/storage/object/${key}`,
    },
    { status: 200, headers: STUB_HEADERS },
  );
}
