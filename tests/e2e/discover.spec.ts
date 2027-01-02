import { expect, test } from '@playwright/test';
import { BRAND } from '@/config/brand';

const CONCENTRATIONS = ['Extrait', 'EDP', 'EDT', 'Cologne', 'Perfume Oil', 'Body Mist'];
const PRICE_TIERS = ['₱', '₱₱', '₱₱₱', '₱₱₱₱'];

test.describe('Discover (/)', () => {
  test('renders 20 seeded Fragrances with Gallery Monochrome parity and zero ecommerce UI', async ({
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

    const response = await page.goto('/', { waitUntil: 'load' });
    expect(response?.status()).toBe(200);

    // Zero horizontal overflow
    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(overflow).toBe(false);

    // All 20 seeded Fragrances render without login
    const cards = page.locator('[data-specimen-slug]');
    await expect(cards).toHaveCount(20);
    await expect(page.getByText('20 of 20 Fragrances')).toBeVisible();

    const bodyText = await page.locator('main').innerText();

    // Covers all 6 Concentrations and all 4 PHP Price Tiers
    for (const concentration of CONCENTRATIONS) {
      expect(bodyText).toContain(concentration);
    }
    for (const tier of PRICE_TIERS) {
      expect(bodyText).toContain(tier);
    }

    // Strict non-ecommerce boundary
    for (const banned of ['Add to Cart', 'Checkout', 'Buy Now', 'Shop Now']) {
      expect(bodyText).not.toContain(banned);
    }

    // Scroll images into view in case lazy-loading deferred offscreen cutouts
    await page.evaluate(async () => {
      window.scrollTo(0, document.body.scrollHeight);
      await new Promise((r) => setTimeout(r, 150));
      window.scrollTo(0, 0);
    });

    // Wait for all images to complete loading and assert zero broken images
    const imgStates = await page.locator('img').evaluateAll(async (imgs) => {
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
      return imgs.map((img) => {
        const el = img as HTMLImageElement;
        return {
          src: el.getAttribute('src'),
          complete: el.complete,
          naturalWidth: el.naturalWidth,
        };
      });
    });

    expect(imgStates).toHaveLength(12);
    for (const img of imgStates) {
      expect(img.complete, `image incomplete: ${img.src}`).toBe(true);
      expect(img.naturalWidth, `image broken: ${img.src}`).toBeGreaterThan(0);
    }

    // 8 intentional typographic specimen fallback cards (including 0-byte Aventus & watermarked Hawas)
    const fallbackCards = page.locator('[data-specimen-kind="typographic"]');
    await expect(fallbackCards).toHaveCount(8);
    await expect(page.locator('[data-specimen-slug="creed-aventus"]')).toHaveAttribute(
      'data-specimen-kind',
      'typographic',
    );
    await expect(page.locator('[data-specimen-slug="rasasi-hawas-for-him"]')).toHaveAttribute(
      'data-specimen-kind',
      'typographic',
    );

    // Viewport-appropriate 4-tab navigation shell
    const mobileNav = page.getByRole('navigation', { name: 'Mobile navigation' });
    const desktopNav = page.getByRole('navigation', { name: 'Primary navigation' });

    if (testInfo.project.name === 'mobile') {
      await expect(mobileNav).toBeVisible();
      await expect(desktopNav).toBeHidden();
      for (const tab of ['Discover', 'Recs', 'Copilot', 'Shelf']) {
        await expect(mobileNav.getByRole('link', { name: tab })).toBeVisible();
      }
    } else {
      await expect(desktopNav).toBeVisible();
      await expect(mobileNav).toBeHidden();
      for (const tab of ['Discover', 'Recs', 'Copilot', 'Shelf']) {
        await expect(desktopNav.getByRole('link', { name: tab })).toBeVisible();
      }
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('filters by unified Dupe select and search query via URL params and matches Catalog facet order', async ({
    page,
  }) => {
    await page.goto('/', { waitUntil: 'load' });

    // Discover exposes the curated full-catalog bridge directly above the Shelf CTA
    const catalogBridge = page.getByRole('link', { name: /Explore all 20 Fragrances in Catalog/i });
    await expect(catalogBridge).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Build a shareable Philippine Shelf' })).toBeVisible();

    const discoverFacetLabels = await page
      .locator('.facet-group [role="combobox"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
    expect(discoverFacetLabels).toEqual([
      'House origin tier',
      'PHP Price Tier',
      'Inspired-By status',
    ]);

    await page.getByRole('combobox', { name: 'Inspired-By status' }).click();
    await page.getByRole('option', { name: 'Any alternative link', exact: true }).click();
    await expect(page).toHaveURL(/dupe=any/);
    const filteredCount = await page.locator('[data-specimen-slug]').count();
    expect(filteredCount).toBeGreaterThan(0);
    expect(filteredCount).toBeLessThan(20);

    // Filtered view where all matches fit on Discover points the catalog bridge to unfiltered /catalog
    // and updates the summary meta to reflect matching Fragrances rather than the unfiltered slice.
    const filteredBridge = page.locator('.discover-catalog-cta-link');
    await expect(filteredBridge).toHaveAttribute('href', '/catalog');
    await expect(page.locator('.discover-catalog-cta-meta')).toContainText(
      `Showing all ${filteredCount} matching`,
    );

    const search = page.getByRole('combobox', { name: 'Search catalog' });
    await search.fill('Aventus');
    await search.press('Enter');
    await expect(page).toHaveURL(/\/catalog\?q=Aventus&dupe=any/);
    await expect(page.locator('[data-specimen-slug="creed-aventus"]')).toBeVisible();

    const catalogFacetLabels = await page
      .locator('.facet-group [role="combobox"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
    expect(catalogFacetLabels.slice(0, 3)).toEqual(discoverFacetLabels);
    expect(catalogFacetLabels).toEqual([
      'House origin tier',
      'PHP Price Tier',
      'Inspired-By status',
      'Concentration',
    ]);

    await page.getByRole('button', { name: 'Clear all' }).click();
    await expect(page).toHaveURL('/catalog');
    await expect(page.locator('[data-specimen-slug]')).toHaveCount(20);
  });

  test('serves valid installable PWA manifest and icons', async ({ request }) => {
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as {
      name: string;
      display: string;
      start_url: string;
      icons: Array<{ src: string }>;
    };

    expect(manifest.name).toBe(BRAND.name);
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);

    for (const icon of manifest.icons) {
      const iconRes = await request.get(icon.src);
      expect(iconRes.status(), `manifest icon ${icon.src}`).toBe(200);
    }
  });

  test('navigates cleanly across all 5 navigation tabs', async ({ page }, testInfo) => {
    await page.goto('/');
    const navName = testInfo.project.name === 'mobile' ? 'Mobile navigation' : 'Primary navigation';
    const nav = page.getByRole('navigation', { name: navName });

    for (const [label, expectedPath] of [
      ['Catalog', '/catalog'],
      ['Ask', '/ask'],
      ['Guide', '/guide'],
      ['Collection', '/collection'],
      ['Discover', '/'],
    ] as const) {
      await nav.getByRole('link', { name: label }).click();
      await expect(page).toHaveURL(expectedPath);
    }
  });

  test('permanently redirects (308) legacy /recs, /recs/[id], /copilot, and /shelf routes while preserving query params (#73)', async ({
    request,
  }) => {
    const cases: Array<[string, string]> = [
      ['/recs?wearContext=Hot+%26+Humid&compose=1', '/ask?wearContext=Hot+%26+Humid&compose=1'],
      [
        '/recs/a5000001-0000-4000-8000-000000000001?ref=share',
        '/ask/a5000001-0000-4000-8000-000000000001?ref=share',
      ],
      ['/copilot?tool=what-to-wear', '/guide?tool=what-to-wear'],
      ['/shelf?next=%2Fcatalog', '/collection?next=%2Fcatalog'],
    ];

    for (const [from, expectedLocation] of cases) {
      const res = await request.get(from, { maxRedirects: 0 });
      expect(res.status(), `expected 308 for ${from}`).toBe(308);
      const location = res.headers()['location'] ?? '';
      expect(location, `expected ${from} to redirect to ${expectedLocation}`).toBe(
        expectedLocation,
      );
    }
  });
});
