import { z } from 'zod';
import {
  PRICE_TIERS,
  WEAR_CONTEXTS,
  type Concentration,
  type FragranceNotes,
  type HouseOriginTier,
  type LongevityBand,
  type PriceTier,
  type ProjectionBand,
  type WearContext,
} from '@/domain/catalog';
import { isDeployedAppEnv } from '@/domain/env';

export const COPILOT_EMBEDDING_DIMENSIONS = 768;
export const COPILOT_DAILY_QUOTA_LIMIT = 5;
export const COPILOT_RRF_K = 60;
export const COPILOT_SPARSE_MIN_VECTOR_SIMILARITY = 0.2;
export const COPILOT_TEST_HALLUCINATE_SENTINEL = '[TEST_FORCE_HALLUCINATED_ID]';

export const COPILOT_TOOLS = [
  'vibe_dupe_finder',
  'shelf_audit',
  'what_to_wear',
] as const;
export type CopilotTool = (typeof COPILOT_TOOLS)[number];

export const COPILOT_USAGE_STATUSES = [
  'completed',
  'sparse',
  'rejected',
] as const;
export type CopilotUsageStatus = (typeof COPILOT_USAGE_STATUSES)[number];

export const COPILOT_FINDER_MODES = ['vibe', 'dupe'] as const;
export type CopilotFinderMode = (typeof COPILOT_FINDER_MODES)[number];

export const COPILOT_DRAFT_STORAGE_KEY = 'halimuyak:copilot-vibe-draft:v1';
export const COPILOT_DRAFT_PROMPT_MAX_LENGTH = 500;
export const COPILOT_DRAFT_URL_PROMPT_MAX_LENGTH = 220;
export const COPILOT_DRAFT_URL_PATH_MAX_LENGTH = 480;

export type CopilotVibeDraft = {
  mode: CopilotFinderMode;
  prompt: string;
  wearContext: WearContext | null;
  priceTier: PriceTier | null;
};

function sanitizeCopilotDraftPrompt(raw: unknown, maxLength = COPILOT_DRAFT_PROMPT_MAX_LENGTH): string {
  if (typeof raw !== 'string') return '';
  // Strip non-printable ASCII control chars except newline and tab
  const cleaned = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  return cleaned.slice(0, maxLength);
}

/**
 * Normalizes and validates an untrusted Vibe / Dupe Finder draft from URL params or sessionStorage.
 * Returns null when the draft carries no user-entered prompt, non-default mode, or filter selection.
 */
export function sanitizeCopilotVibeDraft(raw: unknown): CopilotVibeDraft | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const mode: CopilotFinderMode =
    typeof record.mode === 'string' &&
    (COPILOT_FINDER_MODES as readonly string[]).includes(record.mode)
      ? (record.mode as CopilotFinderMode)
      : 'vibe';

  const prompt = sanitizeCopilotDraftPrompt(record.prompt);
  const wearContext: WearContext | null =
    typeof record.wearContext === 'string' &&
    (WEAR_CONTEXTS as readonly string[]).includes(record.wearContext)
      ? (record.wearContext as WearContext)
      : null;

  const priceTier: PriceTier | null =
    typeof record.priceTier === 'string' &&
    (PRICE_TIERS as readonly string[]).includes(record.priceTier)
      ? (record.priceTier as PriceTier)
      : null;

  if (mode === 'vibe' && prompt.trim() === '' && wearContext === null && priceTier === null) {
    return null;
  }

  return {
    mode,
    prompt,
    wearContext,
    priceTier,
  };
}

/**
 * Serializes a Vibe / Dupe Finder draft into a `/copilot` return path safe for
 * `/login?next=...` and `/onboarding?next=...` (enforcing a hard <= 480-char
 * final URL path cap, safely under Onboarding's 500-char `next` limit).
 */
export function serializeCopilotDraftToPath(draft: Partial<CopilotVibeDraft>): string {
  const sanitized = sanitizeCopilotVibeDraft(draft);
  if (!sanitized) {
    return '/guide';
  }

  const buildPath = (promptValue: string): string => {
    const params = new URLSearchParams();
    if (sanitized.mode !== 'vibe') {
      params.set('mode', sanitized.mode);
    }
    if (promptValue) {
      params.set('prompt', promptValue);
    }
    if (sanitized.wearContext) {
      params.set('wearContext', sanitized.wearContext);
    }
    if (sanitized.priceTier) {
      params.set('priceTier', sanitized.priceTier);
    }
    const qs = params.toString();
    return qs ? `/guide?${qs}` : '/guide';
  };

  const trimmedPrompt = sanitized.prompt.trim();
  if (!trimmedPrompt) {
    return buildPath('');
  }

  // Split by Unicode code points so trimming never splits UTF-16 surrogate pairs.
  const codePoints = Array.from(trimmedPrompt).slice(0, COPILOT_DRAFT_URL_PROMPT_MAX_LENGTH);
  const initialCandidate = codePoints.join('').trimEnd();
  const initialPath = buildPath(initialCandidate);
  if (initialPath.length <= COPILOT_DRAFT_URL_PATH_MAX_LENGTH) {
    return initialPath;
  }

  // Binary search for the longest code-point prefix whose encoded URL stays <= 480 chars.
  let low = 0;
  let high = codePoints.length;
  let bestPath = buildPath('');

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const candidatePrompt = codePoints.slice(0, mid).join('').trimEnd();
    const candidatePath = buildPath(candidatePrompt);
    if (candidatePath.length <= COPILOT_DRAFT_URL_PATH_MAX_LENGTH) {
      bestPath = candidatePath;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return bestPath;
}

function firstQueryParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Parses and sanitizes a Vibe / Dupe Finder draft from Next.js `searchParams` or `URLSearchParams`.
 */
export function parseCopilotDraftFromSearchParams(
  params: Record<string, string | string[] | undefined> | URLSearchParams,
): CopilotVibeDraft | null {
  if (params instanceof URLSearchParams) {
    return sanitizeCopilotVibeDraft({
      mode: params.get('mode') ?? undefined,
      prompt: params.get('prompt') ?? undefined,
      wearContext: params.get('wearContext') ?? undefined,
      priceTier: params.get('priceTier') ?? undefined,
    });
  }

  return sanitizeCopilotVibeDraft({
    mode: firstQueryParam(params.mode),
    prompt: firstQueryParam(params.prompt),
    wearContext: firstQueryParam(params.wearContext),
    priceTier: firstQueryParam(params.priceTier),
  });
}

export function serializeCopilotDraftForStorage(
  draft: Partial<CopilotVibeDraft>,
): string | null {
  const sanitized = sanitizeCopilotVibeDraft(draft);
  if (!sanitized) {
    return null;
  }
  return JSON.stringify(sanitized);
}

export function parseCopilotDraftFromStorage(raw: string | null | undefined): CopilotVibeDraft | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return sanitizeCopilotVibeDraft(parsed);
  } catch {
    return null;
  }
}

export const COPILOT_STARTER_PROMPTS: ReadonlyArray<{
  label: string;
  mode: CopilotFinderMode;
  prompt: string;
  wearContext?: WearContext;
  priceTier?: PriceTier;
}> = [
  {
    label: 'Humid BGC commute',
    mode: 'vibe',
    prompt: 'Fresh citrus-woody daily scent that survives a humid Manila commute and stays clean in cold office aircon',
    wearContext: 'Hot & Humid',
    priceTier: '₱₱',
  },
  {
    label: 'Aventus dupe under ₱3,000',
    mode: 'dupe',
    prompt: 'Best affordable inspired-by alternative to Creed Aventus with smoky pineapple and solid PH heat longevity',
    priceTier: '₱₱',
  },
  {
    label: 'Poblacion date night',
    mode: 'vibe',
    prompt: 'Cozy spiced vanilla and praline gourmand for Poblacion date nights or cool Tagaytay evenings',
    wearContext: 'Date & Night',
  },
  {
    label: 'Rainy-day Filipino artisan',
    mode: 'vibe',
    prompt: 'Quiet petrichor, tea, or woody skin scent from a local Filipino house for rainy afternoons',
    wearContext: 'Rainy Days',
  },
];

export type CopilotQuotaSnapshot = {
  limit: number;
  used: number;
  remaining: number;
  usageDate: string;
  resetsAtIso: string;
};

/**
 * Edge-only AI mock seam guard (AGENTS.md Cross-ticket contract #5).
 * Always fails closed in staging and production (`isDeployedAppEnv`) regardless of env flags.
 */
export function isTestAiMockEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (isDeployedAppEnv(env)) {
    return false;
  }
  return env.FRAGADDICT_TEST_AI_MOCK === '1';
}

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

/**
 * Returns YYYY-MM-DD in Asia/Manila (UTC+8) so PH collectors reset at midnight PHT.
 */
export function getManilaDateKey(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + MANILA_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getNextManilaMidnightIso(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + MANILA_OFFSET_MS);
  const nextMidnightShifted = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate() + 1,
    0,
    0,
    0,
    0,
  );
  return new Date(nextMidnightShifted - MANILA_OFFSET_MS).toISOString();
}

export function buildQuotaSnapshot(
  used: number,
  now: Date = new Date(),
): CopilotQuotaSnapshot {
  const safeUsed = Math.max(0, Math.floor(used));
  return {
    limit: COPILOT_DAILY_QUOTA_LIMIT,
    used: safeUsed,
    remaining: Math.max(0, COPILOT_DAILY_QUOTA_LIMIT - safeUsed),
    usageDate: getManilaDateKey(now),
    resetsAtIso: getNextManilaMidnightIso(now),
  };
}

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'has',
  'have',
  'i',
  'in',
  'is',
  'it',
  'its',
  'me',
  'my',
  'of',
  'on',
  'or',
  'our',
  'that',
  'the',
  'their',
  'this',
  'to',
  'with',
  'you',
  'your',
]);

export function tokenizeForEmbedding(text: string): string[] {
  const normalized = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s₱]+/g, ' ')
    .trim();

  if (!normalized) return [];

  return normalized
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

function fnv1a32(input: string, seed: number): number {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Deterministic 768-dim unit-normalized feature-hashing embedder for $0 test/dev runs.
 * Uses signed double-hashing over unigrams, 4-char prefixes, and bigrams so overlapping
 * olfactory/climate vocabulary produces genuine cosine similarity in Postgres pgvector,
 * while unrelated nonsense queries stay near 0.
 */
export function embedTextDeterministic768(text: string): number[] {
  const vector = new Float64Array(COPILOT_EMBEDDING_DIMENSIONS);
  const tokens = tokenizeForEmbedding(text);

  if (tokens.length === 0) {
    // Stable fallback unit vector for empty input
    vector[0] = 1;
    return Array.from(vector);
  }

  const addFeature = (feature: string, weight: number) => {
    const idx1 = fnv1a32(feature, 2166136261) % COPILOT_EMBEDDING_DIMENSIONS;
    const sign1 = (fnv1a32(feature, 374761393) & 1) === 0 ? 1 : -1;
    vector[idx1] += sign1 * weight;

    const idx2 = fnv1a32(`b:${feature}`, 2654435761) % COPILOT_EMBEDDING_DIMENSIONS;
    const sign2 = (fnv1a32(`s:${feature}`, 668265263) & 1) === 0 ? 1 : -1;
    vector[idx2] += sign2 * (weight * 0.5);
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    addFeature(`u:${token}`, 1.0);
    if (token.length >= 5) {
      addFeature(`p:${token.slice(0, 5)}`, 0.45);
    }
    if (i + 1 < tokens.length) {
      addFeature(`bg:${token}_${tokens[i + 1]}`, 0.6);
    }
  }

  let normSq = 0;
  for (let i = 0; i < COPILOT_EMBEDDING_DIMENSIONS; i += 1) {
    normSq += vector[i] * vector[i];
  }
  const norm = Math.sqrt(normSq);
  if (norm === 0) {
    vector[0] = 1;
    return Array.from(vector);
  }

  const result = new Array<number>(COPILOT_EMBEDDING_DIMENSIONS);
  for (let i = 0; i < COPILOT_EMBEDDING_DIMENSIONS; i += 1) {
    result[i] = Number((vector[i] / norm).toFixed(6));
  }
  return result;
}

export function formatPgVectorLiteral(values: readonly number[]): string {
  if (values.length !== COPILOT_EMBEDDING_DIMENSIONS) {
    throw new Error(
      `Expected ${COPILOT_EMBEDDING_DIMENSIONS}-dim embedding vector, received ${values.length}.`,
    );
  }
  for (let i = 0; i < values.length; i += 1) {
    if (!Number.isFinite(values[i])) {
      throw new Error(`Invalid non-finite vector component at index ${i}.`);
    }
  }
  return `[${values.join(',')}]`;
}

export type FragranceEmbeddingSourceInput = {
  name: string;
  houseName: string;
  originTier: HouseOriginTier;
  concentration: Concentration;
  priceTier: PriceTier | null;
  aliases: readonly string[];
  accords: readonly string[];
  notes: FragranceNotes;
  description: string;
  inferredWearContexts: readonly WearContext[];
  inspiredTargetNames: readonly string[];
  dupeNames: readonly string[];
  reviewSummary: {
    reviewCount: number;
    avgRating: number | null;
    topWearContexts: readonly WearContext[];
    topLongevity: LongevityBand | null;
    topProjection: ProjectionBand | null;
    commentaryExcerpts: readonly string[];
  };
};

/**
 * Builds the canonical search & embedding document for a published Fragrance,
 * combining its olfactory profile with aggregated community Review impressions
 * and tropical Wear Context signals (ADR-0005).
 */
export function buildFragranceSearchDocument(
  input: FragranceEmbeddingSourceInput,
): string {
  const lines: string[] = [
    `${input.houseName} ${input.name} (${input.concentration}, ${input.originTier}${input.priceTier ? `, ${input.priceTier}` : ''})`,
  ];

  if (input.aliases.length > 0) {
    lines.push(`Aliases: ${input.aliases.join(', ')}`);
  }
  if (input.accords.length > 0) {
    lines.push(`Accords: ${input.accords.join(', ')}`);
  }

  const noteParts: string[] = [];
  if (input.notes.top.length > 0) noteParts.push(`Top: ${input.notes.top.join(', ')}`);
  if (input.notes.heart.length > 0) noteParts.push(`Heart: ${input.notes.heart.join(', ')}`);
  if (input.notes.base.length > 0) noteParts.push(`Base: ${input.notes.base.join(', ')}`);
  if (noteParts.length > 0) {
    lines.push(`Notes: ${noteParts.join(' | ')}`);
  }

  if (input.description.trim()) {
    lines.push(`Profile: ${input.description.trim()}`);
  }

  if (input.inspiredTargetNames.length > 0) {
    lines.push(
      `Inspired-By Dupe Of: ${input.inspiredTargetNames.join(', ')}`,
    );
  }
  if (input.dupeNames.length > 0) {
    lines.push(`Known Inspired-By Alternatives: ${input.dupeNames.join(', ')}`);
  }

  const allWearContexts = Array.from(
    new Set([
      ...input.reviewSummary.topWearContexts,
      ...input.inferredWearContexts,
    ]),
  );
  if (allWearContexts.length > 0) {
    lines.push(`Tropical Wear Contexts: ${allWearContexts.join(', ')}`);
  }

  if (input.reviewSummary.reviewCount > 0) {
    const ratingPart =
      input.reviewSummary.avgRating !== null
        ? `avg ${input.reviewSummary.avgRating.toFixed(1)}/5`
        : 'community rated';
    const perfParts = [
      input.reviewSummary.topLongevity
        ? `longevity ${input.reviewSummary.topLongevity}`
        : null,
      input.reviewSummary.topProjection
        ? `projection ${input.reviewSummary.topProjection}`
        : null,
    ].filter(Boolean);

    lines.push(
      `Community Reviews (${input.reviewSummary.reviewCount}, ${ratingPart}${perfParts.length > 0 ? `, ${perfParts.join(', ')}` : ''}):`,
    );

    for (const excerpt of input.reviewSummary.commentaryExcerpts.slice(0, 6)) {
      const cleaned = excerpt.trim().replace(/\s+/g, ' ').slice(0, 260);
      if (cleaned) {
        lines.push(`- ${cleaned}`);
      }
    }
  }

  return lines.join('\n');
}

export function computeRrfScore(
  vectorRank: number | null,
  ftsRank: number | null,
  k: number = COPILOT_RRF_K,
): number {
  const vectorTerm = vectorRank !== null && vectorRank > 0 ? 1 / (k + vectorRank) : 0;
  const ftsTerm = ftsRank !== null && ftsRank > 0 ? 1 / (k + ftsRank) : 0;
  return Number((vectorTerm + ftsTerm).toFixed(6));
}

export type HybridRetrievalMetrics = {
  vectorSimilarity: number;
  vectorRank: number | null;
  ftsScore: number;
  ftsRank: number | null;
  rrfScore: number;
};

export function evaluateSparseRetrieval(
  candidates: ReadonlyArray<HybridRetrievalMetrics>,
): boolean {
  if (candidates.length === 0) {
    return true;
  }
  const hasFtsHit = candidates.some((c) => c.ftsScore > 0);
  const topVectorSim = Math.max(...candidates.map((c) => c.vectorSimilarity));
  if (!hasFtsHit && topVectorSim < COPILOT_SPARSE_MIN_VECTOR_SIMILARITY) {
    return true;
  }
  return false;
}

export const VibeDupeRequestSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(3, 'Describe a scent vibe, note, occasion, or bottle to match (at least 3 characters).')
    .max(500, 'Keep your prompt under 500 characters.'),
  mode: z.enum(COPILOT_FINDER_MODES).default('vibe'),
  wearContext: z.enum(WEAR_CONTEXTS).nullable().optional(),
  priceTier: z.enum(PRICE_TIERS).nullable().optional(),
});

export type VibeDupeRequestInput = z.infer<typeof VibeDupeRequestSchema>;

export type GroundedRecommendationItem = {
  fragranceId: string;
  matchLabel: string;
  reason: string;
  wearTip: string;
};

export type GroundedVibeDupeOutput = {
  summary: string;
  recommendations: GroundedRecommendationItem[];
};

/**
 * Strict Zod schema constraining every LLM recommendation to verified retrieved
 * published Fragrance IDs (ADR-0005 & #26). Rejects any hallucinated or duplicate ID.
 */
export function buildGroundedVibeDupeOutputSchema(
  allowedFragranceIds: readonly string[],
) {
  const allowedSet = new Set(allowedFragranceIds);

  return z.object({
    summary: z.string().trim().min(10).max(500),
    recommendations: z
      .array(
        z.object({
          fragranceId: z
            .string()
            .uuid('Fragrance ID must be a valid UUID.')
            .refine(
              (id) => allowedSet.has(id),
              'Fragrance ID must belong to the verified retrieved catalog candidates.',
            ),
          matchLabel: z.string().trim().min(2).max(48),
          reason: z.string().trim().min(10).max(320),
          wearTip: z.string().trim().min(4).max(180),
        }),
      )
      .min(1)
      .max(4)
      .refine((items) => {
        const seen = new Set<string>();
        for (const item of items) {
          if (seen.has(item.fragranceId)) return false;
          seen.add(item.fragranceId);
        }
        return true;
      }, 'Recommendations must not contain duplicate Fragrance IDs.'),
  });
}

export function buildRecRequestBridgeHref(input: {
  prompt: string;
  wearContext?: WearContext | null;
  priceTier?: PriceTier | null;
}): string {
  const params = new URLSearchParams();
  params.set('compose', '1');
  if (input.prompt.trim()) {
    params.set('prompt', input.prompt.trim().slice(0, 500));
  }
  if (input.wearContext) {
    params.set('wearContext', input.wearContext);
  }
  if (input.priceTier) {
    params.set('priceTier', input.priceTier);
  }
  return `/ask?${params.toString()}`;
}

export const PH_WEATHER_OPTIONS = [
  'Hot & Humid',
  'Breezy',
  'Rainy',
  'Cool / Aircon',
] as const;
export type PhWeatherOption = (typeof PH_WEATHER_OPTIONS)[number];

export const WEAR_TODAY_PLAN_OPTIONS = [
  'Commute',
  'Work / School',
  'Casual',
  'Date / Night Out',
  'Formal',
] as const;
export type WearTodayPlanOption = (typeof WEAR_TODAY_PLAN_OPTIONS)[number];

export type OwnedShelfHashItem = {
  fragranceId: string;
  bottleFormat: string;
  personalRating: number | null;
};

/**
 * Deterministic canonical key for a Collector's Owned Shelf used to derive `shelfHash`.
 * Strictly excludes private notes (Contract #4, #27).
 */
export function buildCanonicalOwnedShelfKey(
  ownedItems: readonly OwnedShelfHashItem[],
): string {
  const sorted = [...ownedItems].sort((a, b) =>
    a.fragranceId.localeCompare(b.fragranceId),
  );
  return sorted
    .map(
      (item) =>
        `${item.fragranceId}|${item.bottleFormat}|${item.personalRating ?? ''}`,
    )
    .join(';');
}

export type ShelfAuditRecommendationItem = {
  fragranceId: string;
  gapAddressed: string;
  reason: string;
  wearTip: string;
};

export type GroundedShelfAuditOutput = {
  summary: string;
  gapHighlights: string[];
  recommendations: ShelfAuditRecommendationItem[];
};

/**
 * Strict Zod schema constraining every Shelf Audit recommendation to verified
 * published catalog Fragrance IDs NOT already on the Collector's Owned Shelf.
 */
export function buildGroundedShelfAuditOutputSchema(
  allowedCatalogFragranceIds: readonly string[],
  ownedFragranceIds: readonly string[] = [],
) {
  const allowedSet = new Set(allowedCatalogFragranceIds);
  const ownedSet = new Set(ownedFragranceIds);

  return z.object({
    summary: z.string().trim().min(10).max(520),
    gapHighlights: z.array(z.string().trim().min(4).max(160)).min(1).max(4),
    recommendations: z
      .array(
        z.object({
          fragranceId: z
            .string()
            .uuid('Fragrance ID must be a valid UUID.')
            .refine(
              (id) => allowedSet.has(id) && !ownedSet.has(id),
              'Shelf Audit recommendation must be a verified non-owned published Fragrance ID.',
            ),
          gapAddressed: z.string().trim().min(2).max(60),
          reason: z.string().trim().min(10).max(320),
          wearTip: z.string().trim().min(4).max(180),
        }),
      )
      .min(1)
      .max(3)
      .refine((items) => {
        const seen = new Set<string>();
        for (const item of items) {
          if (seen.has(item.fragranceId)) return false;
          seen.add(item.fragranceId);
        }
        return true;
      }, 'Shelf Audit recommendations must not contain duplicate Fragrance IDs.'),
  });
}

export type ShelfAuditCachedPayload = {
  summary: string;
  gapHighlights: string[];
  recommendations: Array<{
    fragranceId: string;
    gapAddressed: string;
    reason: string;
    wearTip: string;
  }>;
  provider: string;
};

export const WhatToWearRequestSchema = z.object({
  weather: z.enum(PH_WEATHER_OPTIONS).default('Hot & Humid'),
  plan: z.enum(WEAR_TODAY_PLAN_OPTIONS).default('Work / School'),
  note: z
    .string()
    .trim()
    .max(240, 'Keep your context note under 240 characters.')
    .optional()
    .default(''),
});

export type WhatToWearRequestInput = z.infer<typeof WhatToWearRequestSchema>;

export type GroundedWhatToWearOutput = {
  summary: string;
  primaryPick: {
    fragranceId: string;
    reason: string;
    sprayGuide: string;
  };
  runnerUp: {
    fragranceId: string;
    reason: string;
  } | null;
};

/**
 * Strict Zod schema constraining What to Wear Today strictly to Fragrance IDs
 * currently in the signed-in Collector's Owned Shelf (#27).
 */
export function buildGroundedWhatToWearOutputSchema(
  ownedFragranceIds: readonly string[],
) {
  const ownedSet = new Set(ownedFragranceIds);

  return z
    .object({
      summary: z.string().trim().min(10).max(460),
      primaryPick: z.object({
        fragranceId: z
          .string()
          .uuid('Primary pick must be a valid UUID.')
          .refine(
            (id) => ownedSet.has(id),
            'Primary pick must belong to the Collector Owned Shelf.',
          ),
        reason: z.string().trim().min(10).max(320),
        sprayGuide: z.string().trim().min(4).max(160),
      }),
      runnerUp: z
        .object({
          fragranceId: z
            .string()
            .uuid('Runner-up must be a valid UUID.')
            .refine(
              (id) => ownedSet.has(id),
              'Runner-up must belong to the Collector Owned Shelf.',
            ),
          reason: z.string().trim().min(8).max(260),
        })
        .nullable(),
    })
    .refine(
      (data) =>
        !data.runnerUp ||
        data.runnerUp.fragranceId !== data.primaryPick.fragranceId,
      'Runner-up must be a different Owned Fragrance than the primary pick.',
    );
}
