import { NextResponse } from 'next/server';
import type { z } from 'zod';
import { updateCopilotUsageEventStatus } from '@/db/queries/copilot';
import type { CopilotQuotaSnapshot } from '@/domain/copilot';
import { PRIVATE_SHELF_HEADERS } from '@/lib/shelf-api';

export const COPILOT_QUOTA_EXCEEDED_MESSAGE =
  'Daily limit reached (5/5 daily Guide searches used today). Your quota resets at midnight (Asia/Manila).';

export function copilotQuotaExceededResponse(
  quota: CopilotQuotaSnapshot,
  extra?: Record<string, unknown>,
): NextResponse {
  return NextResponse.json(
    {
      code: 'quota_exceeded',
      error: COPILOT_QUOTA_EXCEEDED_MESSAGE,
      quota,
      ...extra,
    },
    { status: 429, headers: PRIVATE_SHELF_HEADERS },
  );
}

export async function parseCopilotRequestBody<T>(
  request: Request,
  schema: z.ZodType<T>,
  fallbackError: string,
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Invalid JSON request body.' },
        { status: 400, headers: PRIVATE_SHELF_HEADERS },
      ),
    };
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      response: NextResponse.json(
        {
          field: typeof issue?.path[0] === 'string' ? issue.path[0] : undefined,
          error: issue?.message ?? fallbackError,
        },
        { status: 400, headers: PRIVATE_SHELF_HEADERS },
      ),
    };
  }

  return { ok: true, data: parsed.data };
}

export async function handleCopilotGenerationFailure(options: {
  eventId: string;
  generation: {
    code: 'model_unavailable' | 'schema_validation_failed' | 'model_error';
    error: string;
    rejectedIds?: string[];
  };
  quota: CopilotQuotaSnapshot;
  includeRejectedIds?: boolean;
  extra?: Record<string, unknown>;
}): Promise<NextResponse> {
  const { eventId, generation, quota, includeRejectedIds = false, extra } = options;

  if (generation.code === 'schema_validation_failed') {
    await updateCopilotUsageEventStatus(eventId, 'rejected');
    return NextResponse.json(
      {
        code: 'grounding_validation_failed',
        error: generation.error,
        ...(includeRejectedIds ? { rejectedIds: generation.rejectedIds ?? [] } : {}),
        quota,
        ...extra,
      },
      { status: 422, headers: PRIVATE_SHELF_HEADERS },
    );
  }

  return NextResponse.json(
    {
      code: generation.code,
      error: generation.error,
      quota,
      ...extra,
    },
    {
      status: generation.code === 'model_unavailable' ? 503 : 500,
      headers: PRIVATE_SHELF_HEADERS,
    },
  );
}
