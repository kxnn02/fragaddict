import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { embedMany, generateText } from 'ai';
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
  type WearTodayPlanOption,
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

export const COPILOT_GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite';
export const COPILOT_GEMINI_DEFAULT_EMBEDDING_MODEL = 'gemini-embedding-2';
export const COPILOT_MAX_OUTPUT_TOKENS = 900;
export const COPILOT_EMBEDDING_BATCH_SIZE = 50;
const COPILOT_EMBEDDING_BATCH_DELAY_MS = 1_200;

export const COPILOT_GEMINI_FREE_TIER_MODELS: ReadonlySet<string> = new Set([
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
]);

export const COPILOT_GEMINI_FREE_EMBEDDING_MODELS: ReadonlySet<string> = new Set([
  'gemini-embedding-2',
  'gemini-embedding-001',
]);

export type CopilotEmbeddingProvider = 'google' | 'openai';

export function resolveEmbeddingProvider(
  env: Record<string, string | undefined> = process.env,
): CopilotEmbeddingProvider | null {
  const explicit = (env.COPILOT_EMBEDDING_PROVIDER || '').trim().toLowerCase();
  if (explicit === 'google') {
    return env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ? 'google' : null;
  }
  if (explicit === 'openai') {
    return env.OPENAI_API_KEY?.trim() ? 'openai' : null;
  }

  const aiProvider = (env.COPILOT_AI_PROVIDER || '').trim().toLowerCase();
  if (aiProvider === 'google' && env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()) {
    return 'google';
  }
  if (env.OPENAI_API_KEY?.trim()) {
    return 'openai';
  }
  if (env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()) {
    return 'google';
  }
  return null;
}

export function shouldUseDeterministicEmbedder(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (isTestAiMockEnabled(env)) {
    return true;
  }
  return resolveEmbeddingProvider(env) === null && !isDeployedAppEnv(env);
}

export function getActiveEmbeddingModelId(
  env: Record<string, string | undefined> = process.env,
): string {
  if (shouldUseDeterministicEmbedder(env)) {
    return 'deterministic-768';
  }
  const provider = resolveEmbeddingProvider(env);
  if (provider === 'google') {
    const modelId =
      (env.COPILOT_GEMINI_EMBEDDING_MODEL || '').trim() ||
      COPILOT_GEMINI_DEFAULT_EMBEDDING_MODEL;
    return `google:${modelId}:${COPILOT_EMBEDDING_DIMENSIONS}`;
  }
  return `openai:text-embedding-3-small:${COPILOT_EMBEDDING_DIMENSIONS}`;
}

function resolveValidatedGeminiEmbeddingModel(
  env: Record<string, string | undefined>,
): string {
  const modelId =
    (env.COPILOT_GEMINI_EMBEDDING_MODEL || '').trim() ||
    COPILOT_GEMINI_DEFAULT_EMBEDDING_MODEL;
  const allowPaid = (env.COPILOT_ALLOW_PAID_GEMINI_MODELS || '').trim() === '1';
  if (!allowPaid && !COPILOT_GEMINI_FREE_EMBEDDING_MODELS.has(modelId)) {
    throw new Error(
      `Gemini embedding model "${modelId}" is blocked by the free-tier safety guard. Use one of: ${Array.from(COPILOT_GEMINI_FREE_EMBEDDING_MODELS).join(', ')}.`,
    );
  }
  return modelId;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Batch-generates 768-dim embedding vectors via Vercel AI SDK.
 * Uses MockEmbeddingModelV3 + deterministic feature-hashing when the test seam is
 * active ($0 spend), Google Gemini gemini-embedding-2 (outputDimensionality: 768)
 * on the $0 free tier, or OpenAI text-embedding-3-small (dimensions: 768).
 */
export async function embedCopilotTexts(
  texts: readonly string[],
  options: {
    batchSize?: number;
    batchDelayMs?: number;
    env?: Record<string, string | undefined>;
  } = {},
): Promise<number[][]> {
  if (texts.length === 0) {
    return [];
  }

  const env = options.env ?? process.env;

  if (shouldUseDeterministicEmbedder(env)) {
    const mockEmbeddingModel = new MockEmbeddingModelV3({
      provider: 'fragaddict-mock',
      modelId: 'deterministic-768',
      doEmbed: async ({ values }) => ({
        embeddings: values.map((value) => embedTextDeterministic768(value)),
        warnings: [],
      }),
    });

    const { embeddings } = await embedMany({
      model: mockEmbeddingModel,
      values: [...texts],
    });
    return embeddings;
  }

  const provider = resolveEmbeddingProvider(env);
  if (!provider) {
    throw new Error(
      'Live pgvector embeddings require GOOGLE_GENERATIVE_AI_API_KEY (free tier) or OPENAI_API_KEY.',
    );
  }

  const batchSize = Math.max(1, options.batchSize ?? COPILOT_EMBEDDING_BATCH_SIZE);
  const batchDelayMs =
    options.batchDelayMs ?? (provider === 'google' ? COPILOT_EMBEDDING_BATCH_DELAY_MS : 0);

  const allEmbeddings: number[][] = [];

  for (let start = 0; start < texts.length; start += batchSize) {
    if (start > 0 && batchDelayMs > 0) {
      await sleep(batchDelayMs);
    }

    const chunk = texts.slice(start, start + batchSize);
    let embeddings: number[][];

    if (provider === 'google') {
      const apiKey = env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
      if (!apiKey) {
        throw new Error('GOOGLE_GENERATIVE_AI_API_KEY is required for Google Gemini embeddings.');
      }
      const modelId = resolveValidatedGeminiEmbeddingModel(env);
      const google = createGoogleGenerativeAI({ apiKey });
      const result = await embedMany({
        model: google.textEmbeddingModel(modelId),
        values: chunk,
        maxRetries: 1,
        providerOptions: {
          google: {
            outputDimensionality: COPILOT_EMBEDDING_DIMENSIONS,
          },
        },
      });
      embeddings = result.embeddings;
    } else {
      const apiKey = env.OPENAI_API_KEY?.trim();
      if (!apiKey) {
        throw new Error('OPENAI_API_KEY is required for OpenAI embeddings.');
      }
      const openai = createOpenAI({ apiKey });
      const result = await embedMany({
        model: openai.embedding('text-embedding-3-small'),
        values: chunk,
        maxRetries: 1,
        providerOptions: {
          openai: {
            dimensions: COPILOT_EMBEDDING_DIMENSIONS,
          },
        },
      });
      embeddings = result.embeddings;
    }

    for (const embedding of embeddings) {
      if (embedding.length !== COPILOT_EMBEDDING_DIMENSIONS) {
        throw new Error(
          `Unexpected embedding length ${embedding.length}; expected ${COPILOT_EMBEDDING_DIMENSIONS}.`,
        );
      }
      allEmbeddings.push(embedding);
    }
  }

  return allEmbeddings;
}

/**
 * Generates a single 768-dim embedding vector via Vercel AI SDK.
 */
export async function embedCopilotText(text: string): Promise<number[]> {
  const [embedding] = await embedCopilotTexts([text], { batchDelayMs: 0 });
  if (!embedding) {
    throw new Error('Embedding provider returned an empty result.');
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
      'Everyday';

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

function resolveGoogleModel(
  env: Record<string, string | undefined>,
):
  | {
      ok: true;
      model: Parameters<typeof generateText>[0]['model'];
      provider: string;
    }
  | {
      ok: false;
      error: string;
    } {
  const apiKey = env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      error: 'GOOGLE_GENERATIVE_AI_API_KEY is required when COPILOT_AI_PROVIDER=google.',
    };
  }
  const modelId =
    (env.COPILOT_GEMINI_MODEL || '').trim() || COPILOT_GEMINI_DEFAULT_MODEL;
  const allowPaid = (env.COPILOT_ALLOW_PAID_GEMINI_MODELS || '').trim() === '1';
  if (!allowPaid && !COPILOT_GEMINI_FREE_TIER_MODELS.has(modelId)) {
    return {
      ok: false,
      error: `Gemini model "${modelId}" is blocked by the free-tier safety guard. Use one of: ${Array.from(COPILOT_GEMINI_FREE_TIER_MODELS).join(', ')}.`,
    };
  }
  const google = createGoogleGenerativeAI({ apiKey });
  return {
    ok: true,
    model: google(modelId),
    provider: `google:${modelId}`,
  };
}

export function resolveLiveLanguageModel(
  env: Record<string, string | undefined> = process.env,
):
  | {
      ok: true;
      model: Parameters<typeof generateText>[0]['model'];
      provider: string;
    }
  | {
      ok: false;
      error: string;
    } {
  const preferred = (env.COPILOT_AI_PROVIDER || '').trim().toLowerCase();

  if (preferred === 'google') {
    return resolveGoogleModel(env);
  }

  if (preferred === 'anthropic') {
    const apiKey = env.ANTHROPIC_API_KEY?.trim();
    if (!apiKey) {
      return {
        ok: false,
        error: 'ANTHROPIC_API_KEY is required when COPILOT_AI_PROVIDER=anthropic.',
      };
    }
    const anthropic = createAnthropic({ apiKey });
    const modelId = env.COPILOT_ANTHROPIC_MODEL || 'claude-haiku-4-5';
    return {
      ok: true,
      model: anthropic(modelId),
      provider: `anthropic:${modelId}`,
    };
  }

  if (preferred === 'openai') {
    const apiKey = env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      return {
        ok: false,
        error: 'OPENAI_API_KEY is required when COPILOT_AI_PROVIDER=openai.',
      };
    }
    const openai = createOpenAI({ apiKey });
    const modelId = env.COPILOT_OPENAI_MODEL || 'gpt-4.1-mini';
    return {
      ok: true,
      model: openai(modelId),
      provider: `openai:${modelId}`,
    };
  }

  if (env.ANTHROPIC_API_KEY?.trim()) {
    const anthropic = createAnthropic({ apiKey: env.ANTHROPIC_API_KEY.trim() });
    const modelId = env.COPILOT_ANTHROPIC_MODEL || 'claude-haiku-4-5';
    return {
      ok: true,
      model: anthropic(modelId),
      provider: `anthropic:${modelId}`,
    };
  }

  if (env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()) {
    return resolveGoogleModel(env);
  }

  if (env.OPENAI_API_KEY?.trim()) {
    const openai = createOpenAI({ apiKey: env.OPENAI_API_KEY.trim() });
    const modelId = env.COPILOT_OPENAI_MODEL || 'gpt-4.1-mini';
    return {
      ok: true,
      model: openai(modelId),
      provider: `openai:${modelId}`,
    };
  }

  return {
    ok: false,
    error:
      'Live Guide provider is not configured (set GOOGLE_GENERATIVE_AI_API_KEY, ANTHROPIC_API_KEY, or OPENAI_API_KEY).',
  };
}

function classifyUpstreamModelError(
  error: unknown,
  fallbackMessage: string,
): { code: 'model_unavailable' | 'model_error'; error: string } {
  const statusCode =
    typeof error === 'object' && error !== null && 'statusCode' in error
      ? Number((error as { statusCode?: unknown }).statusCode)
      : NaN;
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (
    statusCode === 429 ||
    statusCode === 503 ||
    /429|503|RESOURCE_EXHAUSTED|UNAVAILABLE|rate.?limit/i.test(message)
  ) {
    return {
      code: 'model_unavailable',
      error: 'Guide is temporarily busy right now. Try again in a moment.',
    };
  }
  return {
    code: 'model_error',
    error: fallbackMessage,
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
      maxOutputTokens: COPILOT_MAX_OUTPUT_TOKENS,
      maxRetries: 1,
    });

    let rawParsed: unknown;
    try {
      rawParsed = extractJsonObject(result.text);
    } catch {
      return {
        ok: false,
        code: 'schema_validation_failed',
        error: 'Guide returned an invalid response format. No unverified bottles were shown.',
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
          'Guide output failed catalog grounding validation and was rejected to prevent unverified bottles.',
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
      ...classifyUpstreamModelError(
        error,
        'Unable to generate Guide recommendations right now. Try again in a moment.',
      ),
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
    gaps[0] ?? input.breakdown.lightestWearContext ?? 'Hot & Humid';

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
      `Your owned collection leans ${topAccord.accord} (${topAccord.sharePct}% share).`,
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
      maxOutputTokens: COPILOT_MAX_OUTPUT_TOKENS,
      maxRetries: 1,
    });

    let rawParsed: unknown;
    try {
      rawParsed = extractJsonObject(result.text);
    } catch {
      return {
        ok: false,
        code: 'schema_validation_failed',
        error: 'Collection Audit returned an invalid response format.',
      };
    }

    const validated = outputSchema.safeParse(rawParsed);
    if (!validated.success) {
      return {
        ok: false,
        code: 'schema_validation_failed',
        error: 'Collection Audit output failed catalog grounding validation and was rejected.',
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
      ...classifyUpstreamModelError(
        error,
        'Unable to run Collection Audit right now. Try again in a moment.',
      ),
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

const PLAN_TARGET_CONTEXTS: Record<WearTodayPlanOption, readonly WearContext[]> = {
  Commute: ['Hot & Humid', 'Everyday'],
  'Work / School': ['Office & Aircon', 'Everyday'],
  Casual: ['Everyday', 'Hot & Humid'],
  'Date / Night Out': ['Date & Night'],
  Formal: ['Date & Night', 'Office & Aircon'],
};

const WEATHER_TARGET_CONTEXT: Record<PhWeatherOption, WearContext> = {
  'Hot & Humid': 'Hot & Humid',
  Breezy: 'Everyday',
  Rainy: 'Rainy Days',
  'Cool / Aircon': 'Office & Aircon',
};

function buildMockWhatToWearResponse(input: {
  weather: PhWeatherOption;
  plan: WearTodayPlanOption;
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

  const targetContexts = new Set<WearContext>([
    WEATHER_TARGET_CONTEXT[input.weather],
    ...PLAN_TARGET_CONTEXTS[input.plan],
  ]);

  const scored = [...input.ownedEntries].sort((a, b) => {
    const aMatches = a.fragrance.inferredWearContexts.filter((ctx) =>
      targetContexts.has(ctx),
    ).length;
    const bMatches = b.fragrance.inferredWearContexts.filter((ctx) =>
      targetContexts.has(ctx),
    ).length;
    if (bMatches !== aMatches) return bMatches - aMatches;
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
      : input.weather === 'Cool / Aircon'
        ? '3–4 sprays; cool indoor aircon tames projection and extends skin life.'
        : '3–4 sprays on pulse points for steady projection.';

  return JSON.stringify({
    summary: `For ${input.plan} in ${input.weather} weather, reach for ${primary.fragrance.house.name} ${primary.fragrance.name} from your Owned Collection.`,
    primaryPick: {
      fragranceId: primary.fragrance.id,
      reason: `Its ${primaryAccords} profile (${primary.fragrance.concentration}, ${primary.bottleFormat}) fits ${input.plan} under ${input.weather} Philippine conditions.`,
      sprayGuide,
    },
    runnerUp: secondary
      ? {
          fragranceId: secondary.fragrance.id,
          reason: `${secondary.fragrance.house.name} ${secondary.fragrance.name} (${secondary.bottleFormat}) is a solid backup from your Owned Collection if you want a slightly different mood.`,
        }
      : null,
  });
}

/**
 * Generates a Wear Today recommendation constrained strictly to the
 * signed-in Collector's Owned Collection via Zod ID validation, never sending private notes.
 */
export async function generateGroundedWhatToWearRecommendation(input: {
  weather: PhWeatherOption;
  plan: WearTodayPlanOption;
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
    weather: input.weather,
    plan: input.plan,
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
      maxOutputTokens: COPILOT_MAX_OUTPUT_TOKENS,
      maxRetries: 1,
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
          'Guide recommended a fragrance outside your owned collection and it was rejected.',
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
      ...classifyUpstreamModelError(
        error,
        'Unable to pick What to Wear Today right now. Try again in a moment.',
      ),
    };
  }
}
