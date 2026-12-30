import { describe, expect, it } from 'vitest';
import {
  CatalogSubmissionCreateSchema,
  SUBMISSION_IMAGE_MAX_BYTES,
  UploadPresignRequestSchema,
  buildPendingHouseSlug,
  buildPendingSubmissionSlug,
  isCollectorSubmissionObjectKey,
  isR2StorageStubEnabled,
  isSafeSubmissionObjectKey,
  parseCommaSeparatedList,
  slugifyCatalogLabel,
  validateImageMagicBytes,
} from '@/domain/submissions';
import {
  signR2PresignedPutUrl,
  signStubUploadToken,
  verifyStubUploadToken,
} from '@/lib/storage/r2';

describe('Catalog Submission domain contracts (#23)', () => {
  it('slugifies catalog labels and builds collision-free pending slugs', () => {
    expect(slugifyCatalogLabel("L'Abondance Crème de Coco!")).toBe('l-abondance-creme-de-coco');
    expect(slugifyCatalogLabel('  Symmetry Lab — Ecstatic Rouge  ')).toBe(
      'symmetry-lab-ecstatic-rouge',
    );
    expect(
      buildPendingSubmissionSlug('Scentiments PH', 'Manila Rain', 'a1b2c3d4'),
    ).toBe('scentiments-ph-manila-rain-pending-a1b2c3d4');
    expect(buildPendingHouseSlug('Scentiments PH', 'a1b2c3d4')).toBe(
      'scentiments-ph-pending-a1b2c3d4',
    );
  });

  it('parses and deduplicates comma-separated notes and accords', () => {
    expect(
      parseCommaSeparatedList('  Bergamot, pink pepper, bergamot, , Cedarwood  ', 10),
    ).toEqual(['Bergamot', 'pink pepper', 'Cedarwood']);
    expect(parseCommaSeparatedList('a, b, c, d', 2)).toEqual(['a', 'b']);
  });

  it('validates existing-house vs proposed-new-house submission payloads', () => {
    const validExisting = CatalogSubmissionCreateSchema.safeParse({
      houseMode: 'existing',
      houseId: '11111111-1111-4111-8111-111111111111',
      name: 'Manila Monsoon',
      concentration: 'EDP',
      priceTier: null,
      inspiredByFragranceId: '22222222-2222-4222-8222-222222222222',
      accords: ['Petrichor', 'Woody'],
      notes: { top: ['Rain'], heart: ['Vetiver'], base: ['Cedar'] },
      shelfStatus: 'Owned',
      bottleFormat: 'Full Bottle',
    });
    expect(validExisting.success).toBe(true);

    const validProposed = CatalogSubmissionCreateSchema.safeParse({
      houseMode: 'new',
      proposedHouseName: 'Atelier Intramuros',
      proposedHouseOriginTier: 'Filipino Artisan',
      proposedHouseCountry: 'Philippines',
      name: 'Sampaguita Dusk',
      concentration: 'Extrait',
      priceTier: '₱₱',
      shelfStatus: 'Wishlist',
      bottleFormat: 'Decant',
    });
    expect(validProposed.success).toBe(true);

    const missingHouse = CatalogSubmissionCreateSchema.safeParse({
      houseMode: 'existing',
      name: 'Orphan Scent',
      concentration: 'EDP',
    });
    expect(missingHouse.success).toBe(false);

    const missingProposedName = CatalogSubmissionCreateSchema.safeParse({
      houseMode: 'new',
      proposedHouseName: ' ',
      proposedHouseOriginTier: 'Filipino Artisan',
      name: 'Orphan Scent',
      concentration: 'EDP',
    });
    expect(missingProposedName.success).toBe(false);
  });

  it('strictly validates presign requests and blocks unsafe MIME types or oversized files', () => {
    expect(
      UploadPresignRequestSchema.safeParse({
        contentType: 'image/webp',
        byteSize: 256_000,
        filename: 'bottle.webp',
      }).success,
    ).toBe(true);

    expect(
      UploadPresignRequestSchema.safeParse({
        contentType: 'image/svg+xml',
        byteSize: 1024,
      }).success,
    ).toBe(false);

    expect(
      UploadPresignRequestSchema.safeParse({
        contentType: 'image/png',
        byteSize: SUBMISSION_IMAGE_MAX_BYTES + 1,
      }).success,
    ).toBe(false);

    expect(
      UploadPresignRequestSchema.safeParse({
        contentType: 'image/jpeg',
        byteSize: 0,
      }).success,
    ).toBe(false);
  });

  it('verifies actual JPEG, PNG, and WebP magic bytes', () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const webpBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const svgBytes = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');

    expect(validateImageMagicBytes(pngBytes, 'image/png')).toBe(true);
    expect(validateImageMagicBytes(pngBytes, 'image/jpeg')).toBe(false);
    expect(validateImageMagicBytes(jpegBytes, 'image/jpeg')).toBe(true);
    expect(validateImageMagicBytes(webpBytes, 'image/webp')).toBe(true);
    expect(validateImageMagicBytes(svgBytes, 'image/png')).toBe(false);
  });

  it('enforces safe collector-scoped object keys and prevents external hotlinks or traversal', () => {
    const collectorId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const otherCollectorId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const validKey = `submissions/${collectorId}/11111111-2222-4333-8444-555555555555.png`;

    expect(isSafeSubmissionObjectKey(validKey)).toBe(true);
    expect(isCollectorSubmissionObjectKey(validKey, collectorId)).toBe(true);
    expect(isCollectorSubmissionObjectKey(validKey, otherCollectorId)).toBe(false);

    expect(isSafeSubmissionObjectKey('https://fragrantica.com/perfume/123.jpg')).toBe(false);
    expect(isSafeSubmissionObjectKey(`submissions/${collectorId}/../other/file.png`)).toBe(false);
    expect(isSafeSubmissionObjectKey(`submissions/${collectorId}/evil.svg`)).toBe(false);
  });

  it('fails closed for R2 storage stub in staging/production or when disabled', () => {
    expect(isR2StorageStubEnabled({})).toBe(false);
    expect(isR2StorageStubEnabled({ FRAGADDICT_TEST_STORAGE_STUB: '0' })).toBe(false);
    expect(isR2StorageStubEnabled({ FRAGADDICT_TEST_STORAGE_STUB: '1' })).toBe(true);
    expect(
      isR2StorageStubEnabled({
        FRAGADDICT_TEST_STORAGE_STUB: '1',
        APP_ENV: 'test',
        NODE_ENV: 'production',
      }),
    ).toBe(true);
    expect(
      isR2StorageStubEnabled({
        FRAGADDICT_TEST_STORAGE_STUB: '1',
        VERCEL_ENV: 'production',
      }),
    ).toBe(false);
    expect(
      isR2StorageStubEnabled({
        FRAGADDICT_TEST_STORAGE_STUB: '1',
        VERCEL_ENV: 'preview',
      }),
    ).toBe(false);
    expect(
      isR2StorageStubEnabled({
        FRAGADDICT_TEST_STORAGE_STUB: '1',
        APP_ENV: 'staging',
      }),
    ).toBe(false);
    expect(
      isR2StorageStubEnabled({
        FRAGADDICT_TEST_STORAGE_STUB: '1',
        APP_ENV: 'production',
      }),
    ).toBe(false);
  });

  it('generates deterministic AWS SigV4 presigned PUT URLs for Cloudflare R2', () => {
    const url = signR2PresignedPutUrl({
      accountId: 'acc123',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'SECRETEXAMPLE',
      bucketName: 'fragaddict-media',
      objectKey: 'submissions/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-2222-4333-8444-555555555555.webp',
      contentType: 'image/webp',
      byteSize: 4096,
      expiresSeconds: 300,
      now: new Date('2026-05-01T12:00:00.000Z'),
    });

    const parsed = new URL(url);
    expect(parsed.origin).toBe('https://acc123.r2.cloudflarestorage.com');
    expect(parsed.pathname).toBe(
      '/fragaddict-media/submissions/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-2222-4333-8444-555555555555.webp',
    );
    expect(parsed.searchParams.get('X-Amz-Algorithm')).toBe('AWS4-HMAC-SHA256');
    expect(parsed.searchParams.get('X-Amz-Credential')).toBe(
      'AKIAEXAMPLE/20260501/auto/s3/aws4_request',
    );
    expect(parsed.searchParams.get('X-Amz-Date')).toBe('20260501T120000Z');
    expect(parsed.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(parsed.searchParams.get('X-Amz-SignedHeaders')).toBe(
      'content-length;content-type;host',
    );
    expect(parsed.searchParams.get('X-Amz-Signature')).toMatch(/^[a-f0-9]{64}$/);
  });

  it('signs and verifies R2 stub upload tokens and rejects tampered or expired tokens', () => {
    const secret = 'test-stub-secret';
    const payload = {
      key: 'submissions/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-2222-4333-8444-555555555555.png',
      contentType: 'image/png' as const,
      maxBytes: 1024,
      exp: 2_000_000_000_000,
    };

    const sig = signStubUploadToken(payload, secret);
    expect(verifyStubUploadToken(payload, sig, secret, 1_900_000_000_000)).toBe(true);
    expect(verifyStubUploadToken({ ...payload, maxBytes: 9999 }, sig, secret, 1_900_000_000_000)).toBe(
      false,
    );
    expect(verifyStubUploadToken(payload, sig, secret, 2_000_000_000_001)).toBe(false);
  });
});
