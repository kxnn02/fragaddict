import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  SUBMISSION_IMAGE_EXT_BY_MIME,
  SUBMISSION_IMAGE_MAX_BYTES,
  isR2StorageStubEnabled,
  isSafeSubmissionObjectKey,
  validateImageMagicBytes,
  type SubmissionImageMimeType,
} from '@/domain/submissions';

/**
 * Cloudflare R2 presigned upload adapter + edge-only test storage stub (#23).
 * Cross-ticket contract #5: only the outermost storage boundary is stubbed in tests.
 */

export type PresignedUploadTarget = {
  mode: 'r2' | 'stub';
  method: 'PUT';
  uploadUrl: string;
  objectKey: string;
  publicUrl: string;
  headers: {
    'Content-Type': SubmissionImageMimeType;
  };
  expiresAt: string;
};

export type StorageAdapter = {
  mode: 'r2' | 'stub';
  createPresignedUpload: (params: {
    collectorId: string;
    contentType: SubmissionImageMimeType;
    byteSize: number;
  }) => Promise<PresignedUploadTarget>;
  getPublicUrl: (objectKey: string) => string;
  verifyObjectExists: (objectKey: string) => Promise<boolean>;
};

type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicBaseUrl: string;
};

function readR2Config(env: Record<string, string | undefined> = process.env): R2Config | null {
  const accountId = env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  const bucketName = env.R2_BUCKET_NAME?.trim();
  const publicBaseUrl = env.R2_PUBLIC_BASE_URL?.trim();

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName || !publicBaseUrl) {
    return null;
  }

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    publicBaseUrl: publicBaseUrl.replace(/\/+$/, ''),
  };
}

function sha256Hex(data: string | Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

function expectedMimeFromObjectKey(
  objectKey: string,
): SubmissionImageMimeType | null {
  const lower = objectKey.toLowerCase();
  if (lower.endsWith('.jpg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return null;
}

function parseTotalBytesFromRangeResponse(
  headers: Headers,
  bodyLength: number,
): number | null {
  const contentRange = headers.get('content-range');
  if (contentRange) {
    const match = contentRange.match(/\/(\d+)$/);
    if (match) {
      const total = Number.parseInt(match[1], 10);
      if (Number.isFinite(total)) return total;
    }
  }
  const contentLength = headers.get('content-length');
  if (contentLength) {
    const parsed = Number.parseInt(contentLength, 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return bodyLength > 0 ? bodyLength : null;
}

export function signR2PresignedPutUrl(params: {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  objectKey: string;
  contentType: SubmissionImageMimeType;
  byteSize: number;
  cacheControl?: string;
  expiresSeconds?: number;
  now?: Date;
}): string {
  const now = params.now ?? new Date();
  const expiresSeconds = Math.min(900, Math.max(60, params.expiresSeconds ?? 300));
  const { amzDate, dateStamp } = formatAmzDate(now);
  const region = 'auto';
  const service = 's3';
  const host = `${params.accountId}.r2.cloudflarestorage.com`;
  const encodedKey = params.objectKey
    .split('/')
    .map((segment) => encodeRfc3986(segment))
    .join('/');
  const canonicalUri = `/${encodeRfc3986(params.bucketName)}/${encodedKey}`;
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  const headerEntries: Array<[string, string]> = [
    ['content-type', params.contentType],
    ['host', host],
  ];
  const trimmedCacheControl = params.cacheControl?.trim();
  if (trimmedCacheControl) {
    headerEntries.push(['cache-control', trimmedCacheControl]);
  }
  headerEntries.sort(([a], [b]) => a.localeCompare(b));

  const signedHeaders = headerEntries.map(([k]) => k).join(';');

  const queryParams: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${params.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresSeconds)],
    ['X-Amz-SignedHeaders', signedHeaders],
  ];
  queryParams.sort(([a], [b]) => a.localeCompare(b));

  const canonicalQuery = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalHeaders = headerEntries.map(([k, v]) => `${k}:${v}\n`).join('');
  const canonicalRequest = [
    'PUT',
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = hmacSha256(kSigning, stringToSign).toString('hex');

  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export type StubUploadTokenPayload = {
  key: string;
  contentType: SubmissionImageMimeType;
  maxBytes: number;
  exp: number;
};

export function getStubSigningSecret(
  env: Record<string, string | undefined> = process.env,
): string {
  return (
    env.FRAGADDICT_TEST_STORAGE_SECRET?.trim() ||
    env.FRAGADDICT_TEST_AUTH_SECRET?.trim() ||
    env.BETTER_AUTH_SECRET?.trim() ||
    'fragaddict-local-r2-stub-signing-key'
  );
}

export function signStubUploadToken(
  payload: StubUploadTokenPayload,
  secret = getStubSigningSecret(),
): string {
  const canonical = `${payload.key}|${payload.contentType}|${payload.maxBytes}|${payload.exp}`;
  return crypto.createHmac('sha256', secret).update(canonical, 'utf8').digest('hex');
}

export function verifyStubUploadToken(
  payload: StubUploadTokenPayload,
  signature: string,
  secret = getStubSigningSecret(),
  nowMs = Date.now(),
): boolean {
  if (!Number.isFinite(payload.exp) || nowMs > payload.exp) {
    return false;
  }
  const expected = signStubUploadToken(payload, secret);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const suppliedBuf = Buffer.from(signature, 'utf8');
  return (
    expectedBuf.length === suppliedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, suppliedBuf)
  );
}

export function getStubStorageRootDir(
  env: Record<string, string | undefined> = process.env,
): string {
  return (
    env.FRAGADDICT_TEST_STORAGE_DIR?.trim() ||
    path.join(os.tmpdir(), 'fragaddict-r2-stub')
  );
}

function resolveStubObjectPath(objectKey: string): string {
  if (!isSafeSubmissionObjectKey(objectKey)) {
    throw new Error('Invalid storage object key.');
  }
  const root = path.resolve(/*turbopackIgnore: true*/ getStubStorageRootDir());
  const fullPath = path.resolve(/*turbopackIgnore: true*/ root, objectKey);
  if (!fullPath.startsWith(`${root}${path.sep}`)) {
    throw new Error('Storage path traversal blocked.');
  }
  return fullPath;
}

export async function writeStubStorageObject(params: {
  objectKey: string;
  contentType: SubmissionImageMimeType;
  bytes: Buffer;
}): Promise<void> {
  const filePath = resolveStubObjectPath(params.objectKey);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, params.bytes);
  await fs.writeFile(
    `${filePath}.meta.json`,
    JSON.stringify({
      contentType: params.contentType,
      byteSize: params.bytes.byteLength,
      createdAt: new Date().toISOString(),
    }),
    'utf8',
  );
}

export async function readStubStorageObject(objectKey: string): Promise<{
  bytes: Buffer;
  contentType: SubmissionImageMimeType;
} | null> {
  try {
    const filePath = resolveStubObjectPath(objectKey);
    const [bytes, metaRaw] = await Promise.all([
      fs.readFile(filePath),
      fs.readFile(`${filePath}.meta.json`, 'utf8'),
    ]);
    const meta = JSON.parse(metaRaw) as { contentType?: SubmissionImageMimeType };
    if (!meta.contentType) return null;
    return { bytes, contentType: meta.contentType };
  } catch {
    return null;
  }
}

export async function stubStorageObjectExists(objectKey: string): Promise<boolean> {
  try {
    const filePath = resolveStubObjectPath(objectKey);
    await fs.access(filePath);
    await fs.access(`${filePath}.meta.json`);
    return true;
  } catch {
    return false;
  }
}

export async function deleteCollectorStubObjects(collectorId: string): Promise<void> {
  if (!isR2StorageStubEnabled()) return;
  const root = path.resolve(/*turbopackIgnore: true*/ getStubStorageRootDir());
  const collectorDir = path.resolve(/*turbopackIgnore: true*/ root, 'submissions', collectorId);
  if (!collectorDir.startsWith(`${root}${path.sep}`)) return;
  await fs.rm(collectorDir, { recursive: true, force: true }).catch(() => {});
}

function buildObjectKey(
  collectorId: string,
  contentType: SubmissionImageMimeType,
): string {
  const ext = SUBMISSION_IMAGE_EXT_BY_MIME[contentType];
  return `submissions/${collectorId}/${crypto.randomUUID()}.${ext}`;
}

export function getStorageAdapter(
  env: Record<string, string | undefined> = process.env,
): StorageAdapter | null {
  if (isR2StorageStubEnabled(env)) {
    const secret = getStubSigningSecret(env);
    return {
      mode: 'stub',
      async createPresignedUpload({ collectorId, contentType, byteSize }) {
        const objectKey = buildObjectKey(collectorId, contentType);
        const exp = Date.now() + 5 * 60 * 1000;
        const sig = signStubUploadToken(
          { key: objectKey, contentType, maxBytes: byteSize, exp },
          secret,
        );
        const qs = new URLSearchParams({
          key: objectKey,
          contentType,
          maxBytes: String(byteSize),
          exp: String(exp),
          sig,
        });
        return {
          mode: 'stub',
          method: 'PUT',
          uploadUrl: `/api/test/storage/upload?${qs.toString()}`,
          objectKey,
          publicUrl: `/api/test/storage/object/${objectKey}`,
          headers: { 'Content-Type': contentType },
          expiresAt: new Date(exp).toISOString(),
        };
      },
      getPublicUrl(objectKey: string) {
        if (!isSafeSubmissionObjectKey(objectKey)) {
          throw new Error('Invalid submission image object key.');
        }
        return `/api/test/storage/object/${objectKey}`;
      },
      async verifyObjectExists(objectKey: string) {
        return stubStorageObjectExists(objectKey);
      },
    };
  }

  const r2 = readR2Config(env);
  if (!r2) {
    return null;
  }

  return {
    mode: 'r2',
    async createPresignedUpload({ collectorId, contentType, byteSize }) {
      const objectKey = buildObjectKey(collectorId, contentType);
      const expiresSeconds = 300;
      const now = new Date();
      const uploadUrl = signR2PresignedPutUrl({
        accountId: r2.accountId,
        accessKeyId: r2.accessKeyId,
        secretAccessKey: r2.secretAccessKey,
        bucketName: r2.bucketName,
        objectKey,
        contentType,
        byteSize,
        expiresSeconds,
        now,
      });
      return {
        mode: 'r2',
        method: 'PUT',
        uploadUrl,
        objectKey,
        publicUrl: `${r2.publicBaseUrl}/${objectKey}`,
        headers: { 'Content-Type': contentType },
        expiresAt: new Date(now.getTime() + expiresSeconds * 1000).toISOString(),
      };
    },
    getPublicUrl(objectKey: string) {
      if (!isSafeSubmissionObjectKey(objectKey)) {
        throw new Error('Invalid submission image object key.');
      }
      return `${r2.publicBaseUrl}/${objectKey}`;
    },
    async verifyObjectExists(objectKey: string) {
      if (!isSafeSubmissionObjectKey(objectKey)) return false;
      const expectedMime = expectedMimeFromObjectKey(objectKey);
      if (!expectedMime) return false;
      try {
        const res = await fetch(`${r2.publicBaseUrl}/${objectKey}`, {
          method: 'GET',
          headers: { Range: 'bytes=0-15' },
        });
        if (!res.ok) return false;

        const actualContentType = (res.headers.get('content-type') ?? '')
          .split(';')[0]
          .trim()
          .toLowerCase();
        if (actualContentType !== expectedMime) return false;

        const headBytes = new Uint8Array(await res.arrayBuffer());
        const totalBytes = parseTotalBytesFromRangeResponse(
          res.headers,
          headBytes.byteLength,
        );
        if (
          totalBytes === null ||
          totalBytes < 1 ||
          totalBytes > SUBMISSION_IMAGE_MAX_BYTES
        ) {
          return false;
        }

        return validateImageMagicBytes(headBytes, expectedMime);
      } catch {
        return false;
      }
    },
  };
}
