import { describe, expect, it } from 'vitest';
import { runHealthCheck } from '@/lib/health';

describe('GET /api/health (#56)', () => {
  it('returns HTTP 200 with ok, canonical env, database=ok, and Cache-Control: no-store when DB is reachable', async () => {
    const response = await runHealthCheck(
      async () => [{ '?column?': 1 }],
      { APP_ENV: 'staging' },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({
      ok: true,
      env: 'staging',
      database: 'ok',
    });
  });

  it('returns HTTP 503 with Cache-Control: no-store on database error without leaking secrets or error details', async () => {
    const response = await runHealthCheck(
      async () => {
        throw new Error('password authentication failed for postgresql://secret:pw@neon.tech/db');
      },
      { APP_ENV: 'production' },
    );

    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = await response.json();
    expect(body).toEqual({
      ok: false,
      database: 'error',
    });
    expect(JSON.stringify(body)).not.toContain('postgresql://');
    expect(JSON.stringify(body)).not.toContain('secret');
  });
});
