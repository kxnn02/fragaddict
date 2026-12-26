import { expect, test } from '@playwright/test';

const BANNED_ECOMMERCE_TERMS = ['Add to Cart', 'Checkout', 'Buy Now', 'Shop Now'];

test.describe('Catalog Search & Filters (/catalog) + Discover Autocomplete', () => {
  test('previews typo-tolerant matches in Discover Autocomplete and navigates cleanly', async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    await page.goto('/', { waitUntil: 'load' });

    const combobox = page.getByRole('combobox', { name: 'Search catalog' });
    await expect(combobox).toBeVisible();

    if (testInfo.project.name === 'mobile') {
      const fontSizePx = await combobox.evaluate((el) =>
        Number.parseFloat(window.getComputedStyle(el).fontSize),
      );
      expect(fontSizePx).toBeGreaterThanOrEqual(16);
    }

    // Typo query "kamrah" previews Lattafa Khamrah and clicking opens Fragrance Detail
    await combobox.fill('kamrah');
    const popup = page.locator('.autocomplete-popup');
    await expect(popup).toBeVisible();
    await expect(popup).toContainText('Lattafa');
    await expect(popup).toContainText('Khamrah');
    await popup.getByRole('option', { name: /Khamrah/i }).click();
    await expect(page).toHaveURL('/fragrances/lattafa-khamrah');

    // Return to Discover, type "aventis", preview Creed Aventus, press Enter -> /catalog?q=aventis
    await page.goto('/', { waitUntil: 'load' });
    const searchAgain = page.getByRole('combobox', { name: 'Search catalog' });
    await searchAgain.fill('aventis');
    await expect(popup).toBeVisible();
    await expect(popup).toContainText('Creed');
    await expect(popup).toContainText('Aventus');

    await searchAgain.press('Enter');
    await expect(page).toHaveURL('/catalog?q=aventis');
    await expect(page.locator('[data-specimen-slug="creed-aventus"]')).toBeVisible();
    await expect(page).toHaveTitle(/aventis/i);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('returns accurate #1 pg_trgm results for misspellings and FragCom PH aliases', async ({
    request,
  }) => {
    const cases: Array<{ q: string; expectedSlug: string; expectedAlias?: string }> = [
      { q: 'kamrah', expectedSlug: 'lattafa-khamrah' },
      { q: 'aventis', expectedSlug: 'creed-aventus' },
      { q: 'wren', expectedSlug: 'wren-atelier-smoky-gourmand' },
      { q: 'ecstatic', expectedSlug: 'symmetry-lab-ecstatic-rouge' },
      { q: 'CDNIM', expectedSlug: 'armaf-club-de-nuit-intense-man-edt', expectedAlias: 'CDNIM' },
      { q: 'BR540', expectedSlug: 'mfk-baccarat-rouge-540-extrait', expectedAlias: 'BR540' },
      { q: 'SNOI', expectedSlug: 'afnan-supremacy-not-only-intense', expectedAlias: 'SNOI' },
      { q: 'BDC', expectedSlug: 'chanel-bleu-de-chanel-edp', expectedAlias: 'BDC' },
    ];

    for (const tc of cases) {
      const res = await request.get(`/api/catalog/search?q=${encodeURIComponent(tc.q)}`);
      expect(res.status(), `status for ${tc.q}`).toBe(200);
      const data = (await res.json()) as {
        query: string;
        items: Array<{ slug: string; matchedAlias: string | null }>;
      };
      expect(data.items.length, `expected matches for ${tc.q}`).toBeGreaterThan(0);
      expect(data.items[0]?.slug, `expected #1 match for ${tc.q}`).toBe(tc.expectedSlug);
      if (tc.expectedAlias) {
        expect(data.items[0]?.matchedAlias, `expected alias badge for ${tc.q}`).toBe(
          tc.expectedAlias,
        );
      }
    }

    const emptyRes = await request.get('/api/catalog/search?q=zzzznotreal');
    expect(emptyRes.status()).toBe(200);
    const emptyData = (await emptyRes.json()) as { items: unknown[] };
    expect(emptyData.items).toHaveLength(0);
  });

  test('composes all /catalog URL filters, persists across SSR reload, and renders clearable empty state', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    // Base /catalog view without login
    const baseRes = await page.goto('/catalog', { waitUntil: 'load' });
    expect(baseRes?.status()).toBe(200);
    await expect(page).toHaveTitle(/Catalog Search & Filters/i);
    const metaDesc = await page.locator('meta[name="description"]').getAttribute('content');
    expect(metaDesc && metaDesc.trim().length).toBeGreaterThan(20);
    await expect(page.locator('[data-specimen-slug]')).toHaveCount(20);
    await expect(page.getByText('20 of 20 Fragrances')).toBeVisible();

    // Non-ecommerce boundary and zero horizontal overflow
    const mainText = await page.locator('main').innerText();
    for (const banned of BANNED_ECOMMERCE_TERMS) {
      expect(mainText).not.toContain(banned);
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    // Filter by Price Tier (₱₱) + Concentration (EDP) + House origin tier (Middle Eastern) + Is Dupe Of
    await page.getByRole('combobox', { name: 'PHP Price Tier' }).click();
    await page.getByRole('option', { name: '₱₱ (₱1k–₱3k)' }).click();
    await expect(page).toHaveURL(/price=%E2%82%B1%E2%82%B1/);

    await page.getByRole('combobox', { name: 'Concentration' }).click();
    await page.getByRole('option', { name: 'EDP', exact: true }).click();
    await expect(page).toHaveURL(/concentration=EDP/);

    await page.getByRole('combobox', { name: 'House origin tier' }).click();
    await page.getByRole('option', { name: 'Middle Eastern', exact: true }).click();
    await expect(page).toHaveURL(/origin=Middle\+Eastern/);

    await page.getByRole('combobox', { name: 'Inspired-By status' }).click();
    await page.getByRole('option', { name: 'Is Dupe Of', exact: true }).click();
    await expect(page).toHaveURL(/dupe=is-dupe/);

    await expect(page.locator('[data-specimen-slug="french-avenue-liquid-brun"]')).toBeVisible();
    await expect(page.locator('[data-specimen-slug]')).toHaveCount(1);

    // Reload verifies SSR persistence of composed URL filters
    await page.reload({ waitUntil: 'load' });
    await expect(page.locator('[data-specimen-slug="french-avenue-liquid-brun"]')).toBeVisible();
    await expect(page.locator('[data-specimen-slug]')).toHaveCount(1);

    // Also verify Has Dupes + Wear Context filter
    await page.goto('/catalog?dupe=has-dupes&wear=Commute+%2F+Heat', { waitUntil: 'load' });
    await expect(page.locator('[data-specimen-slug="creed-aventus"]')).toBeVisible();
    await expect(page.locator('[data-specimen-slug="jo-malone-wood-sage-sea-salt"]')).toBeVisible();
    await expect(page.locator('[data-specimen-slug="french-avenue-liquid-brun"]')).toHaveCount(0);

    // Verify impossible combination renders helpful empty state with Clear all filters action
    await page.goto('/catalog?origin=Filipino+Artisan&concentration=Body+Mist', {
      waitUntil: 'load',
    });
    await expect(page.locator('[data-specimen-slug]')).toHaveCount(0);
    await expect(page.locator('.catalog-empty')).toBeVisible();
    await page.getByRole('link', { name: 'Clear all filters' }).click();
    await expect(page).toHaveURL('/catalog');
    await expect(page.locator('[data-specimen-slug]')).toHaveCount(20);

    // Verify images load cleanly on /catalog
    await page.evaluate(async () => {
      window.scrollTo(0, document.body.scrollHeight);
      await new Promise((r) => setTimeout(r, 150));
      window.scrollTo(0, 0);
    });
    const brokenImages = await page.locator('img').evaluateAll(async (imgs) => {
      await Promise.all(
        imgs.map((img) => {
          const el = img as HTMLImageElement;
          if (el.complete) return Promise.resolve();
          return new Promise<void>((resolve) => {
            el.addEventListener('load', () => resolve(), { once: true });
            el.addEventListener('error', () => resolve(), { once: true });
          });
        }),
      );
      return imgs
        .filter((img) => {
          const el = img as HTMLImageElement;
          return !el.complete || el.naturalWidth === 0;
        })
        .map((img) => img.getAttribute('src') ?? '<missing>');
    });
    expect(brokenImages).toEqual([]);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
