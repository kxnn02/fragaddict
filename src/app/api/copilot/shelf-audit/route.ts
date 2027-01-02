import { NextResponse } from 'next/server';
import {
  computeOwnedShelfHash,
  consumeCollectorCopilotQuota,
  findShelfAuditGapCandidates,
  getCachedShelfAudit,
  getCollectorCopilotQuota,
  getCollectorOwnedShelfForCopilot,
  hydratePublishedSpecimensByIds,
  saveCachedShelfAudit,
} from '@/db/queries/copilot';
import { computeOwnedShelfBreakdown } from '@/domain/shelf';
import { generateGroundedShelfAuditRecommendations } from '@/lib/ai/copilot-model';
import {
  copilotQuotaExceededResponse,
  handleCopilotGenerationFailure,
} from '@/lib/copilot-api';
import {
  PRIVATE_SHELF_HEADERS,
  requireAuthenticatedCollector,
} from '@/lib/shelf-api';

export async function POST(request: Request) {
  const auth = await requireAuthenticatedCollector(request, {
    unauthenticated: 'Sign in to run a Collection Audit.',
    needsOnboarding: 'Claim your @handle first to run a Collection Audit.',
  });
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const [ownedEntries, currentQuota] = await Promise.all([
      getCollectorOwnedShelfForCopilot(auth.collector.id),
      getCollectorCopilotQuota(auth.collector.id),
    ]);

    const breakdown = computeOwnedShelfBreakdown(ownedEntries);
    const shelfHash = computeOwnedShelfHash(ownedEntries);

    if (ownedEntries.length === 0) {
      return NextResponse.json(
        {
          kind: 'empty_shelf' as const,
          cached: false,
          shelfHash,
          breakdown,
          quota: currentQuota,
          message:
            'Add at least one owned fragrance to your collection so Guide can audit your rotation gaps.',
        },
        { status: 200, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    // Check shelfHash cache BEFORE checking/consuming daily quota (#27).
    const cachedPayload = await getCachedShelfAudit(auth.collector.id, shelfHash);
    if (cachedPayload) {
      const specimenById = await hydratePublishedSpecimensByIds(
        cachedPayload.recommendations.map((r) => r.fragranceId),
      );
      const hydrated = cachedPayload.recommendations
        .map((rec) => {
          const fragrance = specimenById.get(rec.fragranceId);
          if (!fragrance) return null;
          return {
            fragrance,
            gapAddressed: rec.gapAddressed,
            reason: rec.reason,
            wearTip: rec.wearTip,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      if (hydrated.length > 0) {
        return NextResponse.json(
          {
            kind: 'grounded' as const,
            cached: true,
            shelfHash,
            breakdown,
            summary: cachedPayload.summary,
            gapHighlights: cachedPayload.gapHighlights,
            recommendations: hydrated,
            quota: currentQuota,
            provider: cachedPayload.provider,
          },
          { status: 200, headers: PRIVATE_SHELF_HEADERS },
        );
      }
    }

    if (currentQuota.remaining <= 0) {
      return copilotQuotaExceededResponse(currentQuota);
    }

    const { candidates } = await findShelfAuditGapCandidates(
      ownedEntries,
      breakdown,
    );

    if (candidates.length === 0) {
      return NextResponse.json(
        {
          kind: 'catalog_complete' as const,
          cached: false,
          shelfHash,
          breakdown,
          quota: currentQuota,
          message:
            'You already own every fragrance in the current catalog — check back as more PH and global bottles are added.',
        },
        { status: 200, headers: PRIVATE_SHELF_HEADERS },
      );
    }

    const reservation = await consumeCollectorCopilotQuota(
      auth.collector.id,
      'shelf_audit',
    );
    if (!reservation.allowed) {
      return copilotQuotaExceededResponse(reservation.quota);
    }

    const generation = await generateGroundedShelfAuditRecommendations({
      ownedEntries,
      breakdown,
      candidates,
    });

    if (!generation.ok) {
      return handleCopilotGenerationFailure({
        eventId: reservation.eventId,
        generation,
        quota: reservation.quota,
      });
    }

    const cachePayload = {
      summary: generation.output.summary,
      gapHighlights: generation.output.gapHighlights,
      recommendations: generation.output.recommendations,
      provider: generation.provider,
    };

    await saveCachedShelfAudit(auth.collector.id, shelfHash, cachePayload);

    const candidateById = new Map(
      candidates.map((c) => [c.fragrance.id, c.fragrance]),
    );
    const hydrated = generation.output.recommendations
      .map((rec) => {
        const fragrance = candidateById.get(rec.fragranceId);
        if (!fragrance) return null;
        return {
          fragrance,
          gapAddressed: rec.gapAddressed,
          reason: rec.reason,
          wearTip: rec.wearTip,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return NextResponse.json(
      {
        kind: 'grounded' as const,
        cached: false,
        shelfHash,
        breakdown,
        summary: generation.output.summary,
        gapHighlights: generation.output.gapHighlights,
        recommendations: hydrated,
        quota: reservation.quota,
        provider: generation.provider,
      },
      { status: 200, headers: PRIVATE_SHELF_HEADERS },
    );
  } catch (error) {
    console.error('[POST /api/copilot/shelf-audit] Failed:', error);
    return NextResponse.json(
      { error: 'Unable to run Collection Audit right now. Try again in a moment.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
