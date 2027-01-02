import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BOTTLE_MANIFEST_FRAMINGS,
  BOTTLE_MANIFEST_LICENSES,
  BOTTLE_OBJECT_KEY_PATTERN,
  BottleManifestSchema,
  normalizeR2PublicBaseUrl,
  parseBottleManifest,
  parseBottleManifestJson,
  planBottleImageSync,
  resolveBottleFromManifest,
  type BottleManifest,
  type SyncBottleDbRow,
} from '@/domain/bottle-manifest';
import { loadBottleManifest, resolveBottleAsset } from '@/db/seed';
import { parseSyncBottlesArgs } from '../../scripts/catalog/sync-bottles';

const REPO_ROOT = path.resolve(__dirname, '..', '..');

const VALID_ENTRY = {
  objectKey: 'catalog/bottles/lattafa-khamrah.webp',
  imageFraming: 'png' as const,
  sourceUrl: 'https://lattafa.com/products/khamrah',
  license: 'official-storefront' as const,
  sha256: 'a'.repeat(64),
  verifiedAt: '2027-01-02T12:00:00.000Z',
};

describe('BottleManifestSchema & validation', () => {
  it('accepts a valid manifest and applies default values for optional flags', () => {
    const parsed = parseBottleManifest({
      version: 1,
      excludedSlugs: ['rasasi-hawas-for-him'],
      bottles: {
        'lattafa-khamrah': VALID_ENTRY,
      },
    });

    expect(parsed.version).toBe(1);
    expect(parsed.excludedSlugs).toEqual(['rasasi-hawas-for-him']);
    expect(parsed.bottles['lattafa-khamrah']).toEqual({
      ...VALID_ENTRY,
      imageWidePad: false,
      imageSoftBg: false,
    });
  });

  it('supports all allowed framings, licenses, nullable sourceUrl, and omitted sha256', () => {
    for (const framing of BOTTLE_MANIFEST_FRAMINGS) {
      for (const license of BOTTLE_MANIFEST_LICENSES) {
        const result = BottleManifestSchema.safeParse({
          version: 1,
          excludedSlugs: [],
          bottles: {
            'wren-atelier-smoky-gourmand': {
              objectKey: 'catalog/bottles/wren-atelier-smoky-gourmand.png',
              imageFraming: framing,
              imageWidePad: true,
              imageSoftBg: true,
              sourceUrl: null,
              license,
              verifiedAt: '2027-01-02T12:00:00+08:00',
            },
          },
        });
        expect(result.success).toBe(true);
      }
    }
  });

  it('rejects external URLs, path traversal, and arbitrary paths in objectKey', () => {
    const invalidObjectKeys = [
      'https://cdn.example.com/catalog/bottles/khamrah.webp',
      'http://cdn.example.com/catalog/bottles/khamrah.webp',
      '//cdn.example.com/catalog/bottles/khamrah.webp',
      '/catalog/bottles/khamrah.webp',
      'catalog/bottles/../secrets.webp',
      '../catalog/bottles/khamrah.webp',
      'submissions/khamrah.webp',
      'catalog/bottles/nested/khamrah.webp',
      'catalog/bottles/Khamrah.webp',
      'catalog/bottles/khamrah.gif',
      'catalog/bottles/khamrah.svg',
      'catalog/bottles/khamrah.webp?v=1',
      '',
    ];

    for (const objectKey of invalidObjectKeys) {
      expect(BOTTLE_OBJECT_KEY_PATTERN.test(objectKey)).toBe(false);
      const parsed = BottleManifestSchema.safeParse({
        version: 1,
        excludedSlugs: [],
        bottles: {
          'lattafa-khamrah': {
            ...VALID_ENTRY,
            objectKey,
          },
        },
      });
      expect(parsed.success, `Expected objectKey "${objectKey}" to be rejected`).toBe(false);
    }
  });

  it('rejects unsupported version, framing, license, sha256, or verifiedAt', () => {
    expect(
      BottleManifestSchema.safeParse({
        version: 2,
        excludedSlugs: [],
        bottles: {},
      }).success,
    ).toBe(false);

    expect(
      BottleManifestSchema.safeParse({
        version: 1,
        excludedSlugs: [],
        bottles: {
          'lattafa-khamrah': {
            ...VALID_ENTRY,
            imageFraming: 'typographic',
          },
        },
      }).success,
    ).toBe(false);

    expect(
      BottleManifestSchema.safeParse({
        version: 1,
        excludedSlugs: [],
        bottles: {
          'lattafa-khamrah': {
            ...VALID_ENTRY,
            license: 'scraped-competitor',
          },
        },
      }).success,
    ).toBe(false);

    expect(
      BottleManifestSchema.safeParse({
        version: 1,
        excludedSlugs: [],
        bottles: {
          'lattafa-khamrah': {
            ...VALID_ENTRY,
            sha256: 'not-a-hex-digest',
          },
        },
      }).success,
    ).toBe(false);

    expect(
      BottleManifestSchema.safeParse({
        version: 1,
        excludedSlugs: [],
        bottles: {
          'lattafa-khamrah': {
            ...VALID_ENTRY,
            verifiedAt: '2027-01-02',
          },
        },
      }).success,
    ).toBe(false);
  });

  it('validates the committed data/bottle-manifest.json cleanly with zero hotlinks', () => {
    const manifestPath = path.join(REPO_ROOT, 'data', 'bottle-manifest.json');
    expect(fs.existsSync(manifestPath)).toBe(true);

    const raw = fs.readFileSync(manifestPath, 'utf8');
    const parsed = parseBottleManifestJson(raw);
    expect(parsed.version).toBe(1);
    expect(parsed.excludedSlugs).toContain('rasasi-hawas-for-him');

    for (const entry of Object.values(parsed.bottles)) {
      expect(entry.objectKey).toMatch(BOTTLE_OBJECT_KEY_PATTERN);
      expect(entry.objectKey).not.toMatch(/^https?:\/\//i);
    }

    const loaded = loadBottleManifest(REPO_ROOT);
    expect(loaded).toEqual(parsed);
  });
});

describe('resolveBottleFromManifest', () => {
  const manifest: BottleManifest = parseBottleManifest({
    version: 1,
    excludedSlugs: ['rasasi-hawas-for-him', 'blocked-even-if-listed'],
    bottles: {
      'lattafa-khamrah': {
        ...VALID_ENTRY,
        imageWidePad: true,
        imageSoftBg: false,
      },
      'blocked-even-if-listed': {
        ...VALID_ENTRY,
        objectKey: 'catalog/bottles/blocked-even-if-listed.webp',
      },
    },
  });

  it('normalizes R2_PUBLIC_BASE_URL by trimming whitespace and trailing slashes', () => {
    expect(normalizeR2PublicBaseUrl('  https://assets.example.com///  ')).toBe(
      'https://assets.example.com',
    );
    expect(normalizeR2PublicBaseUrl('   ')).toBeNull();
    expect(normalizeR2PublicBaseUrl(undefined)).toBeNull();
  });

  it('gives excludedSlugs precedence over manifest entries regardless of R2_PUBLIC_BASE_URL', () => {
    const withR2 = resolveBottleFromManifest(
      'blocked-even-if-listed',
      manifest,
      'https://assets.example.com',
    );
    expect(withR2).toEqual({
      imageUrl: null,
      imageFraming: 'typographic',
      imageWidePad: false,
      imageSoftBg: false,
    });

    const withoutR2 = resolveBottleFromManifest('rasasi-hawas-for-him', manifest, '');
    expect(withoutR2).toEqual({
      imageUrl: null,
      imageFraming: 'typographic',
      imageWidePad: false,
      imageSoftBg: false,
    });
  });

  it('resolves manifest bottle URL when R2_PUBLIC_BASE_URL is configured', () => {
    const resolved = resolveBottleFromManifest(
      'lattafa-khamrah',
      manifest,
      'https://pub-r2.example.com/',
    );

    expect(resolved).toEqual({
      imageUrl: 'https://pub-r2.example.com/catalog/bottles/lattafa-khamrah.webp',
      imageFraming: 'png',
      imageWidePad: true,
      imageSoftBg: false,
    });
  });

  it('returns null when R2_PUBLIC_BASE_URL is unset so callers fall back locally', () => {
    expect(resolveBottleFromManifest('lattafa-khamrah', manifest, undefined)).toBeNull();
    expect(resolveBottleFromManifest('lattafa-khamrah', manifest, '')).toBeNull();
    expect(resolveBottleFromManifest('unknown-slug', manifest, 'https://pub-r2.example.com')).toBeNull();
    expect(resolveBottleFromManifest('toString', manifest, 'https://pub-r2.example.com')).toBeNull();
  });
});

describe('resolveBottleAsset priority in src/db/seed.ts', () => {
  it('follows excludedSlugs -> manifest + R2 -> local public/bottles -> typographic', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fragaddict-bottle-seed-'));
    try {
      const bottlesDir = path.join(tmpRoot, 'public', 'bottles');
      fs.mkdirSync(bottlesDir, { recursive: true });
      fs.writeFileSync(path.join(bottlesDir, 'rasasi-hawas-for-him.png'), Buffer.from('fake-png'));
      fs.writeFileSync(path.join(bottlesDir, 'lattafa-khamrah.png'), Buffer.from('fake-png'));
      fs.writeFileSync(path.join(bottlesDir, 'scent-therapy-woody-sage.jpg'), Buffer.from('fake-jpg'));
      fs.writeFileSync(path.join(bottlesDir, 'zero-byte-bottle.png'), Buffer.alloc(0));

      const manifest = parseBottleManifest({
        version: 1,
        excludedSlugs: ['rasasi-hawas-for-him'],
        bottles: {
          'rasasi-hawas-for-him': {
            ...VALID_ENTRY,
            objectKey: 'catalog/bottles/rasasi-hawas-for-him.webp',
          },
          'lattafa-khamrah': {
            ...VALID_ENTRY,
            objectKey: 'catalog/bottles/lattafa-khamrah.webp',
            imageFraming: 'png',
            imageWidePad: false,
            imageSoftBg: true,
          },
        },
      });

      // 1. excludedSlugs overrides both manifest and local public/bottles/
      expect(
        resolveBottleAsset('rasasi-hawas-for-him', tmpRoot, {
          manifest,
          r2PublicBaseUrl: 'https://assets.example.com',
        }),
      ).toEqual({
        imageUrl: null,
        imageFraming: 'typographic',
        imageWidePad: false,
        imageSoftBg: false,
      });

      // 2. manifest + R2_PUBLIC_BASE_URL overrides local public/bottles/
      expect(
        resolveBottleAsset('lattafa-khamrah', tmpRoot, {
          manifest,
          r2PublicBaseUrl: 'https://assets.example.com/',
        }),
      ).toEqual({
        imageUrl: 'https://assets.example.com/catalog/bottles/lattafa-khamrah.webp',
        imageFraming: 'png',
        imageWidePad: false,
        imageSoftBg: true,
      });

      // 3. Without R2_PUBLIC_BASE_URL, falls back cleanly to local public/bottles/
      expect(
        resolveBottleAsset('lattafa-khamrah', tmpRoot, {
          manifest,
          r2PublicBaseUrl: '',
        }),
      ).toEqual({
        imageUrl: '/bottles/lattafa-khamrah.png',
        imageFraming: 'png',
        imageWidePad: true,
        imageSoftBg: false,
      });

      // Preserves cover framing for local scent-therapy-woody-sage.jpg
      expect(
        resolveBottleAsset('scent-therapy-woody-sage', tmpRoot, {
          manifest,
          r2PublicBaseUrl: 'https://assets.example.com',
        }),
      ).toEqual({
        imageUrl: '/bottles/scent-therapy-woody-sage.jpg',
        imageFraming: 'cover',
        imageWidePad: false,
        imageSoftBg: false,
      });

      // 4. Missing or 0-byte local files fall back to typographic
      expect(
        resolveBottleAsset('zero-byte-bottle', tmpRoot, {
          manifest,
          r2PublicBaseUrl: 'https://assets.example.com',
        }),
      ).toEqual({
        imageUrl: null,
        imageFraming: 'typographic',
        imageWidePad: false,
        imageSoftBg: false,
      });
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

describe('planBottleImageSync & CLI args', () => {
  const manifest = parseBottleManifest({
    version: 1,
    excludedSlugs: ['rasasi-hawas-for-him', 'missing-excluded-slug'],
    bottles: {
      'lattafa-khamrah': {
        ...VALID_ENTRY,
        objectKey: 'catalog/bottles/lattafa-khamrah.webp',
        imageFraming: 'png',
        imageWidePad: false,
        imageSoftBg: false,
      },
      'wren-atelier-smoky-gourmand': {
        ...VALID_ENTRY,
        objectKey: 'catalog/bottles/wren-atelier-smoky-gourmand.webp',
        imageFraming: 'png',
        imageWidePad: true,
        imageSoftBg: false,
      },
      'rasasi-hawas-for-him': {
        ...VALID_ENTRY,
        objectKey: 'catalog/bottles/rasasi-hawas-for-him.webp',
      },
      'missing-bottle-slug': {
        ...VALID_ENTRY,
        objectKey: 'catalog/bottles/missing-bottle-slug.webp',
      },
    },
  });

  const existingRows: SyncBottleDbRow[] = [
    {
      id: 'id-khamrah',
      slug: 'lattafa-khamrah',
      imageUrl: '/bottles/lattafa-khamrah.png',
      imageFraming: 'png',
      imageWidePad: true,
      imageSoftBg: false,
    },
    {
      id: 'id-wren',
      slug: 'wren-atelier-smoky-gourmand',
      imageUrl: 'https://assets.example.com/catalog/bottles/wren-atelier-smoky-gourmand.webp',
      imageFraming: 'png',
      imageWidePad: true,
      imageSoftBg: false,
    },
    {
      id: 'id-hawas',
      slug: 'rasasi-hawas-for-him',
      imageUrl: 'https://assets.example.com/catalog/bottles/rasasi-hawas-for-him.webp',
      imageFraming: 'png',
      imageWidePad: false,
      imageSoftBg: false,
    },
  ];

  it('plans updates, reverts, unchanged, and skipped-missing-slug idempotently', () => {
    const plan = planBottleImageSync(manifest, 'https://assets.example.com/', existingRows);

    expect(plan.summary).toEqual({
      updated: 1,
      reverted: 1,
      unchanged: 1,
      skippedMissingSlug: 2,
    });

    expect(plan.operations).toEqual([
      {
        action: 'revert',
        id: 'id-hawas',
        slug: 'rasasi-hawas-for-him',
        next: {
          imageUrl: null,
          imageFraming: 'typographic',
          imageWidePad: false,
          imageSoftBg: false,
        },
      },
      {
        action: 'update',
        id: 'id-khamrah',
        slug: 'lattafa-khamrah',
        next: {
          imageUrl: 'https://assets.example.com/catalog/bottles/lattafa-khamrah.webp',
          imageFraming: 'png',
          imageWidePad: false,
          imageSoftBg: false,
        },
      },
    ]);
    expect(plan.skippedMissingSlugs).toEqual(['missing-excluded-slug', 'missing-bottle-slug']);
  });

  it('allows empty manifest.bottles sync without R2_PUBLIC_BASE_URL, and rejects non-empty bottles without it', () => {
    const emptyBottlesManifest = parseBottleManifest({
      version: 1,
      excludedSlugs: ['rasasi-hawas-for-him'],
      bottles: {},
    });

    const revertOnlyPlan = planBottleImageSync(emptyBottlesManifest, undefined, [
      {
        id: 'id-hawas',
        slug: 'rasasi-hawas-for-him',
        imageUrl: null,
        imageFraming: 'typographic',
        imageWidePad: false,
        imageSoftBg: false,
      },
    ]);
    expect(revertOnlyPlan.summary).toEqual({
      updated: 0,
      reverted: 0,
      unchanged: 1,
      skippedMissingSlug: 0,
    });

    expect(() => planBottleImageSync(manifest, '', existingRows)).toThrow(
      /R2_PUBLIC_BASE_URL/i,
    );
  });

  it('parses CLI flags cleanly', () => {
    expect(parseSyncBottlesArgs([])).toEqual({
      ok: true,
      dryRun: false,
      manifestPath: undefined,
    });
    expect(parseSyncBottlesArgs(['--dry-run', '--manifest', 'data/custom.json'])).toEqual({
      ok: true,
      dryRun: true,
      manifestPath: 'data/custom.json',
    });
    expect(parseSyncBottlesArgs(['--unknown-flag']).ok).toBe(false);
  });
});
