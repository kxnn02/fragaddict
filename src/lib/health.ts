import { sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb } from '@/db';
import { resolveAppEnv } from '@/domain/env';

const HEALTH_RESPONSE_HEADERS = {
  'Cache-Control': 'no-store',
} as const;

export async function runHealthCheck(
  probeDb: () => Promise<unknown> = () => getDb().execute(sql`SELECT 1`),
  env: Record<string, string | undefined> = process.env,
): Promise<NextResponse> {
  try {
    await probeDb();
    return NextResponse.json(
      {
        ok: true,
        env: resolveAppEnv(env),
        database: 'ok',
      },
      { status: 200, headers: HEALTH_RESPONSE_HEADERS },
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        database: 'error',
      },
      { status: 503, headers: HEALTH_RESPONSE_HEADERS },
    );
  }
}
