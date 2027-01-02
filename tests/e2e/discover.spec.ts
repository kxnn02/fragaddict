import { expect, test } from '@playwright/test';
import { BRAND } from '@/config/brand';

const CONCENTRATIONS = ['Extrait', 'EDP', 'EDT', 'Cologne', 'Perfume Oil', 'Body Mist'];
const PRICE_TIERS = ['₱', '₱₱', '₱₱₱', '₱₱₱₱'];
const BEST_FOR_CHIPS = [
  'Hot & Humid',
  'Office & Aircon',
  'Rainy Days',
  'Date & Night',
  'Everyday',
];

test.describe('Discover (/)', () => {
  test('renders editorial home, Filipino Houses Spotlight, Popular Alternatives, 20 featured fragrances, and zero overflow', async ({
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

    // Zero horizontal overflow on mobile (390x844) and desktop (1440x900)
    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(overflow).toBe(false);

    // Compact 3-second editorial header
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Fragrances rated for Philippine weather.',
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Explore global, Middle Eastern, and local Filipino houses — built for humid commutes and cold office aircon.',
      ),
    ).toBeVisible();

    // Search bar with concrete PH placeholder & 5 Best for chips (no redundant filter-bar jump link)
    const searchInput = page.getByRole('combobox', {
      name: 'Search fragrances, houses, or aliases',
    });
    await expect(searchInput).toBeVisible();
    await expect(searchInput).toHaveAttribute(
      'placeholder',
      'Try "Aventus", "BR540", "Lattafa", or "Symmetry Lab"…',
    );
    await expect(page.locator('.discover-controls .catalog-jump-link')).toHaveCount(0);

    const bestForGroup = page.getByRole('group', { name: 'Best for' });
    await expect(bestForGroup).toBeVisible();
    for (const label of BEST_FOR_CHIPS) {
      const chip = bestForGroup.getByRole('button', { name: label, exact: true });
      await expect(chip).toBeVisible();
      const box = await chip.boundingBox();
      expect(box).not.toBeNull();
      const viewport = page.viewportSize();
      if (box && viewport) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
      }
    }

    // Filipino Houses Spotlight section
    await expect(
      page.getByRole('heading', { level: 2, name: 'Filipino Houses Spotlight' }),
    ).toBeVisible();
    await expect(page.locator('[data-spotlight-house]')).toHaveCount(3);
    await expect(page.locator('[data-spotlight-house="wren-atelier"]')).toBeVisible();
    await expect(page.locator('[data-spotlight-house="symmetry-lab"]')).toBeVisible();
    await expect(page.locator('[data-spotlight-house="simoy-ng-haraya"]')).toBeVisible();
    await expect(page.getByRole('link', { name: 'All local houses' })).toHaveAttribute(
      'href',
      '/catalog?origin=Filipino+Artisan',
    );

    // Popular Alternatives (Inspired-By) strip
    await expect(
      page.getByRole('heading', { level: 2, name: 'Popular Alternatives' }),
    ).toBeVisible();
    await expect(page.locator('[data-alternative-slug]')).toHaveCount(4);
    const ecstaticRougeAlt = page.locator(
      '[data-alternative-slug="symmetry-lab-ecstatic-rouge"]',
    );
    await expect(ecstaticRougeAlt).toBeVisible();
    await expect(ecstaticRougeAlt).toHaveAttribute(
      'href',
      '/fragrances/symmetry-lab-ecstatic-rouge',
    );
    await expect(ecstaticRougeAlt).toContainText('Inspired by Baccarat Rouge 540');
    await expect(page.getByRole('link', { name: 'Browse all alternatives' })).toHaveAttribute(
      'href',
      '/catalog?dupe=is-dupe',
    );

    // All 20 seeded fragrances render in Featured in the Catalog without login
    const cards = page.locator('[data-specimen-slug]');
    await expect(cards).toHaveCount(20);
    await expect(page.getByText('Featured in the Catalog')).toBeVisible();

    const bodyText = await page.locator('main').innerText();

    // Covers all 6 Concentrations and all 4 PHP Price Tiers
    for (const concentration of CONCENTRATIONS) {
      expect(bodyText).toContain(concentration);
    }
    for (const tier of PRICE_TIERS) {
      expect(bodyText).toContain(tier);
    }

    // Strict non-ecommerce boundary & de-jargon check
    for (const banned of [
      'Add to Cart',
      'Checkout',
      'Buy Now',
      'Shop Now',
      'published Fragrances',
      'entry slice',
    ]) {
      expect(bodyText).not.toContain(banned);
    }

    // Single clean Catalog CTA + updated Collection nudge card
    const catalogBridge = page.getByRole('link', { name: /Browse all 20 fragrances/i });
    await expect(catalogBridge).toHaveCount(1);
    await expect(catalogBridge).toHaveAttribute('href', '/catalog');
    await expect(
      page.getByRole('heading', { name: 'Build a shareable Philippine Collection' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open Your Collection' })).toHaveAttribute(
      'href',
      '/collection',
    );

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

    // Viewport-appropriate 5-tab navigation shell
    const mobileNav = page.getByRole('navigation', { name: 'Mobile navigation' });
    const desktopNav = page.getByRole('navigation', { name: 'Primary navigation' });

    if (testInfo.project.name === 'mobile') {
      await expect(mobileNav).toBeVisible();
      await expect(desktopNav).toBeHidden();
      for (const tab of ['Discover', 'Catalog', 'Ask', 'Guide', 'Collection']) {
        await expect(mobileNav.getByRole('link', { name: tab })).toBeVisible();
      }
    } else {
      await expect(desktopNav).toBeVisible();
      await expect(mobileNav).toBeHidden();
      for (const tab of ['Discover', 'Catalog', 'Ask', 'Guide', 'Collection']) {
        await expect(desktopNav.getByRole('link', { name: tab })).toBeVisible();
      }
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('filters Featured picks with Best for chips and submits search queries to /catalog', async ({
    page,
  }) => {
    await page.goto('/', { waitUntil: 'load' });

    const hotHumidChip = page
      .getByRole('group', { name: 'Best for' })
      .getByRole('button', { name: 'Hot & Humid', exact: true });
    await hotHumidChip.click();
    await expect(page).toHaveURL(/wear=Hot\+%26\+Humid|wear=Hot%20%26%20Humid/);
    await expect(hotHumidChip).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Best for Hot & Humid')).toBeVisible();

    const filteredCount = await page.locator('[data-specimen-slug]').count();
    expect(filteredCount).toBeGreaterThan(0);
    expect(filteredCount).toBeLessThan(20);

    // Filtered view where all matches fit on Discover points the catalog bridge to unfiltered /catalog
    const filteredBridge = page.locator('.discover-catalog-cta-link');
    await expect(filteredBridge).toHaveAttribute('href', '/catalog');
    await expect(page.locator('.discover-catalog-cta-meta')).toContainText(
      `Showing all ${filteredCount} matching`,
    );

    // Toggling the active chip off restores the full editorial Discover view
    await hotHumidChip.click();
    await expect(page).toHaveURL('/');
    await expect(page.locator('[data-spotlight-house]')).toHaveCount(3);
    await expect(page.locator('[data-specimen-slug]')).toHaveCount(20);

    // Submitting a search query navigates into /catalog with query preserved
    const search = page.getByRole('combobox', {
      name: 'Search fragrances, houses, or aliases',
    });
    await search.fill('Aventus');
    await search.press('Enter');
    await expect(page).toHaveURL(/\/catalog\?q=Aventus/);
    await expect(page.locator('[data-specimen-slug="creed-aventus"]')).toBeVisible();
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
      const actualUrl = new URL(location, 'http://localhost');
      const expectedUrl = new URL(expectedLocation, 'http://localhost');
      expect(actualUrl.pathname, `expected ${from} pathname to match`).toBe(
        expectedUrl.pathname,
      );
      expect(
        Array.from(actualUrl.searchParams.entries()),
        `expected ${from} query params to be preserved`,
      ).toEqual(Array.from(expectedUrl.searchParams.entries()));
    }
  });
});
