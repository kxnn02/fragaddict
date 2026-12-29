import { z } from 'zod';
import {
  CONCENTRATIONS,
  PRICE_TIERS,
  type CatalogStatus,
  type Concentration,
  type FragranceNotes,
  type HouseOriginTier,
  type ImageFraming,
  type PriceTier,
} from '@/domain/catalog';
import type { BottleFormat, CollectorRole, ShelfStatus } from '@/domain/shelf';
import {
  SUBMISSION_DESCRIPTION_MAX_LENGTH,
  SUBMISSION_FRAGRANCE_NAME_MAX_LENGTH,
  SUBMISSION_MAX_ACCORDS,
  SUBMISSION_MAX_NOTES_PER_TIER,
  slugifyCatalogLabel,
} from '@/domain/submissions';

export const MODERATION_ACTIONS = [
  'approve_submission',
  'edit_approve_submission',
  'reject_submission',
  'merge_submission',
  'hide_review',
  'dismiss_review_report',
  'hide_rec_request',
  'dismiss_rec_request_report',
  'hide_rec_reply',
  'dismiss_rec_reply_report',
] as const;
export type ModerationAction = (typeof MODERATION_ACTIONS)[number];

export const MODERATION_TARGET_TYPES = [
  'fragrance',
  'review',
  'rec_request',
  'rec_reply',
  'review_report',
  'rec_request_report',
  'rec_reply_report',
] as const;
export type ModerationTargetType = (typeof MODERATION_TARGET_TYPES)[number];

export const ADMIN_REPORT_TYPES = ['review', 'rec_request', 'rec_reply'] as const;
export type AdminReportType = (typeof ADMIN_REPORT_TYPES)[number];

export const ADMIN_REPORT_ACTIONS = ['hide', 'dismiss'] as const;
export type AdminReportAction = (typeof ADMIN_REPORT_ACTIONS)[number];

export const MODERATION_NOTE_MAX_LENGTH = 500;
export const ALIAS_MAX_COUNT = 12;
export const ALIAS_MAX_LENGTH = 80;

export function isAdminCollector(
  collector: { role?: CollectorRole | string | null } | null | undefined,
): boolean {
  return collector?.role === 'admin';
}

export function buildCanonicalFragranceSlug(
  houseName: string,
  fragranceName: string,
  collisionSuffix?: string,
): string {
  const houseSlug = slugifyCatalogLabel(houseName) || 'house';
  const nameSlug = slugifyCatalogLabel(fragranceName) || 'fragrance';
  const base = `${houseSlug}-${nameSlug}`.slice(0, 72);
  if (collisionSuffix) {
    const clean = collisionSuffix.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 8);
    return clean ? `${base}-${clean}` : base;
  }
  return base;
}

export function buildCanonicalHouseSlug(
  houseName: string,
  collisionSuffix?: string,
): string {
  const base = (slugifyCatalogLabel(houseName) || 'house').slice(0, 64);
  if (collisionSuffix) {
    const clean = collisionSuffix.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 8);
    return clean ? `${base}-${clean}` : base;
  }
  return base;
}

export function normalizeAccordList(raw: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    const trimmed = item.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!trimmed) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed.slice(0, 40));
    if (result.length >= SUBMISSION_MAX_ACCORDS) break;
  }
  return result;
}

export function normalizeNoteList(raw: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    const trimmed = item.trim().replace(/\s+/g, ' ');
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed.slice(0, 40));
    if (result.length >= SUBMISSION_MAX_NOTES_PER_TIER) break;
  }
  return result;
}

export function normalizeAliasesList(raw: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    const trimmed = item.trim().replace(/\s+/g, ' ');
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed.slice(0, ALIAS_MAX_LENGTH));
    if (result.length >= ALIAS_MAX_COUNT) break;
  }
  return result;
}

export function buildAliasesText(aliases: readonly string[]): string {
  return aliases.join(' | ');
}

const SHELF_STATUS_RANK: Record<ShelfStatus, number> = {
  Owned: 3,
  Tried: 2,
  Wishlist: 1,
};

const BOTTLE_FORMAT_RANK: Record<BottleFormat, number> = {
  'Full Bottle': 3,
  Decant: 2,
  Sample: 1,
};

export type MergeableShelfEntry = {
  status: ShelfStatus;
  bottleFormat: BottleFormat;
  personalRating: number | null;
  privateNote: string | null;
  isSignatureTray: boolean;
};

/**
 * Pure conflict resolution when merging a duplicate submission into a canonical
 * Fragrance that the same Collector ALREADY has on their Shelf.
 * Preserves the stronger ownership status/format, keeps non-null ratings,
 * preserves signature tray placement, and merges distinct private notes without loss.
 */
export function mergeShelfEntryFields(
  source: MergeableShelfEntry,
  target: MergeableShelfEntry,
): MergeableShelfEntry {
  const status =
    SHELF_STATUS_RANK[source.status] > SHELF_STATUS_RANK[target.status]
      ? source.status
      : target.status;

  const bottleFormat =
    BOTTLE_FORMAT_RANK[source.bottleFormat] > BOTTLE_FORMAT_RANK[target.bottleFormat]
      ? source.bottleFormat
      : target.bottleFormat;

  const personalRating = target.personalRating ?? source.personalRating ?? null;
  const isSignatureTray = target.isSignatureTray || source.isSignatureTray;

  const targetNote = target.privateNote?.trim() || null;
  const sourceNote = source.privateNote?.trim() || null;

  let privateNote: string | null = targetNote;
  if (!targetNote && sourceNote) {
    privateNote = sourceNote;
  } else if (targetNote && sourceNote && targetNote !== sourceNote) {
    const combined = `${targetNote}\n\n${sourceNote}`;
    privateNote = combined.slice(0, 500);
  }

  return {
    status,
    bottleFormat,
    personalRating,
    privateNote,
    isSignatureTray,
  };
}

export type ReviewMergeCandidate = {
  id: string;
  collectorId: string;
  rating: number;
};

export type ReviewMergePlan = {
  repointReviewIds: string[];
  dedupeReviewIds: string[];
};

/**
 * Pure conflict resolution when repointing Reviews from a duplicate submission
 * onto a canonical Fragrance without violating `reviews_collector_fragrance_uidx`.
 */
export function resolveReviewMergePlan(
  sourceReviews: readonly ReviewMergeCandidate[],
  existingTargetCollectorIds: ReadonlySet<string>,
): ReviewMergePlan {
  const repointReviewIds: string[] = [];
  const dedupeReviewIds: string[] = [];
  const claimedCollectorIds = new Set(existingTargetCollectorIds);

  for (const review of sourceReviews) {
    if (claimedCollectorIds.has(review.collectorId)) {
      dedupeReviewIds.push(review.id);
    } else {
      claimedCollectorIds.add(review.collectorId);
      repointReviewIds.push(review.id);
    }
  }

  return { repointReviewIds, dedupeReviewIds };
}

const OptionalNoteListSchema = z
  .array(z.string().trim().min(1).max(40))
  .max(SUBMISSION_MAX_NOTES_PER_TIER);

export const AdminSubmissionIdSchema = z
  .string()
  .uuid('Select a valid Catalog Submission.');

export const AdminReportIdSchema = z.string().uuid('Select a valid report ID.');

export const AdminReportTypeSchema = z.enum(ADMIN_REPORT_TYPES);

export const AdminSubmissionApproveSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Fragrance name must be at least 2 characters.')
      .max(SUBMISSION_FRAGRANCE_NAME_MAX_LENGTH)
      .optional(),
    houseId: z.string().uuid('Select a valid published House.').optional(),
    concentration: z.enum(CONCENTRATIONS).optional(),
    priceTier: z.enum(PRICE_TIERS).nullable().optional(),
    launchYear: z.number().int().min(1700).max(2100).nullable().optional(),
    description: z.string().trim().max(SUBMISSION_DESCRIPTION_MAX_LENGTH).optional(),
    whereToSniff: z.string().trim().max(300).nullable().optional(),
    accords: z
      .array(z.string().trim().min(1).max(40))
      .max(SUBMISSION_MAX_ACCORDS)
      .optional(),
    notes: z
      .object({
        top: OptionalNoteListSchema,
        heart: OptionalNoteListSchema,
        base: OptionalNoteListSchema,
      })
      .optional(),
    aliases: z
      .array(z.string().trim().min(1).max(ALIAS_MAX_LENGTH))
      .max(ALIAS_MAX_COUNT)
      .optional(),
    needsSpotCheck: z.boolean().optional(),
    spotCheckNote: z.string().trim().max(300).nullable().optional(),
    note: z.string().trim().max(MODERATION_NOTE_MAX_LENGTH).optional(),
  })
  .strict();

export type AdminSubmissionApproveInput = z.infer<typeof AdminSubmissionApproveSchema>;

export const AdminSubmissionRejectSchema = z
  .object({
    reason: z.string().trim().max(MODERATION_NOTE_MAX_LENGTH).optional(),
  })
  .strict();

export type AdminSubmissionRejectInput = z.infer<typeof AdminSubmissionRejectSchema>;

export const AdminSubmissionMergeSchema = z
  .object({
    targetFragranceId: z.string().uuid('Select a canonical Fragrance to merge into.'),
    note: z.string().trim().max(MODERATION_NOTE_MAX_LENGTH).optional(),
  })
  .strict();

export type AdminSubmissionMergeInput = z.infer<typeof AdminSubmissionMergeSchema>;

export const AdminReportActionSchema = z
  .object({
    action: z.enum(ADMIN_REPORT_ACTIONS),
    note: z.string().trim().max(MODERATION_NOTE_MAX_LENGTH).optional(),
  })
  .strict();

export type AdminReportActionInput = z.infer<typeof AdminReportActionSchema>;

export type AdminPendingSubmissionItem = {
  id: string;
  slug: string;
  name: string;
  aliases: string[];
  concentration: Concentration;
  launchYear: number | null;
  priceTier: PriceTier | null;
  accords: string[];
  notes: FragranceNotes;
  description: string;
  whereToSniff: string | null;
  imageUrl: string | null;
  imageFraming: ImageFraming;
  needsSpotCheck: boolean;
  spotCheckNote: string | null;
  createdAt: string;
  house: {
    id: string;
    slug: string;
    name: string;
    originTier: HouseOriginTier;
    country: string;
    status: CatalogStatus;
  };
  submitter: {
    id: string;
    handle: string;
    displayName: string;
  } | null;
  shelfEntryCount: number;
  reviewCount: number;
  inspiredByTarget: {
    id: string;
    slug: string;
    name: string;
    houseName: string;
  } | null;
};

export type AdminFlaggedReportItem = {
  reportId: string;
  reportType: AdminReportType;
  targetId: string;
  reason: string;
  details: string | null;
  createdAt: string;
  reporter: {
    handle: string;
    displayName: string;
  };
  author: {
    handle: string;
    displayName: string;
  };
  contextTitle: string;
  contextHref: string;
  excerpt: string;
  metaSummary: string;
};

export type AdminAuditLogItem = {
  id: string;
  action: ModerationAction;
  targetType: ModerationTargetType;
  targetId: string;
  actorHandle: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type AdminQueueSnapshot = {
  pendingSubmissions: AdminPendingSubmissionItem[];
  openReports: AdminFlaggedReportItem[];
  recentAuditLogs: AdminAuditLogItem[];
  counts: {
    pendingSubmissions: number;
    openReports: number;
    recentAuditLogs: number;
  };
};

export const MODERATION_ACTION_LABELS: Record<ModerationAction, string> = {
  approve_submission: 'Approved submission',
  edit_approve_submission: 'Edited & approved submission',
  reject_submission: 'Rejected submission',
  merge_submission: 'Merged duplicate submission',
  hide_review: 'Hid flagged review',
  dismiss_review_report: 'Dismissed review report',
  hide_rec_request: 'Hid flagged Rec Request',
  dismiss_rec_request_report: 'Dismissed Rec Request report',
  hide_rec_reply: 'Hid flagged Rec Reply',
  dismiss_rec_reply_report: 'Dismissed Rec Reply report',
};
