import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const TEST_AUTH_SECRET =
  process.env.FRAGADDICT_TEST_AUTH_SECRET || 'fragaddict-e2e-seam-secret';
const BANNED_ECOMMERCE_TERMS = ['Add to Cart', 'Checkout', 'Buy Now', 'Shop Now'];
const ARTIFACTS_DIR = path.resolve(process.cwd(), '.verification-artifacts', 'latest');

test.describe('AI Copilot Retrieval Foundation & Vibe / Dupe Finder (#26)', () => {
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

  test('renders /copilot publicly with Sign in to Find Matches and restores typed draft across /login and /onboarding (#51)', async ({
    page,
    request,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    const projTag = testInfo.project.name === 'mobile' ? 'm' : 'd';
    const stamp = Date.now().toString(36).slice(-6);
    const existingEmail = `copdraft.${projTag}.${stamp}@example.test`;
    const existingHandle = `cdft.${projTag}.${stamp}`;
    const newEmail = `copnew.${projTag}.${stamp}@example.test`;
    const newHandle = `cnw.${projTag}.${stamp}`;
    const password = 'FragAddictPassword!23';
    createdEmails.push(existingEmail, newEmail);
    createdHandles.push(existingHandle, newHandle);

    // Pre-create existing collector via non-browser request context so `page` remains signed out
    const seedRes = await request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: {
        email: existingEmail,
        password,
        handle: existingHandle,
        displayName: 'Copilot Draft Collector',
      },
    });
    expect(seedRes.status()).toBe(200);

    const ensureFiltersOpen = async () => {
      const toggle = page.locator('[data-copilot-filters-toggle="true"]');
      if (await toggle.isVisible()) {
        const expanded = await toggle.getAttribute('aria-expanded');
        if (expanded !== 'true') {
          await toggle.click();
        }
      }
    };

    await page.goto('/copilot', { waitUntil: 'load' });
    await expect(page.getByRole('heading', { name: 'Copilot', level: 1 })).toBeVisible();
    await expect(page.locator('[data-copilot-quota="true"]')).toContainText('5 daily calls');
    await expect(page.locator('[data-copilot-submit="true"]')).toContainText(
      'Sign in to Find Matches',
    );
    await ensureFiltersOpen();
    await expect(page.locator('[data-price-tier-legend="true"]')).toContainText(
      '₱ <₱1k · ₱₱ ₱1k–₱3k · ₱₱₱ ₱3k–₱8k · ₱₱₱₱ ₱8k+',
    );

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    const mainText = await page.locator('main').innerText();
    for (const banned of BANNED_ECOMMERCE_TERMS) {
      expect(mainText).not.toContain(banned);
    }

    // 1) Existing collector round-trip: /copilot -> /login -> /copilot with draft restored
    const draftPrompt = 'Fresh citrus pineapple dupe for Manila commute';
    await page.locator('[data-copilot-mode="dupe"]').click();
    await page.locator('[data-copilot-prompt="true"]').fill(draftPrompt);
    await page.locator('[data-copilot-wear="Commute / Heat"]').click();
    await page.locator('[data-copilot-price="₱₱"]').click();
    await page.locator('[data-copilot-submit="true"]').click();

    await expect(page).toHaveURL(/\/login\?next=%2Fcopilot/);
    await page.getByLabel('Email address').fill(existingEmail);
    await page.getByLabel('Password').fill(password);
    await page.locator('form button[type="submit"]').click();

    await expect(page).toHaveURL(/\/copilot(\?|$)/);
    await expect(page.locator('[data-copilot-mode="dupe"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.locator('[data-copilot-prompt="true"]')).toHaveValue(draftPrompt);
    await expect(page.locator('[data-copilot-wear="Commute / Heat"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.locator('[data-copilot-price="₱₱"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.locator('[data-copilot-submit="true"]')).toContainText('Find Matches');

    // 2) New account round-trip: /copilot -> /login (Create account) -> /onboarding -> /copilot with draft restored
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toBeVisible();

    await page.goto('/copilot', { waitUntil: 'load' });
    await expect(page.locator('[data-copilot-submit="true"]')).toContainText(
      'Sign in to Find Matches',
    );

    const onboardPrompt = 'Cozy rainy Tagaytay vanilla woody scent';
    await page.locator('[data-copilot-mode="dupe"]').click();
    await page.locator('[data-copilot-prompt="true"]').fill(onboardPrompt);
    await ensureFiltersOpen();
    await page.locator('[data-copilot-wear="Rainy / Cool"]').click();
    await page.locator('[data-copilot-price="₱₱₱"]').click();
    await page.locator('[data-copilot-submit="true"]').click();

    await expect(page).toHaveURL(/\/login\?next=%2Fcopilot/);
    await page.getByRole('tab', { name: 'Create account' }).click();
    const registerPanel = page.getByRole('tabpanel', { name: 'Create account' });
    await registerPanel.getByLabel('Display name').fill('New Copilot Collector');
    await registerPanel.getByLabel('Email address').fill(newEmail);
    await registerPanel.getByLabel('Password').fill(password);
    await registerPanel.getByRole('button', { name: /Create account/i }).click();

    await expect(page).toHaveURL(/\/onboarding\?next=%2Fcopilot/);
    await page.locator('#onboard-handle').fill(newHandle);
    await expect(
      page.locator('#onboard-handle-feedback .handle-status.is-available'),
    ).toContainText(`@${newHandle} is available`);
    await page.locator('.onboard-submit-btn').click();

    await expect(page).toHaveURL(/\/copilot(\?|$)/);
    await expect(page.locator('[data-copilot-mode="dupe"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.locator('[data-copilot-prompt="true"]')).toHaveValue(onboardPrompt);
    await expect(page.locator('[data-copilot-wear="Rainy / Cool"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.locator('[data-copilot-price="₱₱₱"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.locator('[data-copilot-submit="true"]')).toContainText('Find Matches');

    const unexpectedConsoleErrors = consoleErrors.filter(
      (msg) => !msg.includes('status of 422'),
    );
    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('runs Hybrid RRF (excluding Pending, indexing Reviews), 2-tap Add to Shelf, Zod rejection, sparse /recs bridge, and 5/day quota enforcement', async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
    const email = `copilot-e2e-${suffix}@fragaddict.test`;
    const handle = `copilote2e${suffix.slice(-6)}`;
    createdEmails.push(email);
    createdHandles.push(handle);

    const authRes = await page.request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: {
        email,
        name: 'Copilot E2E Collector',
        handle,
        displayName: 'Copilot E2E Collector',
      },
    });
    expect(authRes.status()).toBe(200);

    // 1. Create a Pending Catalog Submission with a unique token to prove Hybrid RRF never returns Pending entries.
    const pendingUniqueToken = `ZephyrPendingOnly${suffix}`;
    const pendingSubRes = await page.request.post('/api/catalog/submissions', {
      data: {
        houseMode: 'new',
        proposedHouseName: `Pending House ${suffix}`,
        proposedHouseOriginTier: 'Filipino Artisan',
        proposedHouseCountry: 'Philippines',
        name: pendingUniqueToken,
        concentration: 'EDP',
        priceTier: '₱₱',
        accords: ['Citrus', 'Woody'],
        notesTop: ['Calamansi'],
        notesHeart: ['Vetiver'],
        notesBase: ['Cedar'],
        description: `Unpublished pending fragrance ${pendingUniqueToken} for isolation verification.`,
        shelfStatus: 'Owned',
        bottleFormat: 'Full Bottle',
      },
    });
    expect(pendingSubRes.status()).toBe(201);

    // 2. Write a Review on a published fragrance with a distinctive phrase to prove Review text is indexed into pgvector + FTS.
    const catalogSearchRes = await page.request.get('/api/catalog/search?q=Woody+Sage');
    expect(catalogSearchRes.status()).toBe(200);
    const catalogSearchJson = await catalogSearchRes.json();
    const woodySage = (catalogSearchJson.items ?? []).find(
      (item: { slug: string }) => item.slug === 'scent-therapy-woody-sage',
    );
    expect(woodySage?.id).toBeTruthy();

    const uniqueReviewPhrase = `skywaypetrichor${suffix}`;
    const reviewRes = await page.request.post('/api/reviews', {
      data: {
        fragranceId: woodySage.id,
        rating: 5,
        wearContexts: ['Commute / Heat', 'Aircon / Office'],
        longevity: '6–8h',
        projection: 'Moderate',
        commentary: `Tested on humid Manila commute with ${uniqueReviewPhrase} freshness.`,
      },
    });
    expect([200, 201]).toContain(reviewRes.status());

    // Navigate to /copilot and verify 5 / 5 daily calls remaining
    await page.goto('/copilot', { waitUntil: 'load' });
    await expect(page.locator('[data-copilot-quota="true"]')).toContainText(
      '5 / 5 daily calls remaining',
    );

    // 3. Pending exclusion + Sparse match -> /recs bridge (0 calls consumed)
    await page.locator('[data-copilot-prompt="true"]').fill(pendingUniqueToken);
    await page.locator('[data-copilot-submit="true"]').click();
    await expect(page.locator('[data-copilot-sparse="true"]')).toBeVisible();
    await expect(page.locator('[data-copilot-results="true"]')).toHaveCount(0);
    await expect(page.locator('[data-copilot-quota="true"]')).toContainText(
      '5 / 5 daily calls remaining',
    );

    // Verify sparse CTA href bridges cleanly to /recs?compose=1&prompt=...
    const recCtaHref = await page
      .locator('[data-copilot-sparse="true"] [data-copilot-rec-cta="true"]')
      .getAttribute('href');
    expect(recCtaHref).toContain('/recs?');
    expect(recCtaHref).toContain('compose=1');
    expect(recCtaHref).toContain(pendingUniqueToken);

    // 4. Call #1: Query by the distinctive Review phrase -> proves aggregated Review impressions are indexed!
    await page
      .locator('[data-copilot-prompt="true"]')
      .fill(`Looking for ${uniqueReviewPhrase} humid Manila commute scent`);
    await page.locator('[data-copilot-submit="true"]').click();
    await expect(page.locator('[data-copilot-results="true"]')).toBeVisible();
    await expect(
      page.locator('[data-copilot-rec-slug="scent-therapy-woody-sage"]'),
    ).toBeVisible();
    await expect(page.locator('[data-copilot-quota="true"]')).toContainText(
      '4 / 5 daily calls remaining',
    );

    // 5. Call #2: Dupe Finder mode + clickable catalog cards + 2-tap Add to Shelf
    await page.locator('[data-copilot-mode="dupe"]').click();
    await page
      .locator('[data-copilot-prompt="true"]')
      .fill('Affordable smoky pineapple dupe for Creed Aventus');
    await page.locator('[data-copilot-submit="true"]').click();
    await expect(page.locator('[data-copilot-results="true"]')).toBeVisible();
    await expect(page.locator('[data-copilot-quota="true"]')).toContainText(
      '3 / 5 daily calls remaining',
    );

    const firstRecCard = page.locator('[data-copilot-rec-slug]').first();
    const firstRecSlug = await firstRecCard.getAttribute('data-copilot-rec-slug');
    expect(firstRecSlug).toBeTruthy();

    // Capture proof screenshot of live grounded Vibe / Dupe Finder results
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    const viewportTag = testInfo.project.name === 'mobile' ? 'mobile-390x844' : 'desktop-1440x900';
    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, `copilot-vibe-dupe-results-${viewportTag}.png`),
      fullPage: true,
    });

    // 2-tap Add to Shelf directly from the Copilot card
    const quickShelfBtn = firstRecCard.locator(`[data-quick-shelf="${firstRecSlug}"]`);
    await expect(quickShelfBtn).toHaveAttribute('data-on-shelf', 'false');
    await quickShelfBtn.click();
    const saveShelfBtn = page.getByRole('button', { name: /Save to Shelf/i });
    await expect(saveShelfBtn).toBeVisible();
    await saveShelfBtn.click();
    await expect(quickShelfBtn).toHaveAttribute('data-on-shelf', 'true');

    // 6. Call #3: Prove strict Zod grounding rejects hallucinated ID from mock LM
    await page
      .locator('[data-copilot-prompt="true"]')
      .fill('Smoky citrus scent [TEST_FORCE_HALLUCINATED_ID]');
    await page.locator('[data-copilot-submit="true"]').click();
    await expect(page.locator('[data-copilot-error="true"]')).toBeVisible();
    await expect(page.locator('[data-copilot-error="true"]')).toHaveAttribute(
      'data-error-code',
      'grounding_validation_failed',
    );
    await expect(page.locator('[data-copilot-results="true"]')).toHaveCount(0);
    await expect(page.locator('[data-copilot-quota="true"]')).toContainText(
      '2 / 5 daily calls remaining',
    );

    // 7. Calls #4 and #5: Exhaust daily quota and verify call #6 is cleanly blocked (UI + API 429)
    await page.locator('[data-copilot-mode="vibe"]').click();
    await page.locator('[data-copilot-prompt="true"]').fill('Warm vanilla praline date night');
    await page.locator('[data-copilot-submit="true"]').click();
    await expect(page.locator('[data-copilot-quota="true"]')).toContainText(
      '1 / 5 daily calls remaining',
    );

    await page.locator('[data-copilot-prompt="true"]').fill('Clean cedar grapefruit office scent');
    await page.locator('[data-copilot-submit="true"]').click();
    await expect(page.locator('[data-copilot-quota="true"]')).toContainText(
      '0 / 5 daily calls remaining',
    );
    await expect(page.locator('[data-copilot-quota-blocked="true"]')).toBeVisible();
    await expect(page.locator('[data-copilot-submit="true"]')).toBeDisabled();

    // Direct API call #6 must be blocked with HTTP 429
    const blockedRes = await page.request.post('/api/copilot/vibe-dupe', {
      data: {
        prompt: 'Fresh citrus scent for Manila commute',
        mode: 'vibe',
      },
    });
    expect(blockedRes.status()).toBe(429);
    const blockedBody = await blockedRes.json();
    expect(blockedBody.code).toBe('quota_exceeded');
    expect(blockedBody.quota.remaining).toBe(0);

    // 8. Verify navigating via sparse /recs bridge pre-fills Post Rec Request sheet
    await page.goto(recCtaHref!, { waitUntil: 'load' });
    await expect(page.locator('textarea')).toHaveValue(pendingUniqueToken);

    const unexpectedConsoleErrors = consoleErrors.filter(
      (msg) => !msg.includes('status of 422'),
    );
    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
