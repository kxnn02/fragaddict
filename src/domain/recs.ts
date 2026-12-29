import { z } from 'zod';
import {
  PRICE_TIERS,
  WEAR_CONTEXTS,
  isValidPriceTier,
  isValidWearContext,
  type Concentration,
  type ImageFraming,
  type PriceTier,
  type WearContext,
} from '@/domain/catalog';
import type { BottleFormat } from '@/domain/shelf';

export const REC_REQUEST_STATUSES = ['open', 'hidden'] as const;
export type RecRequestStatus = (typeof REC_REQUEST_STATUSES)[number];

export const REC_REPLY_STATUSES = ['visible', 'hidden'] as const;
export type RecReplyStatus = (typeof REC_REPLY_STATUSES)[number];

export const REC_REPLY_REPORT_REASONS = [
  'Spam or promotion',
  'Abusive or offensive',
  'Off-topic or unhelpful',
  'AI-generated / bot spam',
] as const;
export type RecReplyReportReason = (typeof REC_REPLY_REPORT_REASONS)[number];

export const REC_REPLY_REPORT_STATUSES = ['open', 'resolved', 'dismissed'] as const;
export type RecReplyReportStatus = (typeof REC_REPLY_REPORT_STATUSES)[number];

export const REC_PROMPT_MIN_LENGTH = 10;
export const REC_PROMPT_MAX_LENGTH = 500;
export const REC_NOTE_LIST_MAX_ITEMS = 8;
export const REC_NOTE_ITEM_MAX_LENGTH = 40;
export const REC_REPLY_MIN_FRAGRANCES = 1;
export const REC_REPLY_MAX_FRAGRANCES = 3;
export const REC_REPLY_EXPLANATION_MIN_LENGTH = 10;
export const REC_REPLY_EXPLANATION_MAX_LENGTH = 1000;
export const REC_REPORT_DETAILS_MAX_LENGTH = 300;

/**
 * Public-safe Owned Shelf snapshot item captured when a Rec Request is posted.
 * Cross-ticket contract #4: explicitly omits privateNote and personalRating.
 */
export type RecRequestShelfSnapshotItem = {
  fragranceId: string;
  fragranceSlug: string;
  fragranceName: string;
  houseName: string;
  concentration: Concentration;
  priceTier: PriceTier | null;
  bottleFormat: BottleFormat;
  imageUrl: string | null;
  imageFraming: ImageFraming;
};

export type RecReplyTaggedFragrance = {
  id: string;
  slug: string;
  name: string;
  houseName: string;
  concentration: Concentration;
  priceTier: PriceTier | null;
  accords: string[];
  imageUrl: string | null;
  imageFraming: ImageFraming;
  imageWidePad: boolean;
  imageSoftBg: boolean;
};

export type PublicRecRequestSummary = {
  id: string;
  prompt: string;
  wearContext: WearContext | null;
  priceTier: PriceTier | null;
  preferredNotes: string[];
  avoidedNotes: string[];
  shelfSnapshotCount: number;
  shelfSnapshotPreview: Array<{
    fragranceSlug: string;
    fragranceName: string;
    houseName: string;
  }>;
  replyCount: number;
  pickedCount: number;
  createdAt: string;
  collector: {
    id: string;
    handle: string;
    displayName: string;
  };
};

export type PublicRecReplyItem = {
  id: string;
  recRequestId: string;
  explanation: string;
  isPicked: boolean;
  pickedAt: string | null;
  upvoteCount: number;
  viewerHasUpvoted: boolean;
  viewerHasReported: boolean;
  isViewerReply: boolean;
  createdAt: string;
  collector: {
    id: string;
    handle: string;
    displayName: string;
  };
  fragrances: RecReplyTaggedFragrance[];
};

export type PublicRecRequestDetail = {
  id: string;
  prompt: string;
  wearContext: WearContext | null;
  priceTier: PriceTier | null;
  preferredNotes: string[];
  avoidedNotes: string[];
  shelfSnapshot: RecRequestShelfSnapshotItem[];
  createdAt: string;
  collector: {
    id: string;
    handle: string;
    displayName: string;
  };
  isViewerRequester: boolean;
  replies: PublicRecReplyItem[];
};

export type RecListFilters = {
  wearContext: WearContext | null;
  priceTier: PriceTier | null;
};

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function parseRecListSearchParams(
  rawParams: Record<string, string | string[] | undefined>,
): RecListFilters {
  const rawWear =
    firstParam(rawParams.wearContext) ?? firstParam(rawParams.wear);
  const rawPrice =
    firstParam(rawParams.priceTier) ?? firstParam(rawParams.price);

  return {
    wearContext: isValidWearContext(rawWear) ? rawWear : null,
    priceTier: isValidPriceTier(rawPrice) ? rawPrice : null,
  };
}

export function buildRecListHref(filters: Partial<RecListFilters> = {}): string {
  const params = new URLSearchParams();
  if (filters.wearContext) {
    params.set('wearContext', filters.wearContext);
  }
  if (filters.priceTier) {
    params.set('priceTier', filters.priceTier);
  }
  const qs = params.toString();
  return qs ? `/recs?${qs}` : '/recs';
}

export function hasActiveRecFilters(filters: RecListFilters): boolean {
  return Boolean(filters.wearContext || filters.priceTier);
}

/**
 * Deterministic Philippine-timezone date formatter preventing SSR/client
 * React hydration mismatches when servers run in UTC.
 */
export function formatRecDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-PH', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'Asia/Manila',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

/**
 * Parse comma- or newline-separated note preferences into a clean, deduplicated list.
 */
export function normalizeNoteList(input: readonly string[] | string | undefined | null): string[] {
  if (!input) return [];
  const rawItems =
    typeof input === 'string'
      ? input.split(/[,\n]+/)
      : input.flatMap((entry) => entry.split(/[,\n]+/));

  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const raw of rawItems) {
    const normalized = raw.replace(/\s+/g, ' ').trim();
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(normalized);
  }

  return cleaned;
}

/**
 * Deterministic ordering for replies on `/recs/[id]`:
 * Picked / Helpful replies first, then highest upvote count, then oldest first.
 */
export function sortRecReplies<
  T extends Pick<PublicRecReplyItem, 'id' | 'isPicked' | 'upvoteCount' | 'createdAt'>,
>(replies: readonly T[]): T[] {
  return [...replies].sort((a, b) => {
    if (a.isPicked !== b.isPicked) {
      return a.isPicked ? -1 : 1;
    }
    if (a.upvoteCount !== b.upvoteCount) {
      return b.upvoteCount - a.upvoteCount;
    }
    const timeDiff = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) {
      return timeDiff;
    }
    return a.id.localeCompare(b.id);
  });
}

const NoteListFieldSchema = z
  .union([z.array(z.string()), z.string(), z.null()])
  .optional()
  .transform((val) => normalizeNoteList(val))
  .refine(
    (items) => items.length <= REC_NOTE_LIST_MAX_ITEMS,
    `Enter at most ${REC_NOTE_LIST_MAX_ITEMS} notes.`,
  )
  .refine(
    (items) => items.every((item) => item.length <= REC_NOTE_ITEM_MAX_LENGTH),
    `Each note must be ${REC_NOTE_ITEM_MAX_LENGTH} characters or fewer.`,
  );

export const RecRequestIdSchema = z.string().uuid('Invalid Rec Request ID.');
export const RecReplyIdSchema = z.string().uuid('Invalid Reply ID.');

export const RecRequestCreateSchema = z.object({
  prompt: z
    .string({ message: 'Describe what you are looking for.' })
    .transform((val) => val.replace(/\r\n/g, '\n').trim())
    .refine(
      (val) => val.length >= REC_PROMPT_MIN_LENGTH,
      `Prompt must be at least ${REC_PROMPT_MIN_LENGTH} characters.`,
    )
    .refine(
      (val) => val.length <= REC_PROMPT_MAX_LENGTH,
      `Prompt must be ${REC_PROMPT_MAX_LENGTH} characters or fewer.`,
    ),
  wearContext: z
    .union([z.enum(WEAR_CONTEXTS), z.literal(''), z.null()])
    .optional()
    .transform((val) => (val ? val : null)),
  priceTier: z
    .union([z.enum(PRICE_TIERS), z.literal(''), z.null()])
    .optional()
    .transform((val) => (val ? val : null)),
  preferredNotes: NoteListFieldSchema,
  avoidedNotes: NoteListFieldSchema,
});

export type RecRequestCreateInput = z.infer<typeof RecRequestCreateSchema>;

export const RecReplyCreateSchema = z.object({
  fragranceIds: z
    .array(z.string().uuid('Select valid published Fragrances.'))
    .transform((ids) => Array.from(new Set(ids)))
    .refine(
      (ids) => ids.length >= REC_REPLY_MIN_FRAGRANCES,
      `Tag at least ${REC_REPLY_MIN_FRAGRANCES} published Fragrance.`,
    )
    .refine(
      (ids) => ids.length <= REC_REPLY_MAX_FRAGRANCES,
      `Tag at most ${REC_REPLY_MAX_FRAGRANCES} Fragrances per reply.`,
    ),
  explanation: z
    .string({ message: 'Add a brief explanation for your picks.' })
    .transform((val) => val.replace(/\r\n/g, '\n').trim())
    .refine(
      (val) => val.length >= REC_REPLY_EXPLANATION_MIN_LENGTH,
      `Explanation must be at least ${REC_REPLY_EXPLANATION_MIN_LENGTH} characters.`,
    )
    .refine(
      (val) => val.length <= REC_REPLY_EXPLANATION_MAX_LENGTH,
      `Explanation must be ${REC_REPLY_EXPLANATION_MAX_LENGTH} characters or fewer.`,
    ),
});

export type RecReplyCreateInput = z.infer<typeof RecReplyCreateSchema>;

export const RecReplyReportCreateSchema = z.object({
  reason: z.enum(REC_REPLY_REPORT_REASONS, {
    message: 'Select a reason for reporting this reply.',
  }),
  details: z
    .union([z.string(), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined || val === null) return null;
      const trimmed = val.trim();
      return trimmed.length > 0 ? trimmed : null;
    })
    .refine(
      (val) => val === null || val.length <= REC_REPORT_DETAILS_MAX_LENGTH,
      `Report details must be ${REC_REPORT_DETAILS_MAX_LENGTH} characters or fewer.`,
    ),
});

export type RecReplyReportCreateInput = z.infer<typeof RecReplyReportCreateSchema>;
