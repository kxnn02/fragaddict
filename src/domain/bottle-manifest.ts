import { z } from 'zod';
import type { ImageFraming } from '@/domain/catalog';

/**
 * Pure domain schema, validator, resolver, and DB sync planner for
 * data/bottle-manifest.json (Spec #76 / Issue #77).
 */

export const BOTTLE_MANIFEST_VERSION = 1 as const;

export const BOTTLE_OBJECT_KEY_PATTERN =
  /^catalog\/bottles\/[a-z0-9-]+\.(webp|png|jpg)$/;

export const BOTTLE_SHA256_PATTERN = /^[a-f0-9]{64}$/i;

export const BOTTLE_MANIFEST_FRAMINGS = ['png', 'cutout', 'cover'] as const;
export type BottleManifestFraming = (typeof BOTTLE_MANIFEST_FRAMINGS)[number];

export const BOTTLE_MANIFEST_LICENSES = [
  'brand-press-kit',
  'official-storefront',
  'open-beauty-facts',
  'wikimedia-cc',
  'collector-contributed',
] as const;
export type BottleManifestLicense = (typeof BOTTLE_MANIFEST_LICENSES)[number];

export const BottleManifestEntrySchema = z.object({
  objectKey: z
    .string()
    .regex(
      BOTTLE_OBJECT_KEY_PATTERN,
      'objectKey must be a relative R2 key matching catalog/bottles/<slug>.(webp|png|jpg)',
    ),
  imageFraming: z.enum(BOTTLE_MANIFEST_FRAMINGS),
  imageWidePad: z.boolean().optional().default(false),
  imageSoftBg: z.boolean().optional().default(false),
  sourceUrl: z.string().nullable(),
  license: z.enum(BOTTLE_MANIFEST_LICENSES),
  sha256: z
    .string()
    .regex(BOTTLE_SHA256_PATTERN, 'sha256 must be a 64-character hex digest')
    .optional(),
  verifiedAt: z.iso.datetime({ offset: true }),
});

export type BottleManifestEntry = z.infer<typeof BottleManifestEntrySchema>;

export const BottleManifestSchema = z.object({
  version: z.literal(BOTTLE_MANIFEST_VERSION),
  excludedSlugs: z.array(z.string().min(1)),
  bottles: z.record(z.string().min(1), BottleManifestEntrySchema),
});

export type BottleManifest = z.infer<typeof BottleManifestSchema>;

export type ResolvedBottleAsset = {
  imageUrl: string | null;
  imageFraming: ImageFraming;
  imageWidePad: boolean;
  imageSoftBg: boolean;
};

export const TYPOGRAPHIC_BOTTLE_ASSET: Readonly<ResolvedBottleAsset> = {
  imageUrl: null,
  imageFraming: 'typographic',
  imageWidePad: false,
  imageSoftBg: false,
};

export function normalizeR2PublicBaseUrl(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  return trimmed.length > 0 ? trimmed : null;
}

export function parseBottleManifest(input: unknown): BottleManifest {
  return BottleManifestSchema.parse(input);
}

export function parseBottleManifestJson(rawJson: string): BottleManifest {
  const parsed: unknown = JSON.parse(rawJson);
  return parseBottleManifest(parsed);
}

/**
 * Resolves a fragrance slug against data/bottle-manifest.json.
 *
 * Returns:
 * - TYPOGRAPHIC_BOTTLE_ASSET if slug is in manifest.excludedSlugs (instant takedown).
 * - R2-hosted bottle asset if slug is in manifest.bottles AND r2PublicBaseUrl is non-empty.
 * - null if neither applies (caller may fall back to local public/bottles/ or typographic).
 */
export function resolveBottleFromManifest(
  slug: string,
  manifest: BottleManifest,
  r2PublicBaseUrl?: string | null,
): ResolvedBottleAsset | null {
  if (manifest.excludedSlugs.includes(slug)) {
    return { ...TYPOGRAPHIC_BOTTLE_ASSET };
  }

  const baseUrl = normalizeR2PublicBaseUrl(r2PublicBaseUrl);
  if (!baseUrl) {
    return null;
  }

  if (!Object.prototype.hasOwnProperty.call(manifest.bottles, slug)) {
    return null;
  }

  const entry = manifest.bottles[slug];
  return {
    imageUrl: `${baseUrl}/${entry.objectKey}`,
    imageFraming: entry.imageFraming,
    imageWidePad: entry.imageWidePad,
    imageSoftBg: entry.imageSoftBg,
  };
}

export type SyncBottleDbRow = {
  id: string;
  slug: string;
  imageUrl: string | null;
  imageFraming: ImageFraming;
  imageWidePad: boolean;
  imageSoftBg: boolean;
};

export type BottleImageSyncOperation = {
  action: 'update' | 'revert';
  id: string;
  slug: string;
  next: ResolvedBottleAsset;
};

export type BottleImageSyncSummary = {
  updated: number;
  reverted: number;
  unchanged: number;
  skippedMissingSlug: number;
};

export type BottleImageSyncPlan = {
  operations: BottleImageSyncOperation[];
  skippedMissingSlugs: string[];
  summary: BottleImageSyncSummary;
};

function isSameBottleAsset(
  row: SyncBottleDbRow,
  target: ResolvedBottleAsset,
): boolean {
  return (
    row.imageUrl === target.imageUrl &&
    row.imageFraming === target.imageFraming &&
    row.imageWidePad === target.imageWidePad &&
    row.imageSoftBg === target.imageSoftBg
  );
}

/**
 * Pure planner for scripts/catalog/sync-bottles.ts.
 * Computes the minimal set of image column updates and excluded-slug reverts
 * without mutating any non-image fragrance columns, user records, or embeddings.
 */
export function planBottleImageSync(
  manifest: BottleManifest,
  r2PublicBaseUrl: string | null | undefined,
  existingRows: readonly SyncBottleDbRow[],
): BottleImageSyncPlan {
  const excludedSet = new Set(manifest.excludedSlugs);
  const bottleSlugs = Object.keys(manifest.bottles).filter(
    (slug) => !excludedSet.has(slug),
  );
  const baseUrl = normalizeR2PublicBaseUrl(r2PublicBaseUrl);

  if (bottleSlugs.length > 0 && !baseUrl) {
    throw new Error(
      'R2_PUBLIC_BASE_URL must be configured when data/bottle-manifest.json contains bottle entries.',
    );
  }

  const rowBySlug = new Map<string, SyncBottleDbRow>();
  for (const row of existingRows) {
    rowBySlug.set(row.slug, row);
  }

  const operations: BottleImageSyncOperation[] = [];
  const skippedMissingSlugs: string[] = [];
  let updated = 0;
  let reverted = 0;
  let unchanged = 0;

  // Process excludedSlugs first so takedowns always take precedence.
  for (const slug of excludedSet) {
    const existing = rowBySlug.get(slug);
    if (!existing) {
      skippedMissingSlugs.push(slug);
      continue;
    }

    const desired: ResolvedBottleAsset = { ...TYPOGRAPHIC_BOTTLE_ASSET };
    if (isSameBottleAsset(existing, desired)) {
      unchanged += 1;
    } else {
      operations.push({
        action: 'revert',
        id: existing.id,
        slug,
        next: desired,
      });
      reverted += 1;
    }
  }

  for (const slug of bottleSlugs) {
    const existing = rowBySlug.get(slug);
    if (!existing) {
      skippedMissingSlugs.push(slug);
      continue;
    }

    const entry = manifest.bottles[slug];
    const desired: ResolvedBottleAsset = {
      imageUrl: `${baseUrl}/${entry.objectKey}`,
      imageFraming: entry.imageFraming,
      imageWidePad: entry.imageWidePad,
      imageSoftBg: entry.imageSoftBg,
    };

    if (isSameBottleAsset(existing, desired)) {
      unchanged += 1;
    } else {
      operations.push({
        action: 'update',
        id: existing.id,
        slug,
        next: desired,
      });
      updated += 1;
    }
  }

  return {
    operations,
    skippedMissingSlugs,
    summary: {
      updated,
      reverted,
      unchanged,
      skippedMissingSlug: skippedMissingSlugs.length,
    },
  };
}
