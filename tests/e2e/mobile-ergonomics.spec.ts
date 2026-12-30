import { expect, test } from '@playwright/test';

const TEST_AUTH_SECRET =
  process.env.FRAGADDICT_TEST_AUTH_SECRET || 'fragaddict-e2e-seam-secret';

const MOBILE_VIEWPORT_HEIGHT = 844;
const MOBILE_BOTTOM_NAV_RESERVE = 58;
const ABOVE_BOTTOM_NAV_LIMIT = MOBILE_VIEWPORT_HEIGHT - MOBILE_BOTTOM_NAV_RESERVE;

test.describe('Mobile Ergonomics (#50 — F7, F10, F16, F18)', () => {
  const createdEmails: string[] = [];
  const createdHandles: string[] = [];

  test.afterEach(async ({ request }) => {
    for (const email of createdEmails.splice(0)) {
      await request.delete('/api/test/auth/session', {
        headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
        data: { email },
      });
    }
    for (const handle of createdHandles.splice(0)) {
      await request.delete('/api/test/auth/session', {
        headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
        data: { handle },
      });
    }
  });

  test('F7: enforces >=44x44px quick-add hit box and >=40px filter/clear/sheet-close touch targets on 390x844', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'Mobile 390x844 ergonomics assertion');

    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
    const email = `ergo-f7-${suffix}@fragaddict.test`;
    const handle = `ergof7${suffix.slice(-6)}`;
    createdEmails.push(email);
    createdHandles.push(handle);

    const authRes = await page.request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: {
        email,
        name: 'Mobile Ergo Collector',
        handle,
        displayName: 'Mobile Ergo Collector',
      },
    });
    expect(authRes.status()).toBe(200);

    await page.goto('/', { waitUntil: 'load' });

    // Mobile search input stays >= 16px to prevent iOS zoom
    const searchInput = page.getByRole('combobox', { name: 'Search catalog' });
    const searchFontSize = await searchInput.evaluate((el) =>
      Number.parseFloat(window.getComputedStyle(el).fontSize),
    );
    expect(searchFontSize).toBeGreaterThanOrEqual(16);

    // Search clear button >= 40x40px when visible
    await searchInput.fill('Aventus');
    const searchClear = page.locator('.search-clear');
    await expect(searchClear).toBeVisible();
    const clearBox = await searchClear.boundingBox();
    expect(clearBox).not.toBeNull();
    expect(clearBox!.width).toBeGreaterThanOrEqual(40);
    expect(clearBox!.height).toBeGreaterThanOrEqual(40);
    await searchClear.click();

    // Filter chips, facet selects, and facet toggle >= 40px height
    const filterChipBox = await page.locator('.filter-chip').first().boundingBox();
    expect(filterChipBox).not.toBeNull();
    expect(filterChipBox!.height).toBeGreaterThanOrEqual(40);

    const selectTriggerBox = await page.locator('.facet-select-trigger').first().boundingBox();
    expect(selectTriggerBox).not.toBeNull();
    expect(selectTriggerBox!.height).toBeGreaterThanOrEqual(40);

    const facetToggle = page.locator('.facet-toggle').first();
    const toggleBox = await facetToggle.boundingBox();
    expect(toggleBox).not.toBeNull();
    expect(toggleBox!.height).toBeGreaterThanOrEqual(40);

    // Activate a filter to verify Clear all button >= 40px height
    await facetToggle.click();
    const clearFiltersBtn = page.locator('.clear-filters-btn');
    await expect(clearFiltersBtn).toBeVisible();
    const clearFiltersBox = await clearFiltersBtn.boundingBox();
    expect(clearFiltersBox).not.toBeNull();
    expect(clearFiltersBox!.height).toBeGreaterThanOrEqual(40);
    await clearFiltersBtn.click();

    // Quick-add (+) button >= 44x44px hit box and opens sheet without navigating to detail
    const quickAddBtn = page.locator('.quick-shelf-btn').first();
    await expect(quickAddBtn).toBeVisible();
    const quickAddBox = await quickAddBtn.boundingBox();
    expect(quickAddBox).not.toBeNull();
    expect(quickAddBox!.width).toBeGreaterThanOrEqual(44);
    expect(quickAddBox!.height).toBeGreaterThanOrEqual(44);

    // Click near the outer edge of the 44x44px hit box to confirm mistap safety
    await quickAddBtn.click({ position: { x: 4, y: 4 } });
    const drawer = page.locator('[data-responsive-sheet="drawer"]');
    await expect(drawer).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    // ResponsiveSheet close button >= 40x40px
    const sheetClose = drawer.locator('.rsheet-close');
    const closeBox = await sheetClose.boundingBox();
    expect(closeBox).not.toBeNull();
    expect(closeBox!.width).toBeGreaterThanOrEqual(40);
    expect(closeBox!.height).toBeGreaterThanOrEqual(40);
    await sheetClose.click();
    await expect(drawer).toBeHidden();
  });

  test('F10: keeps /copilot Find Matches CTA above the 390x844 fold with expandable Filters (optional) disclosure', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'Mobile 390x844 ergonomics assertion');

    await page.goto('/copilot', { waitUntil: 'load' });

    const submitBtn = page.locator('[data-copilot-submit="true"]');
    await expect(submitBtn).toBeVisible();
    const submitBox = await submitBtn.boundingBox();
    expect(submitBox).not.toBeNull();
    expect(submitBox!.y + submitBox!.height).toBeLessThanOrEqual(ABOVE_BOTTOM_NAV_LIMIT);

    // Optional filters are collapsed by default on mobile
    const filtersToggle = page.locator('[data-copilot-filters-toggle="true"]');
    await expect(filtersToggle).toBeVisible();
    await expect(filtersToggle).toHaveAttribute('aria-expanded', 'false');
    const toggleBox = await filtersToggle.boundingBox();
    expect(toggleBox).not.toBeNull();
    expect(toggleBox!.height).toBeGreaterThanOrEqual(40);

    const filtersPanel = page.locator('[data-copilot-filters-panel="true"]');
    await expect(filtersPanel).toBeHidden();

    // Expanding reveals Wear Context & Price Tier filters and updates active count badge
    await filtersToggle.click();
    await expect(filtersToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(filtersPanel).toBeVisible();

    await page.locator('[data-copilot-wear="Commute / Heat"]').click();
    await page.locator('[data-copilot-price="₱₱"]').click();

    const countBadge = page.locator('[data-copilot-filter-count]');
    await expect(countBadge).toBeVisible();
    await expect(countBadge).toHaveText('2');

    // Collapsing keeps the active count badge visible
    await filtersToggle.click();
    await expect(filtersToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(filtersPanel).toBeHidden();
    await expect(countBadge).toHaveText('2');
  });

  test('F16: compacts /@[handle] Shelf header to 2-3 rows, shows first slab in initial viewport, and hides single-format filter', async ({
    page,
    request,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'Mobile 390x844 ergonomics assertion');

    // 1. Multi-format collector (@mikoscent): compact header + inline format select beside mode switch + first slab in viewport
    await page.goto('/@mikoscent', { waitUntil: 'load' });

    const header = page.locator('.shelf-abc-header');
    const headerBox = await header.boundingBox();
    expect(headerBox).not.toBeNull();
    expect(headerBox!.height).toBeLessThanOrEqual(190);

    const formatSelect = page.locator('[data-shelf-format-select="true"]');
    const modeSwitch = page.locator('.mode-switch');
    await expect(formatSelect).toBeVisible();
    await expect(modeSwitch).toBeVisible();

    const formatBox = await formatSelect.boundingBox();
    const modeBox = await modeSwitch.boundingBox();
    expect(formatBox).not.toBeNull();
    expect(modeBox).not.toBeNull();
    expect(formatBox!.height).toBeGreaterThanOrEqual(40);
    // Both sit on the same compact row (vertical midpoint difference < 16px)
    const formatMidY = formatBox!.y + formatBox!.height / 2;
    const modeMidY = modeBox!.y + modeBox!.height / 2;
    expect(Math.abs(formatMidY - modeMidY)).toBeLessThan(16);

    // First physical shelf slab is cleanly inside initial 390x844 viewport above bottom nav
    const firstSlab = page.locator('.stone-slab').first();
    await expect(firstSlab).toBeVisible();
    const slabBox = await firstSlab.boundingBox();
    expect(slabBox).not.toBeNull();
    expect(slabBox!.y + slabBox!.height).toBeLessThanOrEqual(ABOVE_BOTTOM_NAV_LIMIT);

    // 2. Single-format collector: Bottle Format control is auto-hidden
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
    const email = `ergo-f16-${suffix}@fragaddict.test`;
    const handle = `ergof16${suffix.slice(-6)}`;
    createdEmails.push(email);
    createdHandles.push(handle);

    const authRes = await page.request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: {
        email,
        name: 'Single Format Collector',
        handle,
        displayName: 'Single Format Collector',
      },
    });
    expect(authRes.status()).toBe(200);

    const searchRes = await request.get('/api/catalog/search?q=woody+sage&limit=3');
    expect(searchRes.status()).toBe(200);
    const searchData = (await searchRes.json()) as {
      items: Array<{ id: string; slug: string }>;
    };
    const frag = searchData.items[0];
    expect(frag).toBeTruthy();

    const saveRes = await page.request.post('/api/shelf/entries', {
      data: {
        fragranceId: frag.id,
        status: 'Owned',
        bottleFormat: 'Full Bottle',
      },
    });
    expect(saveRes.status()).toBe(201);

    await page.goto(`/@${handle}`, { waitUntil: 'load' });
    await expect(page.locator('[data-shelf-format-select="true"]')).toHaveCount(0);
    await expect(page.getByRole('group', { name: 'Bottle Format filter' })).toHaveCount(0);
  });

  test('F18: compacts /recs human notice and mobile filter selectors so first Rec Request card is visible above bottom nav', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'Mobile 390x844 ergonomics assertion');

    await page.goto('/recs', { waitUntil: 'load' });

    // Compact 1-row 100% Human Replies notice
    const humanNotice = page.locator('[data-human-only-notice="true"]');
    await expect(humanNotice).toBeVisible();
    await expect(humanNotice).toContainText('100% Human Replies');
    const noticeBox = await humanNotice.boundingBox();
    expect(noticeBox).not.toBeNull();
    expect(noticeBox!.height).toBeLessThanOrEqual(48);

    // Compact mobile filter selectors (>= 40px height)
    const wearSelect = page.locator('[data-rec-wear-select="true"]');
    const priceSelect = page.locator('[data-rec-price-select="true"]');
    await expect(wearSelect).toBeVisible();
    await expect(priceSelect).toBeVisible();

    const wearBox = await wearSelect.boundingBox();
    const priceBox = await priceSelect.boundingBox();
    expect(wearBox).not.toBeNull();
    expect(priceBox).not.toBeNull();
    expect(wearBox!.height).toBeGreaterThanOrEqual(40);
    expect(priceBox!.height).toBeGreaterThanOrEqual(40);

    // First Rec Request card is clearly visible above the bottom navigation bar
    const firstCard = page.locator('[data-rec-card-id]').first();
    await expect(firstCard).toBeVisible();
    const cardBox = await firstCard.boundingBox();
    expect(cardBox).not.toBeNull();
    expect(cardBox!.y).toBeLessThan(400);
    expect(cardBox!.y + cardBox!.height).toBeLessThanOrEqual(ABOVE_BOTTOM_NAV_LIMIT);

    // Zero horizontal overflow
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
