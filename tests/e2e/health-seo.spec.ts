import { expect, test } from '@playwright/test';

test.describe('Healthcheck & Staging/Test SEO isolation (#56)', () => {
  test('GET /api/health returns HTTP 200 with Cache-Control: no-store and database ok', async ({
    request,
  }) => {
    const response = await request.get('/api/health');

    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toBe('no-store');

    const body = await response.json();
    expect(body).toEqual({
      ok: true,
      env: 'test',
      database: 'ok',
    });
  });

  test('GET /robots.txt disallows all crawlers under non-production APP_ENV', async ({
    request,
  }) => {
    const response = await request.get('/robots.txt');

    expect(response.status()).toBe(200);
    expect(response.headers()['x-robots-tag']).toBe('noindex, nofollow');

    const text = await response.text();
    expect(text).toMatch(/User-Agent:\s*\*/i);
    expect(text).toMatch(/Disallow:\s*\/(?:\s|$)/i);
  });

  test('Public pages emit X-Robots-Tag and meta robots noindex under non-production APP_ENV', async ({
    page,
  }) => {
    for (const path of ['/', '/catalog', '/@mikoscent']) {
      const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
      expect(response, `Expected response for ${path}`).not.toBeNull();
      expect(response!.status()).toBe(200);
      expect(response!.headers()['x-robots-tag']).toBe('noindex, nofollow');

      const robotsMeta = await page
        .locator('meta[name="robots"]')
        .first()
        .getAttribute('content');
      expect(robotsMeta?.toLowerCase()).toContain('noindex');
      expect(robotsMeta?.toLowerCase()).toContain('nofollow');
    }
  });
});
