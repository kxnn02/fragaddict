import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { embed, generateText } from 'ai';
import { MockEmbeddingModelV3, MockLanguageModelV3 } from 'ai/test';
import type { DiscoverSpecimen } from '@/db/queries/catalog';
import type { LongevityBand, PriceTier, ProjectionBand, WearContext } from '@/domain/catalog';
import {
  COPILOT_EMBEDDING_DIMENSIONS,
  COPILOT_TEST_HALLUCINATE_SENTINEL,
  buildGroundedVibeDupeOutputSchema,
  embedTextDeterministic768,
  isTestAiMockEnabled,
  type CopilotFinderMode,
  type GroundedVibeDupeOutput,
  type HybridRetrievalMetrics,
} from '@/domain/copilot';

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

function shouldUseDeterministicEmbedder(): boolean {
  if (isTestAiMockEnabled()) {
    return true;
  }
  return !process.env.OPENAI_API_KEY && process.env.VERCEL_ENV !== 'production';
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

  const summary = `Found ${picks.length} verified ${modeLabel}${contextClause}${priceClause} grounded in FragAddict's published catalog and Philippine community wear signals.`;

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
    'You are FragAddict Copilot, a Philippines-first fragrance curator.',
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
