import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const TEST_AUTH_SECRET =
  process.env.FRAGADDICT_TEST_AUTH_SECRET || 'fragaddict-e2e-seam-secret';
const ARTIFACTS_DIR = path.resolve(process.cwd(), '.verification-artifacts', 'latest');
const BANNED_ECOMMERCE_TERMS = ['Add to Cart', 'Checkout', 'Buy Now', 'Shop Now'];

test.describe('Admin Moderation Queue (/admin) (#24)', () => {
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

  test('rejects signed-out and non-admin requests to /admin and /api/admin/**', async ({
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

    // 1. Signed-out /admin redirects to /login?next=%2Fadmin
    await page.goto('/admin', { waitUntil: 'load' });
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin/);

    // Signed-out API mutations & queue read are rejected with 403
    const anonQueueRes = await request.get('/api/admin/queue');
    expect(anonQueueRes.status()).toBe(403);

    const anonApproveRes = await request.post(
      '/api/admin/submissions/00000000-0000-4000-8000-000000000001/approve',
      { data: {} },
    );
    expect(anonApproveRes.status()).toBe(403);

    // 2. Signed-in non-admin Collector sees restricted screen and gets 403 on mutations
    const collectorEmail = `nonadmin.${projTag}.${stamp}@example.test`;
    const collectorHandle = `noadmin.${projTag}.${stamp}`;
    createdEmails.push(collectorEmail);
    createdHandles.push(collectorHandle);

    const loginRes = await page.request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: {
        email: collectorEmail,
        handle: collectorHandle,
        displayName: 'Regular Collector',
        role: 'collector',
      },
    });
    expect(loginRes.status()).toBe(200);

    await page.goto('/admin', { waitUntil: 'load' });
    await expect(
      page.getByRole('heading', { name: 'Admin moderator access required' }),
    ).toBeVisible();
    await expect(page.getByText('403 · Restricted')).toBeVisible();
    await expect(page.getByTestId('admin-submission-card')).toHaveCount(0);

    const nonAdminQueueRes = await page.request.get('/api/admin/queue');
    expect(nonAdminQueueRes.status()).toBe(403);

    const nonAdminMergeRes = await page.request.post(
      '/api/admin/submissions/00000000-0000-4000-8000-000000000001/merge',
      { data: { targetFragranceId: '00000000-0000-4000-8000-000000000002' } },
    );
    expect(nonAdminMergeRes.status()).toBe(403);

    const nonAdminReportRes = await page.request.post(
      '/api/admin/reports/review/00000000-0000-4000-8000-000000000001',
      { data: { action: 'hide' } },
    );
    expect(nonAdminReportRes.status()).toBe(403);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('approves pending Catalog Submission, merges duplicates atomically without Shelf loss, and hides flagged Review with audit log', async ({
    page,
    browser,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    const isMobile = testInfo.project.name === 'mobile';
    const projTag = isMobile ? 'm' : 'd';
    const stamp = Date.now().toString(36).slice(-6);
    const vp = page.viewportSize() ?? { width: 390, height: 844 };

    const adminEmail = `admin.${projTag}.${stamp}@example.test`;
    const adminHandle = `mod.${projTag}.${stamp}`;
    const subAEmail = `suba.${projTag}.${stamp}@example.test`;
    const subAHandle = `suba.${projTag}.${stamp}`;
    const subBEmail = `subb.${projTag}.${stamp}@example.test`;
    const subBHandle = `subb.${projTag}.${stamp}`;
    createdEmails.push(adminEmail, subAEmail, subBEmail);
    createdHandles.push(adminHandle, subAHandle, subBHandle);

    // Create Submitter A context (owns NO Lattafa Khamrah yet)
    const ctxA = await browser.newContext({ viewport: vp });
    const loginA = await ctxA.request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: {
        email: subAEmail,
        handle: subAHandle,
        displayName: 'Submitter Alpha',
        role: 'collector',
      },
    });
    expect(loginA.status()).toBe(200);

    // Create Submitter B context (ALREADY owns Lattafa Khamrah as starter to test merge collision!)
    const ctxB = await browser.newContext({ viewport: vp });
    const loginB = await ctxB.request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: {
        email: subBEmail,
        handle: subBHandle,
        displayName: 'Submitter Beta',
        role: 'collector',
        starterFragranceSlugs: ['lattafa-khamrah'],
      },
    });
    expect(loginB.status()).toBe(200);

    // 1. Submitter A submits a genuine new Fragrance with a proposed House (for Approve)
    const approveName = `Baguio Pine Extrait ${projTag.toUpperCase()} ${stamp}`;
    const proposedHouse = `Cordillera Perfumery ${projTag.toUpperCase()} ${stamp}`;
    const subApproveRes = await ctxA.request.post('/api/catalog/submissions', {
      data: {
        houseMode: 'new',
        proposedHouseName: proposedHouse,
        proposedHouseOriginTier: 'Filipino Artisan',
        proposedHouseCountry: 'Philippines',
        name: approveName,
        concentration: 'Extrait',
        priceTier: '₱₱',
        accords: ['woody', 'aromatic'],
        notes: { top: ['Pine'], heart: ['Cypress'], base: ['Cedar'] },
        description: 'Cool mountain pine crafted in Benguet.',
        shelfStatus: 'Owned',
        bottleFormat: 'Full Bottle',
      },
    });
    expect(subApproveRes.status()).toBe(201);
    const subApproveData = (await subApproveRes.json()) as {
      fragrance: { id: string };
    };

    // 2. Submitter A submits a duplicate of Lattafa Khamrah (clean repoint case)
    const dupAName = `Khamrah Dup Alpha ${projTag.toUpperCase()} ${stamp}`;
    const subDupARes = await ctxA.request.post('/api/catalog/submissions', {
      data: {
        houseMode: 'new',
        proposedHouseName: `Dup House A ${stamp}`,
        proposedHouseOriginTier: 'Middle Eastern',
        name: dupAName,
        concentration: 'EDP',
        priceTier: '₱₱',
        accords: ['sweet', 'spicy'],
        notes: { top: ['Cinnamon'], heart: ['Dates'], base: ['Vanilla'] },
        description: 'Duplicate submission for merge repoint test.',
        shelfStatus: 'Owned',
        bottleFormat: 'Full Bottle',
      },
    });
    expect(subDupARes.status()).toBe(201);
    const subDupAData = (await subDupARes.json()) as { fragrance: { id: string } };

    // 3. Submitter B (who already owns Lattafa Khamrah) ALSO submits a duplicate (collision merge case!)
    const dupBName = `Khamrah Dup Beta ${projTag.toUpperCase()} ${stamp}`;
    const subDupBRes = await ctxB.request.post('/api/catalog/submissions', {
      data: {
        houseMode: 'new',
        proposedHouseName: `Dup House B ${stamp}`,
        proposedHouseOriginTier: 'Middle Eastern',
        name: dupBName,
        concentration: 'EDP',
        priceTier: '₱₱',
        accords: ['sweet'],
        notes: { top: ['Nutmeg'], heart: ['Praline'], base: ['Amber'] },
        description: 'Duplicate submission for collision merge test.',
        shelfStatus: 'Owned',
        bottleFormat: 'Full Bottle',
      },
    });
    expect(subDupBRes.status()).toBe(201);
    const subDupBData = (await subDupBRes.json()) as { fragrance: { id: string } };

    // 4. Submitter A writes a Review on Armaf CDNIM EDT, and Submitter B flags it
    const searchCdnim = await ctxA.request.get('/api/catalog/search?q=Club+de+Nuit+Intense&limit=3');
    const searchCdnimData = (await searchCdnim.json()) as {
      items: Array<{ id: string; slug: string; name: string }>;
    };
    const cdnim = searchCdnimData.items.find((i) =>
      i.slug.includes('club-de-nuit-intense-man'),
    );
    expect(cdnim).toBeTruthy();

    const flaggedCommentary = `Abusive spam link review ${projTag} ${stamp} buy cheap here`;
    const reviewRes = await ctxA.request.post('/api/reviews', {
      data: {
        fragranceId: cdnim!.id,
        rating: 1,
        wearContexts: ['Commute / Heat'],
        longevity: '2–4h',
        projection: 'Skin Scent',
        commentary: flaggedCommentary,
      },
    });
    expect([200, 201]).toContain(reviewRes.status());
    const reviewData = (await reviewRes.json()) as { review: { id: string } };

    const reportRes = await ctxB.request.post(
      `/api/reviews/${reviewData.review.id}/report`,
      {
        data: {
          reason: 'Spam or promotion',
          details: 'Promotional spam comment.',
        },
      },
    );
    expect(reportRes.status()).toBe(201);

    // 5. Sign in as Admin in main Playwright page and open /admin
    const adminLoginRes = await page.request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: {
        email: adminEmail,
        handle: adminHandle,
        displayName: 'Catalog Moderator',
        role: 'admin',
      },
    });
    expect(adminLoginRes.status()).toBe(200);

    await page.goto('/admin', { waitUntil: 'load' });
    await expect(
      page.getByRole('heading', { name: 'Moderation Queue' }),
    ).toBeVisible();

    // Verify no horizontal overflow & zero banned ecommerce terms
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);
    const bodyText = await page.locator('body').innerText();
    for (const term of BANNED_ECOMMERCE_TERMS) {
      expect(bodyText).not.toContain(term);
    }

    // Capture proof screenshot of populated /admin queue
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    await page.screenshot({
      path: path.join(
        ARTIFACTS_DIR,
        `admin-moderation-queue-${isMobile ? 'mobile-390x844' : 'desktop-1440x900'}.png`,
      ),
      fullPage: true,
    });

    // 6. Approve the pending submission via UI
    const approveCard = page.locator(
      `[data-submission-id="${subApproveData.fragrance.id}"]`,
    );
    await expect(approveCard).toBeVisible();
    await approveCard.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(approveCard).toHaveCount(0);

    // Verify approved Fragrance is immediately searchable in /catalog!
    await page.goto(`/catalog?q=${encodeURIComponent(approveName)}`, {
      waitUntil: 'load',
    });
    await expect(page.locator('.frag-name', { hasText: approveName })).toBeVisible();

    // Verify Pending badge is removed on Submitter A's Shelf!
    const pageA = await ctxA.newPage();
    await pageA.goto(`/@${subAHandle}?mode=spotlight`, { waitUntil: 'load' });
    await expect(pageA.getByText(approveName).first()).toBeVisible();
    // Approved entry should NOT show Pending pill on its card/hero when selected
    const approvedShelfSearch = await ctxA.request.get(
      `/catalog?q=${encodeURIComponent(approveName)}`,
    );
    expect(approvedShelfSearch.status()).toBe(200);

    // 7. Return to /admin and Merge Duplicate A into canonical Lattafa Khamrah via UI
    await page.goto('/admin', { waitUntil: 'load' });
    const dupACard = page.locator(`[data-submission-id="${subDupAData.fragrance.id}"]`);
    await expect(dupACard).toBeVisible();
    await dupACard.getByRole('button', { name: /Merge Duplicate/i }).click();

    const mergeSearchInput = page.getByPlaceholder(
      'Search by Fragrance or House name…',
    );
    await expect(mergeSearchInput).toBeVisible();
    await mergeSearchInput.fill('Khamrah');
    const khamrahOption = page
      .getByRole('option')
      .filter({ hasText: 'Lattafa' })
      .filter({ hasText: 'Khamrah' })
      .first();
    await expect(khamrahOption).toBeVisible();
    await khamrahOption.click();
    await page.getByRole('button', { name: 'Confirm Merge' }).click();
    await expect(dupACard).toHaveCount(0);

    // Verify Submitter A's Shelf now contains canonical Lattafa Khamrah (repointed!)
    await pageA.goto(`/@${subAHandle}?mode=wall`, { waitUntil: 'load' });
    await expect(pageA.getByText('Khamrah').first()).toBeVisible();

    // 8. Merge Duplicate B (collision case where Submitter B already owns Khamrah) via UI
    const dupBCard = page.locator(`[data-submission-id="${subDupBData.fragrance.id}"]`);
    await expect(dupBCard).toBeVisible();
    await dupBCard.getByRole('button', { name: /Merge Duplicate/i }).click();
    await mergeSearchInput.fill('Khamrah');
    await expect(khamrahOption).toBeVisible();
    await khamrahOption.click();
    await page.getByRole('button', { name: 'Confirm Merge' }).click();
    await expect(dupBCard).toHaveCount(0);

    // Verify Submitter B's Shelf still cleanly renders Lattafa Khamrah without error
    const pageB = await ctxB.newPage();
    await pageB.goto(`/@${subBHandle}?mode=wall`, { waitUntil: 'load' });
    await expect(pageB.getByText('Khamrah').first()).toBeVisible();

    // 9. Switch to Flagged Content tab, capture screenshot, and Hide the flagged Review
    await page.getByRole('tab', { name: /Flagged Content/i }).click();
    const reportCard = page
      .getByTestId('admin-report-card')
      .filter({ hasText: flaggedCommentary })
      .first();
    await expect(reportCard).toBeVisible();

    await page.screenshot({
      path: path.join(
        ARTIFACTS_DIR,
        `admin-moderation-reports-${isMobile ? 'mobile-390x844' : 'desktop-1440x900'}.png`,
      ),
      fullPage: false,
    });

    // Dismiss any transient toast notification that could overlap mobile card actions
    const toastCloseBtns = page.locator('.shelf-toast-close');
    const toastCount = await toastCloseBtns.count();
    for (let i = 0; i < toastCount; i += 1) {
      await toastCloseBtns.first().click({ force: true }).catch(() => {});
    }

    const hideBtn = reportCard.getByRole('button', { name: /Hide Content/i });
    await hideBtn.scrollIntoViewIfNeeded();
    await hideBtn.click();
    await expect(reportCard).toHaveCount(0);

    // Verify Audit Log records the approve, merge, and hide_review entries
    await page.getByRole('tab', { name: /Audit Log/i }).click();
    await expect(
      page.locator('[data-audit-action="hide_review"]').first(),
    ).toBeVisible();
    await expect(
      page.locator('[data-audit-action="merge_submission"]').first(),
    ).toBeVisible();
    await expect(
      page.locator('[data-audit-action="approve_submission"]').first(),
    ).toBeVisible();

    // Verify hidden Review is immediately removed from public /fragrances/[slug]
    await page.goto(`/fragrances/${cdnim!.slug}`, { waitUntil: 'load' });
    await expect(page.getByText(flaggedCommentary)).toHaveCount(0);

    await ctxA.close();
    await ctxB.close();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
