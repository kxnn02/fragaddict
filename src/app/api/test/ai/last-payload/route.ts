import { NextResponse } from 'next/server';
import { isTestAuthSeamEnabled } from '@/domain/auth';
import { COPILOT_TOOLS, isTestAiMockEnabled, type CopilotTool } from '@/domain/copilot';
import {
  clearTestAiOutboundPayloads,
  getTestAiOutboundPayloads,
} from '@/lib/ai/copilot-model';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' } as const;

function guardTestAiSeam(request: Request): NextResponse | null {
  if (!isTestAiMockEnabled() || !isTestAuthSeamEnabled()) {
    return NextResponse.json(
      { error: 'Not found' },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  const expectedSecret = process.env.FRAGADDICT_TEST_AUTH_SECRET || '';
  const providedSecret = request.headers.get('x-test-auth-secret') || '';
  if (!expectedSecret || providedSecret !== expectedSecret) {
    return NextResponse.json(
      { error: 'Forbidden' },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  return null;
}

export async function GET(request: Request) {
  const denied = guardTestAiSeam(request);
  if (denied) return denied;

  const url = new URL(request.url);
  const toolParam = url.searchParams.get('tool');
  const tool =
    toolParam && (COPILOT_TOOLS as readonly string[]).includes(toolParam)
      ? (toolParam as CopilotTool)
      : undefined;

  return NextResponse.json(
    { payloads: getTestAiOutboundPayloads(tool) },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}

export async function DELETE(request: Request) {
  const denied = guardTestAiSeam(request);
  if (denied) return denied;

  clearTestAiOutboundPayloads();
  return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
}
