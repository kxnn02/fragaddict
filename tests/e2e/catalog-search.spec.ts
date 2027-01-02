import { expect, test } from '@playwright/test';
import { eq, inArray } from 'drizzle-orm';
import { createDb } from '@/db';
import { fragrances, houses } from '@/db/schema';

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

    const combobox = page.getByRole('combobox', {
      name: 'Search fragrances, houses, or aliases',
    });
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
    const searchAgain = page.getByRole('combobox', {
      name: 'Search fragrances, houses, or aliases',
    });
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
    const topbarText = await page.locator('.detail-topbar').innerText();
    expect(topbarText).not.toContain('/catalog');
    const metaDesc = await page.locator('meta[name="description"]').getAttribute('content');
    expect(metaDesc && metaDesc.trim().length).toBeGreaterThan(20);
    await expect(page.locator('[data-specimen-slug]')).toHaveCount(20);
    await expect(page.getByText('20 of 20 fragrances')).toBeVisible();

    // Non-ecommerce boundary and zero horizontal overflow
    const mainText = await page.locator('main').innerText();
    for (const banned of BANNED_ECOMMERCE_TERMS) {
      expect(mainText).not.toContain(banned);
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    // Filter by Price Tier (₱₱) + Concentration (EDP) + House category (Middle Eastern) + Inspired by another
    await page.getByRole('combobox', { name: 'Price tier' }).click();
    await page.getByRole('option', { name: '₱₱ (₱1k–₱3k)' }).click();
    await expect(page).toHaveURL(/price=%E2%82%B1%E2%82%B1/);

    await page.getByRole('combobox', { name: 'Concentration' }).click();
    await page.getByRole('option', { name: 'EDP', exact: true }).click();
    await expect(page).toHaveURL(/concentration=EDP/);

    await page.getByRole('combobox', { name: 'House category' }).click();
    await page.getByRole('option', { name: 'Middle Eastern', exact: true }).click();
    await expect(page).toHaveURL(/origin=Middle\+Eastern/);

    await page.getByRole('combobox', { name: 'Inspired-by matches' }).click();
    await page.getByRole('option', { name: 'Inspired by another', exact: true }).click();
    await expect(page).toHaveURL(/dupe=is-dupe/);

    await expect(page.locator('[data-specimen-slug="french-avenue-liquid-brun"]')).toBeVisible();
    await expect(page.locator('[data-specimen-slug]')).toHaveCount(1);

    // Reload verifies SSR persistence of composed URL filters
    await page.reload({ waitUntil: 'load' });
    await expect(page.locator('[data-specimen-slug="french-avenue-liquid-brun"]')).toBeVisible();
    await expect(page.locator('[data-specimen-slug]')).toHaveCount(1);

    // Also verify Has Dupes + Best for filter
    await page.goto('/catalog?dupe=has-dupes&wear=Hot+%26+Humid', { waitUntil: 'load' });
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

  test('caps Discover at 24 cards and paginates /catalog server-side while preserving filters', async ({
    page,
  }) => {
    const testDatabaseUrl = process.env.TEST_DATABASE_URL;
    if (!testDatabaseUrl) {
      throw new Error('TEST_DATABASE_URL is required for pagination E2E test.');
    }

    const handle = createDb(testDatabaseUrl);
    const tempSlugs: string[] = [];

    try {
      const [wrenHouse] = await handle.db
        .select({ id: houses.id })
        .from(houses)
        .where(eq(houses.slug, 'wren-atelier'))
        .limit(1);

      if (!wrenHouse) {
        throw new Error('Expected seeded wren-atelier house in TEST_DATABASE_URL.');
      }

      const baselinePublishedRows = await handle.db
        .select({ id: fragrances.id })
        .from(fragrances)
        .where(eq(fragrances.status, 'published'));
      const baselineCount = baselinePublishedRows.length;
      const insertedCount = 26;
      const expectedTotal = baselineCount + insertedCount;
      const expectedPage2Count = expectedTotal - 24;

      const tempRows = Array.from({ length: insertedCount }, (_, idx) => {
        const num = String(idx + 1).padStart(2, '0');
        const slug = `zz-pagination-fixture-${num}`;
        tempSlugs.push(slug);
        return {
          houseId: wrenHouse.id,
          slug,
          name: `Pagination Study ${num}`,
          aliases: [`PagStudy ${num}`],
          aliasesText: `PagStudy ${num}`,
          concentration: 'EDP' as const,
          priceTier: '₱₱' as const,
          accords: ['Woody', 'Citrus'],
          notes: { top: ['Calamansi'], heart: ['Cedar'], base: ['Vetiver'] },
          description: 'Temporary pagination test fixture.',
          imageFraming: 'typographic' as const,
          status: 'published' as const,
          featuredOrder: 500 + idx,
        };
      });

      await handle.db.insert(fragrances).values(tempRows);

      // Discover (/) caps at 24 curated cards and places catalog link directly above Shelf CTA
      await page.goto('/', { waitUntil: 'load' });
      await expect(page.locator('[data-specimen-slug]')).toHaveCount(24);
      const exploreAllPattern = new RegExp(
        `Browse all ${expectedTotal} fragrances`,
        'i',
      );
      await expect(page.getByRole('link', { name: exploreAllPattern })).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'Build a shareable Philippine Collection' }),
      ).toBeVisible();

      const discoverOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(discoverOverflow).toBe(false);

      // /catalog paginates unfiltered Fragrances into 24 + remaining across 2 pages
      await page.getByRole('link', { name: exploreAllPattern }).click();
      await expect(page).toHaveURL('/catalog');
      await expect(page.locator('[data-specimen-slug]')).toHaveCount(24);

      const paginationNav = page.getByRole('navigation', { name: 'Catalog pagination' });
      await expect(paginationNav).toBeVisible();
      await expect(paginationNav).toContainText('Page 1 of 2');
      await expect(paginationNav).toContainText(`Showing 1–24 of ${expectedTotal}`);

      await paginationNav.getByRole('link', { name: 'Next' }).click();
      await expect(page).toHaveURL('/catalog?page=2');
      await expect(page.locator('[data-specimen-slug]')).toHaveCount(expectedPage2Count);
      await expect(paginationNav).toContainText('Page 2 of 2');
      await expect(paginationNav).toContainText(
        `Showing 25–${expectedTotal} of ${expectedTotal}`,
      );

      // Filtered pagination preserves q + origin + price + concentration across pages
      await page.goto(
        '/catalog?q=Pagination&origin=Filipino+Artisan&price=%E2%82%B1%E2%82%B1&concentration=EDP',
        { waitUntil: 'load' },
      );
      await expect(page.locator('[data-specimen-slug]')).toHaveCount(24);
      await expect(paginationNav).toContainText('Page 1 of 2');
      await expect(paginationNav).toContainText('Showing 1–24 of 26');

      await paginationNav.getByRole('link', { name: 'Next' }).click();
      await expect(page).toHaveURL(
        /\/catalog\?q=Pagination&origin=Filipino\+Artisan&price=%E2%82%B1%E2%82%B1&concentration=EDP&page=2/,
      );
      await expect(page.locator('[data-specimen-slug]')).toHaveCount(2);
      await expect(paginationNav).toContainText('Page 2 of 2');
      await expect(paginationNav).toContainText('Showing 25–26 of 26');

      // Out-of-range page clamps cleanly to last page
      await page.goto('/catalog?q=Pagination&page=999', { waitUntil: 'load' });
      await expect(page.locator('[data-specimen-slug]')).toHaveCount(2);
      await expect(paginationNav).toContainText('Page 2 of 2');
    } finally {
      if (tempSlugs.length > 0) {
        await handle.db.delete(fragrances).where(inArray(fragrances.slug, tempSlugs));
      }
      await handle.pool.end();
    }
  });
});
