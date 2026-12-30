import { z } from 'zod';
import {
  ACCORD_COLORS,
  CONCENTRATIONS,
  HOUSE_ORIGIN_TIERS,
  PRICE_TIERS,
  type HouseOriginTier,
} from '@/domain/catalog';
import { isDeployedAppEnv } from '@/domain/env';
import { BOTTLE_FORMATS, SHELF_STATUSES } from '@/domain/shelf';

/**
 * Pure domain rules & validation schemas for Catalog Submissions (#23)
 * and Cloudflare R2 presigned bottle uploads.
 */

export const SUBMISSION_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
export type SubmissionImageMimeType = (typeof SUBMISSION_IMAGE_MIME_TYPES)[number];

export const SUBMISSION_IMAGE_EXT_BY_MIME: Record<SubmissionImageMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const SUBMISSION_IMAGE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const SUBMISSION_HOUSE_NAME_MAX_LENGTH = 80;
export const SUBMISSION_FRAGRANCE_NAME_MAX_LENGTH = 100;
export const SUBMISSION_DESCRIPTION_MAX_LENGTH = 500;
export const SUBMISSION_MAX_ACCORDS = 6;
export const SUBMISSION_MAX_NOTES_PER_TIER = 12;

export const CURATED_SUBMISSION_ACCORDS: readonly string[] = Object.keys(ACCORD_COLORS);

export function slugifyCatalogLabel(raw: string): string {
  const normalized = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  return normalized || 'entry';
}

export function buildPendingSubmissionSlug(
  houseName: string,
  fragranceName: string,
  suffix: string,
): string {
  const houseSlug = slugifyCatalogLabel(houseName).slice(0, 28);
  const fragSlug = slugifyCatalogLabel(fragranceName).slice(0, 36);
  const cleanSuffix = slugifyCatalogLabel(suffix).slice(0, 12) || 'sub';
  return `${houseSlug}-${fragSlug}-pending-${cleanSuffix}`;
}

export function buildPendingHouseSlug(houseName: string, suffix: string): string {
  const houseSlug = slugifyCatalogLabel(houseName).slice(0, 44);
  const cleanSuffix = slugifyCatalogLabel(suffix).slice(0, 12) || 'house';
  return `${houseSlug}-pending-${cleanSuffix}`;
}

export function parseCommaSeparatedList(
  raw: string,
  maxItems: number,
  maxItemLength = 40,
): string[] {
  if (!raw.trim() || maxItems <= 0) return [];
  const seen = new Set<string>();
  const items: string[] = [];

  for (const part of raw.split(',')) {
    const trimmed = part.trim().replace(/\s+/g, ' ');
    if (!trimmed) continue;
    const clipped = trimmed.slice(0, maxItemLength);
    const key = clipped.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(clipped);
    if (items.length >= maxItems) break;
  }

  return items;
}

export function defaultCountryForOriginTier(tier: HouseOriginTier): string {
  if (tier === 'Filipino Artisan' || tier === 'Filipino Inspired-By') {
    return 'Philippines';
  }
  if (tier === 'Middle Eastern') {
    return 'United Arab Emirates';
  }
  return 'International';
}

const SUBMISSION_OBJECT_KEY_PATTERN =
  /^submissions\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp)$/i;

export function isSafeSubmissionObjectKey(key: string): boolean {
  if (!key || key.includes('..') || key.includes('\\') || key.includes('://')) {
    return false;
  }
  return SUBMISSION_OBJECT_KEY_PATTERN.test(key);
}

export function isCollectorSubmissionObjectKey(
  key: string,
  collectorId: string,
): boolean {
  if (!isSafeSubmissionObjectKey(key)) return false;
  return key.toLowerCase().startsWith(`submissions/${collectorId.toLowerCase()}/`);
}

export function isSubmissionImageMimeType(
  raw: string,
): raw is SubmissionImageMimeType {
  return (SUBMISSION_IMAGE_MIME_TYPES as readonly string[]).includes(raw);
}

export function validateImageMagicBytes(
  bytes: Uint8Array,
  declaredMime: SubmissionImageMimeType,
): boolean {
  if (bytes.length < 4) return false;

  if (declaredMime === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  if (declaredMime === 'image/png') {
    if (bytes.length < 8) return false;
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }

  if (declaredMime === 'image/webp') {
    if (bytes.length < 12) return false;
    return (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }

  return false;
}

/**
 * Cross-ticket contract #5:
 * Strictly test-only R2 storage stub guard. Fails closed in staging and production
 * (`isDeployedAppEnv`) regardless of test flags.
 */
export function isR2StorageStubEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return (
    env.FRAGADDICT_TEST_STORAGE_STUB === '1' &&
    !isDeployedAppEnv(env)
  );
}

export const UploadPresignRequestSchema = z.object({
  contentType: z.enum(SUBMISSION_IMAGE_MIME_TYPES, {
    error: 'Upload a JPG, PNG, or WebP bottle photo.',
  }),
  byteSize: z
    .number()
    .int('Invalid image file size.')
    .min(1, 'Image file is empty.')
    .max(
      SUBMISSION_IMAGE_MAX_BYTES,
      'Bottle photo must be 5 MB or smaller.',
    ),
  filename: z.string().trim().max(180).optional(),
});

export type UploadPresignRequest = z.infer<typeof UploadPresignRequestSchema>;

const NoteArraySchema = z
  .array(z.string().trim().min(1).max(40))
  .max(SUBMISSION_MAX_NOTES_PER_TIER)
  .default([]);

export const CatalogSubmissionCreateSchema = z
  .object({
    houseMode: z.enum(['existing', 'new']),
    houseId: z.string().uuid('Select a valid House.').optional().nullable(),
    proposedHouseName: z
      .string()
      .trim()
      .max(
        SUBMISSION_HOUSE_NAME_MAX_LENGTH,
        `House name must be ${SUBMISSION_HOUSE_NAME_MAX_LENGTH} characters or fewer.`,
      )
      .optional()
      .nullable(),
    proposedHouseOriginTier: z.enum(HOUSE_ORIGIN_TIERS).optional().nullable(),
    proposedHouseCountry: z.string().trim().max(60).optional().nullable(),
    name: z
      .string()
      .trim()
      .min(2, 'Enter a Fragrance name (at least 2 characters).')
      .max(
        SUBMISSION_FRAGRANCE_NAME_MAX_LENGTH,
        `Fragrance name must be ${SUBMISSION_FRAGRANCE_NAME_MAX_LENGTH} characters or fewer.`,
      ),
    concentration: z.enum(CONCENTRATIONS),
    priceTier: z.enum(PRICE_TIERS).nullable().optional(),
    inspiredByFragranceId: z
      .string()
      .uuid('Select a valid Inspired-By target Fragrance.')
      .nullable()
      .optional(),
    accords: z
      .array(z.string().trim().min(1).max(32))
      .max(SUBMISSION_MAX_ACCORDS, `Select up to ${SUBMISSION_MAX_ACCORDS} accords.`)
      .default([]),
    notes: z
      .object({
        top: NoteArraySchema,
        heart: NoteArraySchema,
        base: NoteArraySchema,
      })
      .default({ top: [], heart: [], base: [] }),
    description: z
      .string()
      .trim()
      .max(
        SUBMISSION_DESCRIPTION_MAX_LENGTH,
        `Description must be ${SUBMISSION_DESCRIPTION_MAX_LENGTH} characters or fewer.`,
      )
      .optional()
      .nullable(),
    imageKey: z
      .string()
      .trim()
      .refine((val) => isSafeSubmissionObjectKey(val), {
        message: 'Invalid uploaded bottle photo reference. Please re-upload the image.',
      })
      .nullable()
      .optional(),
    shelfStatus: z.enum(SHELF_STATUSES).default('Owned'),
    bottleFormat: z.enum(BOTTLE_FORMATS).default('Full Bottle'),
  })
  .superRefine((data, ctx) => {
    if (data.houseMode === 'existing') {
      if (!data.houseId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['houseId'],
          message: 'Select an existing House or switch to Propose New House.',
        });
      }
    } else {
      const name = data.proposedHouseName?.trim() ?? '';
      if (name.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['proposedHouseName'],
          message: 'Enter a proposed House name (at least 2 characters).',
        });
      }
      if (!data.proposedHouseOriginTier) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['proposedHouseOriginTier'],
          message: 'Choose an origin tier for the proposed House.',
        });
      }
    }
  });

export type CatalogSubmissionCreateInput = z.infer<typeof CatalogSubmissionCreateSchema>;

export type PublishedHouseOption = {
  id: string;
  slug: string;
  name: string;
  originTier: HouseOriginTier;
  country: string;
};
