import { NextResponse } from 'next/server';
import {
  consumeCollectorCopilotQuota,
  getCollectorCopilotQuota,
  getCollectorOwnedShelfForCopilot,
  updateCopilotUsageEventStatus,
} from '@/db/queries/copilot';
import { WhatToWearRequestSchema } from '@/domain/copilot';
import { generateGroundedWhatToWearRecommendation } from '@/lib/ai/copilot-model';
import {
  copilotQuotaExceededResponse,
  handleCopilotGenerationFailure,
  parseCopilotRequestBody,
} from '@/lib/copilot-api';
import {
  PRIVATE_SHELF_HEADERS,
  requireAuthenticatedCollector,
} from '@/lib/shelf-api';

export async function POST(request: Request) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Please sign in to use What to Wear Today.',
    needsOnboarding: 'Claim your @handle first to use What to Wear Today.',
  });
  if (!auth.ok) {
    return auth.response;
  }

  const parsed = await parseCopilotRequestBody(
    request,
    WhatToWearRequestSchema,
    'Invalid What to Wear request.',
  );
  if (!parsed.ok) {
    return parsed.response;
  }

  try {
    const [ownedEntries, currentQuota] = await Promise.all([
      getCollectorOwnedShelfForCopilot(auth.collector.id),
      getCollectorCopilotQuota(auth.collector.id),
    ]);

    if (ownedEntries.length === 0) {
      return NextResponse.json(
        {
          kind: 'empty_shelf' as const,
          quota: currentQuota,
          message:
            'Your Owned Shelf is empty. Add at least one Owned Fragrance first so Copilot can pick strictly from bottles you actually own.',
        },
        { status: 200, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    if (currentQuota.remaining <= 0) {
      return copilotQuotaExceededResponse(currentQuota);
    }

    const reservation = await consumeCollectorCopilotQuota(
      auth.collector.id,
      'what_to_wear',
    );
    if (!reservation.allowed) {
      return copilotQuotaExceededResponse(reservation.quota);
    }

    const generation = await generateGroundedWhatToWearRecommendation({
      wearContext: parsed.data.wearContext,
      weather: parsed.data.weather,
      note: parsed.data.note,
      ownedEntries,
    });

    if (!generation.ok) {
      return handleCopilotGenerationFailure({
        eventId: reservation.eventId,
        generation,
        quota: reservation.quota,
        includeRejectedIds: true,
      });
    }

    const ownedByFragranceId = new Map(
      ownedEntries.map((entry) => [entry.fragrance.id, entry]),
    );

    const primaryEntry = ownedByFragranceId.get(
      generation.output.primaryPick.fragranceId,
    );
    if (!primaryEntry) {
      await updateCopilotUsageEventStatus(reservation.eventId, 'rejected');
      return NextResponse.json(
        {
          code: 'grounding_validation_failed',
          error:
            'Copilot recommended a fragrance outside your Owned Shelf and it was rejected.',
          quota: reservation.quota,
        },
        { status: 422, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    const runnerUpEntry = generation.output.runnerUp
      ? ownedByFragranceId.get(generation.output.runnerUp.fragranceId) ?? null
      : null;

    return NextResponse.json(
      {
        kind: 'grounded' as const,
        summary: generation.output.summary,
        primaryPick: {
          entry: primaryEntry,
          reason: generation.output.primaryPick.reason,
          sprayGuide: generation.output.primaryPick.sprayGuide,
        },
        runnerUp:
          runnerUpEntry && generation.output.runnerUp
            ? {
                entry: runnerUpEntry,
                reason: generation.output.runnerUp.reason,
              }
            : null,
        quota: reservation.quota,
        provider: generation.provider,
      },
      { status: 200, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (error) {
    console.error('[POST /api/copilot/what-to-wear] Failed:', error);
    return NextResponse.json(
      { error: 'Unable to pick What to Wear Today right now. Please try again.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
