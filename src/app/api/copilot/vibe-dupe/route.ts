import { NextResponse } from 'next/server';
import {
  consumeCollectorCopilotQuota,
  getCollectorCopilotQuota,
  hybridSearchPublishedFragrances,
  updateCopilotUsageEventStatus,
} from '@/db/queries/copilot';
import {
  VibeDupeRequestSchema,
  buildRecRequestBridgeHref,
} from '@/domain/copilot';
import { generateGroundedVibeDupeRecommendations } from '@/lib/ai/copilot-model';
import {
  PRIVATE_SHELF_HEADERS,
  requireAuthenticatedCollector,
} from '@/lib/shelf-api';

export async function GET(request: Request) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Please sign in to view your Copilot quota.',
    needsOnboarding: 'Claim your @handle first to use Copilot.',
  });
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const quota = await getCollectorCopilotQuota(auth.collector.id);
    return NextResponse.json({ quota }, { headers: PRIVATE_SHELF_HEADERS });
  } catch (error) {
    console.error('[GET /api/copilot/vibe-dupe] Failed to read quota:', error);
    return NextResponse.json(
      { error: 'Unable to load Copilot quota right now.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Please sign in to use Copilot.',
    needsOnboarding: 'Claim your @handle first to use Copilot.',
  });
  if (!auth.ok) {
    return auth.response;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  const parsed = VibeDupeRequestSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      {
        field: typeof issue?.path[0] === 'string' ? issue.path[0] : undefined,
        error: issue?.message ?? 'Invalid Copilot request.',
      },
      { status: 400, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  const { prompt, mode, wearContext, priceTier } = parsed.data;
  const recRequestHref = buildRecRequestBridgeHref({
    prompt,
    wearContext: wearContext ?? null,
    priceTier: priceTier ?? null,
  });

  try {
    const currentQuota = await getCollectorCopilotQuota(auth.collector.id);
    if (currentQuota.remaining <= 0) {
      return NextResponse.json(
        {
          code: 'quota_exceeded',
          error:
            'Daily limit reached (5/5 Copilot calls used today). Your quota resets at midnight (Asia/Manila).',
          quota: currentQuota,
          recRequestHref,
        },
        { status: 429, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    const retrieval = await hybridSearchPublishedFragrances({
      prompt,
      mode,
      wearContext: wearContext ?? null,
      priceTier: priceTier ?? null,
      limit: 6,
    });

    if (retrieval.isSparse || retrieval.candidates.length === 0) {
      return NextResponse.json(
        {
          kind: 'sparse' as const,
          summary:
            'No strong matches found in the published catalog for this exact request. Rather than guessing uncataloged bottles, post a human Rec Request so FragCom PH collectors can weigh in.',
          recommendations: [],
          recRequestHref,
          quota: currentQuota,
          retrievalMeta: {
            totalPublishedIndexed: retrieval.totalPublishedIndexed,
            candidateCount: retrieval.candidates.length,
          },
        },
        { status: 200, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    const reservation = await consumeCollectorCopilotQuota(
      auth.collector.id,
      'vibe_dupe_finder',
    );
    if (!reservation.allowed) {
      return NextResponse.json(
        {
          code: 'quota_exceeded',
          error:
            'Daily limit reached (5/5 Copilot calls used today). Your quota resets at midnight (Asia/Manila).',
          quota: reservation.quota,
          recRequestHref,
        },
        { status: 429, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    const generation = await generateGroundedVibeDupeRecommendations({
      prompt,
      mode,
      wearContext: wearContext ?? null,
      priceTier: priceTier ?? null,
      candidates: retrieval.candidates,
    });

    if (!generation.ok) {
      if (generation.code === 'schema_validation_failed') {
        await updateCopilotUsageEventStatus(reservation.eventId, 'rejected');
        return NextResponse.json(
          {
            code: 'grounding_validation_failed',
            error: generation.error,
            rejectedIds: generation.rejectedIds ?? [],
            recRequestHref,
            quota: reservation.quota,
          },
          { status: 422, headers: PRIVATE_SHELF_HEADERS },
        );
      }

      return NextResponse.json(
        {
          code: generation.code,
          error: generation.error,
          recRequestHref,
          quota: reservation.quota,
        },
        {
          status: generation.code === 'model_unavailable' ? 503 : 500,
          headers: PRIVATE_SHELF_HEADERS,
        },
      );
    }

    const candidateById = new Map(
      retrieval.candidates.map((c) => [c.fragrance.id, c]),
    );

    const hydratedRecommendations = generation.output.recommendations
      .map((rec) => {
        const candidate = candidateById.get(rec.fragranceId);
        if (!candidate) return null;
        return {
          fragrance: candidate.fragrance,
          matchLabel: rec.matchLabel,
          reason: rec.reason,
          wearTip: rec.wearTip,
          reviewCount: candidate.reviewCount,
          avgRating: candidate.avgRating,
          topWearContexts: candidate.topWearContexts,
          topLongevity: candidate.topLongevity,
          topProjection: candidate.topProjection,
          metrics: candidate.metrics,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return NextResponse.json(
      {
        kind: 'grounded' as const,
        summary: generation.output.summary,
        recommendations: hydratedRecommendations,
        recRequestHref,
        quota: reservation.quota,
        retrievalMeta: {
          totalPublishedIndexed: retrieval.totalPublishedIndexed,
          candidateCount: retrieval.candidates.length,
          provider: generation.provider,
        },
      },
      { status: 200, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (error) {
    console.error('[POST /api/copilot/vibe-dupe] Failed:', error);
    return NextResponse.json(
      { error: 'Unable to run Copilot right now. Please try again.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
