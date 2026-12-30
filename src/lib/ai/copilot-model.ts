import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { embed, generateText } from 'ai';
import { MockEmbeddingModelV3, MockLanguageModelV3 } from 'ai/test';
import { BRAND } from '@/config/brand';
import type { DiscoverSpecimen } from '@/db/queries/catalog';
import type { LongevityBand, PriceTier, ProjectionBand, WearContext } from '@/domain/catalog';
import {
  COPILOT_EMBEDDING_DIMENSIONS,
  COPILOT_TEST_HALLUCINATE_SENTINEL,
  buildGroundedShelfAuditOutputSchema,
  buildGroundedVibeDupeOutputSchema,
  buildGroundedWhatToWearOutputSchema,
  embedTextDeterministic768,
  isTestAiMockEnabled,
  type CopilotFinderMode,
  type CopilotTool,
  type GroundedShelfAuditOutput,
  type GroundedVibeDupeOutput,
  type GroundedWhatToWearOutput,
  type HybridRetrievalMetrics,
  type PhWeatherOption,
} from '@/domain/copilot';
import { isDeployedAppEnv } from '@/domain/env';
import type { OwnedShelfBreakdown, PublicShelfEntry } from '@/domain/shelf';

export type TestAiOutboundPayload = {
  tool: CopilotTool;
  systemPrompt: string;
  userPrompt: string;
  capturedAtIso: string;
};

const MAX_CAPTURED_PAYLOADS = 20;
const testAiOutboundPayloads: TestAiOutboundPayload[] = [];

function recordTestAiOutboundPayload(
  tool: CopilotTool,
  systemPrompt: string,
  userPrompt: string,
): void {
  if (!isTestAiMockEnabled()) return;
  testAiOutboundPayloads.push({
    tool,
    systemPrompt,
    userPrompt,
    capturedAtIso: new Date().toISOString(),
  });
  if (testAiOutboundPayloads.length > MAX_CAPTURED_PAYLOADS) {
    testAiOutboundPayloads.splice(0, testAiOutboundPayloads.length - MAX_CAPTURED_PAYLOADS);
  }
}

export function getTestAiOutboundPayloads(
  tool?: CopilotTool,
): TestAiOutboundPayload[] {
  if (!isTestAiMockEnabled()) return [];
  if (!tool) return [...testAiOutboundPayloads];
  return testAiOutboundPayloads.filter((entry) => entry.tool === tool);
}

export function clearTestAiOutboundPayloads(): void {
  testAiOutboundPayloads.length = 0;
}

export type CopilotRetrievedCandidate = {
  fragrance: DiscoverSpecimen;
  description: string;
  reviewCount: number;
  avgRating: number | null;
  topWearContexts: WearContext[];
  topLongevity: LongevityBand | null;
  topProjection: ProjectionBand | null;
  commentaryExcerpts: string[];
  metrics: HybridRetrievalMetrics;
};

export type CopilotGenerationResult =
  | {
      ok: true;
      output: GroundedVibeDupeOutput;
      provider: string;
    }
  | {
      ok: false;
      code: 'schema_validation_failed' | 'model_unavailable' | 'model_error';
      error: string;
      rejectedIds?: string[];
    };

export function shouldUseDeterministicEmbedder(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (isTestAiMockEnabled(env)) {
    return true;
  }
  return !env.OPENAI_API_KEY && !isDeployedAppEnv(env);
}

/**
 * Generates a 768-dim embedding vector via Vercel AI SDK.
 * Uses MockEmbeddingModelV3 + deterministic feature-hashing when the test seam is
 * active ($0 spend) and OpenAI text-embedding-3-small (dimensions: 768) in live prod.
 */
export async function embedCopilotText(text: string): Promise<number[]> {
  if (shouldUseDeterministicEmbedder()) {
    const mockEmbeddingModel = new MockEmbeddingModelV3({
      provider: 'fragaddict-mock',
      modelId: 'deterministic-768',
      doEmbed: async ({ values }) => ({
        embeddings: values.map((value) => embedTextDeterministic768(value)),
        warnings: [],
      }),
    });

    const { embedding } = await embed({
      model: mockEmbeddingModel,
      value: text,
    });
    return embedding;
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY is required for live pgvector embeddings.');
  }

  const openai = createOpenAI({ apiKey });
  const { embedding } = await embed({
    model: openai.embedding('text-embedding-3-small'),
    value: text,
    providerOptions: {
      openai: {
        dimensions: COPILOT_EMBEDDING_DIMENSIONS,
      },
    },
  });

  if (embedding.length !== COPILOT_EMBEDDING_DIMENSIONS) {
    throw new Error(
      `Unexpected embedding length ${embedding.length}; expected ${COPILOT_EMBEDDING_DIMENSIONS}.`,
    );
  }
  return embedding;
}

function buildMockGroundedResponse(input: {
  prompt: string;
  mode: CopilotFinderMode;
  wearContext?: WearContext | null;
  priceTier?: PriceTier | null;
  candidates: readonly CopilotRetrievedCandidate[];
}): string {
  if (input.prompt.includes(COPILOT_TEST_HALLUCINATE_SENTINEL)) {
    return JSON.stringify({
      summary: 'Attempted to recommend an uncataloged fragrance outside retrieval.',
      recommendations: [
        {
          fragranceId: '00000000-0000-4000-8000-00000000dead',
          matchLabel: 'Unverified Pick',
          reason: 'This ID does not exist in the verified retrieved catalog candidates.',
          wearTip: 'Should be rejected by strict Zod schema validation.',
        },
      ],
    });
  }

  const picks = input.candidates.slice(0, 3);
  const modeLabel = input.mode === 'dupe' ? 'dupe alternatives' : 'catalog matches';
  const contextClause = input.wearContext
    ? ` tailored for ${input.wearContext}`
    : '';
  const priceClause = input.priceTier ? ` within ${input.priceTier}` : '';

  const summary = `Found ${picks.length} verified ${modeLabel}${contextClause}${priceClause} grounded in ${BRAND.name}'s published catalog and Philippine community wear signals.`;

  const recommendations = picks.map((candidate, index) => {
    const f = candidate.fragrance;
    const accordsText = f.accords.slice(0, 3).join(', ') || 'balanced accords';
    const wearLabel =
      candidate.topWearContexts[0] ??
      f.inferredWearContexts[0] ??
      'Casual / Everyday';

    const matchLabel =
      index === 0
        ? input.mode === 'dupe' && f.inspiredTargetName
          ? 'Closest Inspired-By Match'
          : 'Closest Vibe Match'
        : f.inspiredTargetName
          ? 'Verified Dupe Alternative'
          : 'Strong Catalog Match';

    const reviewPart =
      candidate.reviewCount > 0
        ? ` Backed by ${candidate.reviewCount} community ${candidate.reviewCount === 1 ? 'review' : 'reviews'}${candidate.topLongevity ? ` (${candidate.topLongevity} longevity)` : ''}.`
        : '';

    const dupePart = f.inspiredTargetName
      ? ` Inspired by ${f.inspiredTargetName}.`
      : '';

    return {
      fragranceId: f.id,
      matchLabel,
      reason: `${f.house.name} ${f.name} aligns via ${accordsText} (${f.concentration}${f.priceTier ? `, ${f.priceTier}` : ''}).${dupePart}${reviewPart}`,
      wearTip: `Best suited for ${wearLabel}; apply 2–4 sprays to adjust for Manila humidity.`,
    };
  });

  return JSON.stringify({ summary, recommendations });
}

function resolveLiveLanguageModel():
  | {
      ok: true;
      model: Parameters<typeof generateText>[0]['model'];
      provider: string;
    }
  | {
      ok: false;
      error: string;
    } {
  const preferred = (process.env.COPILOT_AI_PROVIDER || '').toLowerCase();

  if (preferred !== 'openai' && process.env.ANTHROPIC_API_KEY) {
    const anthropic = createAnthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const modelId = process.env.COPILOT_ANTHROPIC_MODEL || 'claude-haiku-4-5';
    return {
      ok: true,
      model: anthropic(modelId),
      provider: `anthropic:${modelId}`,
    };
  }

  if (process.env.OPENAI_API_KEY) {
    const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const modelId = process.env.COPILOT_OPENAI_MODEL || 'gpt-4.1-mini';
    return {
      ok: true,
      model: openai(modelId),
      provider: `openai:${modelId}`,
    };
  }

  return {
    ok: false,
    error:
      'Live AI Copilot provider is not configured (set ANTHROPIC_API_KEY or OPENAI_API_KEY).',
  };
}

function extractJsonObject(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  return JSON.parse(candidate);
}

/**
 * Generates catalog-grounded Vibe / Dupe Finder recommendations using Vercel AI SDK
 * and strictly validates every returned Fragrance ID against the retrieved candidate set.
 * Never receives or sends private Shelf Entry notes (ADR-0005, Contract #4).
 */
export async function generateGroundedVibeDupeRecommendations(input: {
  prompt: string;
  mode: CopilotFinderMode;
  wearContext?: WearContext | null;
  priceTier?: PriceTier | null;
  candidates: readonly CopilotRetrievedCandidate[];
}): Promise<CopilotGenerationResult> {
  const allowedIds = input.candidates.map((c) => c.fragrance.id);
  const outputSchema = buildGroundedVibeDupeOutputSchema(allowedIds);

  const useMock = isTestAiMockEnabled();
  let model: Parameters<typeof generateText>[0]['model'];
  let providerLabel: string;

  if (useMock) {
    providerLabel = 'mock:v3';
    model = new MockLanguageModelV3({
      provider: 'fragaddict-mock',
      modelId: 'copilot-vibe-dupe-mock-v3',
      doGenerate: async () => ({
        content: [
          {
            type: 'text',
            text: buildMockGroundedResponse(input),
          },
        ],
        finishReason: { unified: 'stop', raw: 'stop' },
        usage: {
          inputTokens: { total: 120, noCache: 120, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 90, text: 90, reasoning: 0 },
        },
        warnings: [],
      }),
    });
  } else {
    const resolved = resolveLiveLanguageModel();
    if (!resolved.ok) {
      return {
        ok: false,
        code: 'model_unavailable',
        error: resolved.error,
      };
    }
    model = resolved.model;
    providerLabel = resolved.provider;
  }

  const candidateCatalogContext = input.candidates.map((c) => ({
    fragranceId: c.fragrance.id,
    house: c.fragrance.house.name,
    originTier: c.fragrance.house.originTier,
    name: c.fragrance.name,
    concentration: c.fragrance.concentration,
    priceTier: c.fragrance.priceTier,
    accords: c.fragrance.accords,
    notes: c.fragrance.notes,
    inspiredBy: c.fragrance.inspiredTargetName,
    reviewCount: c.reviewCount,
    avgRating: c.avgRating,
    topWearContexts:
      c.topWearContexts.length > 0
        ? c.topWearContexts
        : c.fragrance.inferredWearContexts,
    topLongevity: c.topLongevity,
    topProjection: c.topProjection,
    reviewExcerpts: c.commentaryExcerpts.slice(0, 3),
  }));

  const systemPrompt = [
    `You are ${BRAND.name} Copilot, a Philippines-first fragrance curator.`,
    'You MUST recommend ONLY fragrances from the provided verified catalog candidates.',
    'NEVER invent, guess, or output a fragranceId that is not verbatim in the candidates list.',
    'Keep explanations concise, grounded in Philippine climate (humidity, aircon, commute, date night), and non-ecommerce.',
    'Return ONLY valid JSON matching: { "summary": string, "recommendations": [{ "fragranceId": string, "matchLabel": string, "reason": string, "wearTip": string }] } with 1 to 3 unique recommendations.',
  ].join(' ');

  const userPrompt = JSON.stringify({
    mode: input.mode,
    collectorPrompt: input.prompt,
    wearContextFilter: input.wearContext ?? null,
    priceTierFilter: input.priceTier ?? null,
    candidates: candidateCatalogContext,
  });

  try {
    if (useMock) {
      recordTestAiOutboundPayload('vibe_dupe_finder', systemPrompt, userPrompt);
    }
    const result = await generateText({
      model,
      system: systemPrompt,
      prompt: userPrompt,
      temperature: 0.2,
    });

    let rawParsed: unknown;
    try {
      rawParsed = extractJsonObject(result.text);
    } catch {
      return {
        ok: false,
        code: 'schema_validation_failed',
        error: 'Copilot returned an invalid response format. No unverified bottles were shown.',
      };
    }

    const validated = outputSchema.safeParse(rawParsed);
    if (!validated.success) {
      const allowedSet = new Set(allowedIds);
      const maybeRecs =
        rawParsed &&
        typeof rawParsed === 'object' &&
        Array.isArray((rawParsed as { recommendations?: unknown[] }).recommendations)
          ? (rawParsed as { recommendations: Array<{ fragranceId?: unknown }> }).recommendations
          : [];

      const rejectedIds = maybeRecs
        .map((r) => (typeof r?.fragranceId === 'string' ? r.fragranceId : ''))
        .filter((id) => id.length > 0 && !allowedSet.has(id));

      return {
        ok: false,
        code: 'schema_validation_failed',
        error:
          'Copilot output failed catalog grounding validation and was rejected to prevent hallucinated bottles.',
        rejectedIds,
      };
    }

    return {
      ok: true,
      output: validated.data,
      provider: providerLabel,
    };
  } catch (error) {
    console.error('[copilot-model] Generation failed:', error);
    return {
      ok: false,
      code: 'model_error',
      error: 'Unable to generate Copilot recommendations right now. Please try again.',
    };
  }
}

export type ShelfAuditGenerationResult =
  | {
      ok: true;
      output: GroundedShelfAuditOutput;
      provider: string;
    }
  | {
      ok: false;
      code: 'schema_validation_failed' | 'model_unavailable' | 'model_error';
      error: string;
      rejectedIds?: string[];
    };

function buildMockShelfAuditResponse(input: {
  breakdown: OwnedShelfBreakdown;
  candidates: readonly CopilotRetrievedCandidate[];
}): string {
  const picks = input.candidates.slice(0, 3);
  const gaps = input.breakdown.wearContextGaps;
  const primaryGap =
    gaps[0] ?? input.breakdown.lightestWearContext ?? 'Commute / Heat';

  const gapHighlights: string[] = [];
  if (gaps.length > 0) {
    gapHighlights.push(`Zero Owned coverage for ${gaps.slice(0, 2).join(' and ')}.`);
  } else if (input.breakdown.lightestWearContext) {
    gapHighlights.push(
      `Lightest rotation slot is ${input.breakdown.lightestWearContext}.`,
    );
  }
  const topAccord = input.breakdown.dominantAccords[0];
  if (topAccord) {
    gapHighlights.push(
      `Your Owned Shelf leans ${topAccord.accord} (${topAccord.sharePct}% share).`,
    );
  }
  if (gapHighlights.length === 0) {
    gapHighlights.push('Balanced starter wardrobe with room for a contrasting climate role.');
  }

  const summary = `Audited ${input.breakdown.totalOwned} Owned ${input.breakdown.totalOwned === 1 ? 'Fragrance' : 'Fragrances'}. Selected ${picks.length} verified catalog ${picks.length === 1 ? 'addition' : 'additions'} targeting your ${primaryGap} gap.`;

  const recommendations = picks.map((candidate, idx) => {
    const f = candidate.fragrance;
    const gapLabel = gaps[idx] ?? primaryGap;
    const accords = f.accords.slice(0, 3).join(', ') || 'balanced accords';
    return {
      fragranceId: f.id,
      gapAddressed: `Fills ${gapLabel}`,
      reason: `${f.house.name} ${f.name} introduces ${accords} (${f.concentration}${f.priceTier ? `, ${f.priceTier}` : ''}) to balance your current Owned rotation.`,
      wearTip: `Great candidate for ${gapLabel} in Philippine humidity—try a 10ml decant or full bottle next.`,
    };
  });

  return JSON.stringify({
    summary,
    gapHighlights,
    recommendations,
  });
}

/**
 * Generates catalog-grounded Shelf Audit recommendations filling deterministic
 * Wear Context / olfactory gaps without ever including private Shelf Entry notes.
 */
export async function generateGroundedShelfAuditRecommendations(input: {
  ownedEntries: readonly PublicShelfEntry[];
  breakdown: OwnedShelfBreakdown;
  candidates: readonly CopilotRetrievedCandidate[];
}): Promise<ShelfAuditGenerationResult> {
  const ownedIds = input.ownedEntries.map((e) => e.fragrance.id);
  const allowedIds = input.candidates.map((c) => c.fragrance.id);
  const outputSchema = buildGroundedShelfAuditOutputSchema(allowedIds, ownedIds);

  const useMock = isTestAiMockEnabled();
  let model: Parameters<typeof generateText>[0]['model'];
  let providerLabel: string;

  if (useMock) {
    providerLabel = 'mock:v3';
    model = new MockLanguageModelV3({
      provider: 'fragaddict-mock',
      modelId: 'copilot-shelf-audit-mock-v3',
      doGenerate: async () => ({
        content: [
          {
            type: 'text',
            text: buildMockShelfAuditResponse(input),
          },
        ],
        finishReason: { unified: 'stop', raw: 'stop' },
        usage: {
          inputTokens: { total: 140, noCache: 140, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 110, text: 110, reasoning: 0 },
        },
        warnings: [],
      }),
    });
  } else {
    const resolved = resolveLiveLanguageModel();
    if (!resolved.ok) {
      return {
        ok: false,
        code: 'model_unavailable',
        error: resolved.error,
      };
    }
    model = resolved.model;
    providerLabel = resolved.provider;
  }

  // Strictly project ONLY public Owned Shelf metadata (never any private notes).
  const safeOwnedSummary = input.ownedEntries.map((entry) => ({
    fragranceId: entry.fragrance.id,
    house: entry.fragrance.house.name,
    originTier: entry.fragrance.house.originTier,
    name: entry.fragrance.name,
    concentration: entry.fragrance.concentration,
    bottleFormat: entry.bottleFormat,
    personalRating: entry.personalRating,
    accords: entry.fragrance.accords.slice(0, 4),
    inferredWearContexts: entry.fragrance.inferredWearContexts,
  }));

  const safeCandidates = input.candidates.map((c) => ({
    fragranceId: c.fragrance.id,
    house: c.fragrance.house.name,
    originTier: c.fragrance.house.originTier,
    name: c.fragrance.name,
    concentration: c.fragrance.concentration,
    priceTier: c.fragrance.priceTier,
    accords: c.fragrance.accords,
    inspiredBy: c.fragrance.inspiredTargetName,
    topWearContexts:
      c.topWearContexts.length > 0
        ? c.topWearContexts
        : c.fragrance.inferredWearContexts,
    reviewCount: c.reviewCount,
  }));

  const systemPrompt = [
    `You are ${BRAND.name} Copilot performing a Philippines-first Shelf Audit.`,
    'Analyze the Collector Owned Shelf and deterministic gaps, then recommend 1 to 3 non-owned fragrances strictly from the provided verified catalog candidates.',
    'NEVER invent a fragranceId or recommend a fragrance already on the Owned Shelf.',
    'Return ONLY valid JSON matching: { "summary": string, "gapHighlights": string[], "recommendations": [{ "fragranceId": string, "gapAddressed": string, "reason": string, "wearTip": string }] }.',
  ].join(' ');

  const userPrompt = JSON.stringify({
    totalOwned: input.breakdown.totalOwned,
    wearContextGaps: input.breakdown.wearContextGaps,
    lightestWearContext: input.breakdown.lightestWearContext,
    dominantAccords: input.breakdown.dominantAccords.slice(0, 5),
    formatCounts: input.breakdown.formatCounts,
    ownedShelf: safeOwnedSummary,
    candidates: safeCandidates,
  });

  try {
    if (useMock) {
      recordTestAiOutboundPayload('shelf_audit', systemPrompt, userPrompt);
    }

    const result = await generateText({
      model,
      system: systemPrompt,
      prompt: userPrompt,
      temperature: 0.2,
    });

    let rawParsed: unknown;
    try {
      rawParsed = extractJsonObject(result.text);
    } catch {
      return {
        ok: false,
        code: 'schema_validation_failed',
        error: 'Shelf Audit returned an invalid response format.',
      };
    }

    const validated = outputSchema.safeParse(rawParsed);
    if (!validated.success) {
      return {
        ok: false,
        code: 'schema_validation_failed',
        error: 'Shelf Audit output failed catalog grounding validation and was rejected.',
      };
    }

    return {
      ok: true,
      output: validated.data,
      provider: providerLabel,
    };
  } catch (error) {
    console.error('[copilot-model] Shelf Audit generation failed:', error);
    return {
      ok: false,
      code: 'model_error',
      error: 'Unable to run Shelf Audit right now. Please try again.',
    };
  }
}

export type WhatToWearGenerationResult =
  | {
      ok: true;
      output: GroundedWhatToWearOutput;
      provider: string;
    }
  | {
      ok: false;
      code: 'schema_validation_failed' | 'model_unavailable' | 'model_error';
      error: string;
      rejectedIds?: string[];
    };

function buildMockWhatToWearResponse(input: {
  wearContext: WearContext;
  weather: PhWeatherOption;
  note: string;
  ownedEntries: readonly PublicShelfEntry[];
}): string {
  if (input.note.includes(COPILOT_TEST_HALLUCINATE_SENTINEL)) {
    return JSON.stringify({
      summary: 'Attempted to recommend a fragrance not on the Collector Owned Shelf.',
      primaryPick: {
        fragranceId: '00000000-0000-4000-8000-00000000dead',
        reason: 'This fragrance is not owned by the Collector.',
        sprayGuide: 'Should be rejected by Zod.',
      },
      runnerUp: null,
    });
  }

  const scored = [...input.ownedEntries].sort((a, b) => {
    const aMatch = a.fragrance.inferredWearContexts.includes(input.wearContext) ? 1 : 0;
    const bMatch = b.fragrance.inferredWearContexts.includes(input.wearContext) ? 1 : 0;
    if (bMatch !== aMatch) return bMatch - aMatch;
    const ratingDiff = (b.personalRating ?? 0) - (a.personalRating ?? 0);
    if (ratingDiff !== 0) return ratingDiff;
    return a.displayOrder - b.displayOrder;
  });

  const primary = scored[0];
  const secondary = scored.length > 1 ? scored[1] : null;
  const primaryAccords = primary.fragrance.accords.slice(0, 3).join(', ') || 'balanced notes';

  const sprayGuide =
    input.weather === 'Hot & Humid'
      ? '2–3 light sprays (neck & back of neck) so it stays crisp in Manila heat.'
      : input.weather === 'Cold Aircon'
        ? '3–4 sprays; cold office aircon tames projection and extends skin life.'
        : '3–4 sprays on pulse points for steady projection.';

  return JSON.stringify({
    summary: `For ${input.wearContext} in ${input.weather} weather, reach for ${primary.fragrance.house.name} ${primary.fragrance.name} from your Owned Shelf.`,
    primaryPick: {
      fragranceId: primary.fragrance.id,
      reason: `Its ${primaryAccords} profile (${primary.fragrance.concentration}, ${primary.bottleFormat}) fits ${input.wearContext} under ${input.weather} Philippine conditions.`,
      sprayGuide,
    },
    runnerUp: secondary
      ? {
          fragranceId: secondary.fragrance.id,
          reason: `${secondary.fragrance.house.name} ${secondary.fragrance.name} (${secondary.bottleFormat}) is a solid backup from your Owned Shelf if you want a slightly different mood.`,
        }
      : null,
  });
}

/**
 * Generates a What to Wear Today recommendation constrained strictly to the
 * signed-in Collector's Owned Shelf via Zod ID validation, never sending private notes.
 */
export async function generateGroundedWhatToWearRecommendation(input: {
  wearContext: WearContext;
  weather: PhWeatherOption;
  note: string;
  ownedEntries: readonly PublicShelfEntry[];
}): Promise<WhatToWearGenerationResult> {
  const ownedIds = input.ownedEntries.map((e) => e.fragrance.id);
  const outputSchema = buildGroundedWhatToWearOutputSchema(ownedIds);

  const useMock = isTestAiMockEnabled();
  let model: Parameters<typeof generateText>[0]['model'];
  let providerLabel: string;

  if (useMock) {
    providerLabel = 'mock:v3';
    model = new MockLanguageModelV3({
      provider: 'fragaddict-mock',
      modelId: 'copilot-what-to-wear-mock-v3',
      doGenerate: async () => ({
        content: [
          {
            type: 'text',
            text: buildMockWhatToWearResponse(input),
          },
        ],
        finishReason: { unified: 'stop', raw: 'stop' },
        usage: {
          inputTokens: { total: 110, noCache: 110, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 85, text: 85, reasoning: 0 },
        },
        warnings: [],
      }),
    });
  } else {
    const resolved = resolveLiveLanguageModel();
    if (!resolved.ok) {
      return {
        ok: false,
        code: 'model_unavailable',
        error: resolved.error,
      };
    }
    model = resolved.model;
    providerLabel = resolved.provider;
  }

  // Strictly project ONLY public Owned Shelf metadata (never any private notes).
  const safeOwnedShelf = input.ownedEntries.map((entry) => ({
    fragranceId: entry.fragrance.id,
    house: entry.fragrance.house.name,
    name: entry.fragrance.name,
    concentration: entry.fragrance.concentration,
    bottleFormat: entry.bottleFormat,
    personalRating: entry.personalRating,
    accords: entry.fragrance.accords.slice(0, 4),
    notes: entry.fragrance.notes,
    inferredWearContexts: entry.fragrance.inferredWearContexts,
  }));

  const systemPrompt = [
    `You are ${BRAND.name} Copilot helping a Collector pick What to Wear Today strictly from their Owned Shelf.`,
    'You MUST choose primaryPick.fragranceId (and optional runnerUp.fragranceId) ONLY from the provided ownedShelf list.',
    'NEVER recommend a fragrance outside ownedShelf.',
    'Return ONLY valid JSON matching: { "summary": string, "primaryPick": { "fragranceId": string, "reason": string, "sprayGuide": string }, "runnerUp": { "fragranceId": string, "reason": string } | null }.',
  ].join(' ');

  const userPrompt = JSON.stringify({
    wearContext: input.wearContext,
    weather: input.weather,
    collectorNote: input.note || null,
    ownedShelf: safeOwnedShelf,
  });

  try {
    if (useMock) {
      recordTestAiOutboundPayload('what_to_wear', systemPrompt, userPrompt);
    }

    const result = await generateText({
      model,
      system: systemPrompt,
      prompt: userPrompt,
      temperature: 0.2,
    });

    let rawParsed: unknown;
    try {
      rawParsed = extractJsonObject(result.text);
    } catch {
      return {
        ok: false,
        code: 'schema_validation_failed',
        error: 'What to Wear Today returned an invalid response format.',
      };
    }

    const validated = outputSchema.safeParse(rawParsed);
    if (!validated.success) {
      const ownedSet = new Set(ownedIds);
      const rawObj =
        rawParsed && typeof rawParsed === 'object'
          ? (rawParsed as {
              primaryPick?: { fragranceId?: unknown };
              runnerUp?: { fragranceId?: unknown } | null;
            })
          : {};
      const rejectedIds = [
        typeof rawObj.primaryPick?.fragranceId === 'string'
          ? rawObj.primaryPick.fragranceId
          : '',
        typeof rawObj.runnerUp?.fragranceId === 'string'
          ? rawObj.runnerUp.fragranceId
          : '',
      ].filter((id) => id.length > 0 && !ownedSet.has(id));

      return {
        ok: false,
        code: 'schema_validation_failed',
        error:
          'Copilot recommended a fragrance outside your Owned Shelf and it was rejected.',
        rejectedIds,
      };
    }

    return {
      ok: true,
      output: validated.data,
      provider: providerLabel,
    };
  } catch (error) {
    console.error('[copilot-model] What to Wear generation failed:', error);
    return {
      ok: false,
      code: 'model_error',
      error: 'Unable to pick What to Wear Today right now. Please try again.',
    };
  }
}
