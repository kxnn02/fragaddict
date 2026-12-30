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
import {
  COLLECTOR_ROLES,
  isValidCollectorHandle,
  normalizeCollectorHandle,
  type BottleFormat,
  type CollectorRole,
  type ShelfStatus,
} from '@/domain/shelf';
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
  'grant_admin_role',
  'revoke_admin_role',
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
  'collector',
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
  grant_admin_role: 'Granted admin role',
  revoke_admin_role: 'Revoked admin role',
};

export const ADMIN_ROLE_SOURCES = ['cli', 'admin_ui'] as const;
export type AdminRoleSource = (typeof ADMIN_ROLE_SOURCES)[number];

export const ADMIN_ROLE_REASON_MAX_LENGTH = 500;
export const ADMIN_COLLECTOR_SEARCH_MAX_RESULTS = 20;

export type AdminCollectorSummary = {
  id: string;
  handle: string;
  displayName: string;
  role: CollectorRole;
  hasAuthAccount: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AdminRoleAuditMetadata = {
  source: AdminRoleSource;
  targetHandle: string;
  previousRole: CollectorRole;
  nextRole: CollectorRole;
  reason: string | null;
};

export const AdminRoleUpdateSchema = z
  .object({
    role: z.enum(COLLECTOR_ROLES),
    reason: z.string().trim().max(ADMIN_ROLE_REASON_MAX_LENGTH).optional(),
  })
  .strict();

export type AdminRoleUpdateInput = z.infer<typeof AdminRoleUpdateSchema>;

export const AdminRoleMutationSchema = z
  .object({
    collectorId: z.string().uuid('Select a valid Collector.').optional(),
    handle: z
      .string()
      .trim()
      .min(1, 'Enter a Collector handle.')
      .max(64)
      .transform((value) => normalizeCollectorHandle(value))
      .refine((value) => isValidCollectorHandle(value), {
        message: 'Provide a valid Collector handle.',
      })
      .optional(),
    role: z.enum(COLLECTOR_ROLES),
    reason: z.string().trim().max(ADMIN_ROLE_REASON_MAX_LENGTH).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasCollectorId = data.collectorId !== undefined;
    const hasHandle = data.handle !== undefined;
    if (hasCollectorId === hasHandle) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide either collectorId or handle (not both).',
      });
    }
  });

export type AdminRoleMutationInput = z.infer<typeof AdminRoleMutationSchema>;

export type AdminRoleErrorCode =
  | 'collector_not_found'
  | 'collector_unlinked'
  | 'self_demotion_forbidden'
  | 'last_admin_forbidden';

export function getAdminRoleErrorHttpStatus(code: AdminRoleErrorCode): 404 | 409 {
  return code === 'collector_not_found' ? 404 : 409;
}

export const AdminCollectorSearchQuerySchema = z
  .string()
  .trim()
  .max(80, 'Search query must be 80 characters or fewer.');

export type AdminRoleCliAction = 'grant' | 'revoke';

export type ParseAdminRoleCliArgsResult =
  | {
      ok: true;
      handle: string;
      reason: string | null;
      yes: boolean;
      nextRole: CollectorRole;
    }
  | {
      ok: false;
      error: string;
    };

export function parseAdminRoleCliArgs(
  argv: readonly string[],
  action: AdminRoleCliAction,
): ParseAdminRoleCliArgsResult {
  let rawHandle: string | null = null;
  let rawReason: string | null = null;
  let yes = false;

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--') continue;

    if (token === '--yes') {
      yes = true;
      continue;
    }

    if (token === '--handle') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        return { ok: false, error: 'Missing value for --handle.' };
      }
      rawHandle = next;
      i += 1;
      continue;
    }

    if (token.startsWith('--handle=')) {
      rawHandle = token.slice('--handle='.length);
      continue;
    }

    if (token === '--reason') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        return { ok: false, error: 'Missing value for --reason.' };
      }
      rawReason = next;
      i += 1;
      continue;
    }

    if (token.startsWith('--reason=')) {
      rawReason = token.slice('--reason='.length);
      continue;
    }

    return { ok: false, error: `Unknown argument: ${token}` };
  }

  if (!rawHandle || !rawHandle.trim()) {
    return { ok: false, error: 'Required flag --handle <handle> was not provided.' };
  }

  const normalizedHandle = normalizeCollectorHandle(rawHandle);
  if (!isValidCollectorHandle(normalizedHandle)) {
    return {
      ok: false,
      error: `Invalid Collector handle "${rawHandle}". Provide a valid handle without spaces.`,
    };
  }

  const trimmedReason = rawReason?.trim() || null;
  if (trimmedReason && trimmedReason.length > ADMIN_ROLE_REASON_MAX_LENGTH) {
    return {
      ok: false,
      error: `Reason must be ${ADMIN_ROLE_REASON_MAX_LENGTH} characters or fewer.`,
    };
  }

  return {
    ok: true,
    handle: normalizedHandle,
    reason: trimmedReason,
    yes,
    nextRole: action === 'grant' ? 'admin' : 'collector',
  };
}

const LOCAL_DATABASE_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function isLocalDatabaseHost(connectionString: string): boolean {
  try {
    const parsed = new URL(connectionString);
    return LOCAL_DATABASE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export type DatabaseConfirmationResult =
  | {
      ok: true;
      isLocal: boolean;
      targetLabel: string;
    }
  | {
      ok: false;
      isLocal: boolean;
      targetLabel: string | null;
      error: string;
    };

export function assertDatabaseConfirmation(
  connectionString: string | undefined,
  yes: boolean,
): DatabaseConfirmationResult {
  const trimmed = connectionString?.trim() ?? '';
  if (!trimmed) {
    return {
      ok: false,
      isLocal: false,
      targetLabel: null,
      error: 'DATABASE_URL is not configured.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      isLocal: false,
      targetLabel: null,
      error: 'DATABASE_URL is not a valid connection URL.',
    };
  }

  if (!parsed.hostname) {
    return {
      ok: false,
      isLocal: false,
      targetLabel: null,
      error: 'DATABASE_URL is missing a database host.',
    };
  }

  const dbName = parsed.pathname.replace(/^\/+/, '') || '(default)';
  const hostPort = parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
  const targetLabel = `${hostPort}/${dbName}`;
  const isLocal = LOCAL_DATABASE_HOSTS.has(parsed.hostname.toLowerCase());

  if (!isLocal && !yes) {
    return {
      ok: false,
      isLocal: false,
      targetLabel,
      error: `Refusing to modify non-local database "${targetLabel}" without --yes confirmation.`,
    };
  }

  return {
    ok: true,
    isLocal,
    targetLabel,
  };
}
