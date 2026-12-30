import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const TEST_AUTH_SECRET =
  process.env.FRAGADDICT_TEST_AUTH_SECRET || 'fragaddict-e2e-seam-secret';
const BANNED_ECOMMERCE_TERMS = ['Add to Cart', 'Checkout', 'Buy Now', 'Shop Now'];
const ARTIFACTS_DIR = path.resolve(process.cwd(), '.verification-artifacts', 'latest');
const SEEDED_REC_ID = 'a5000001-0000-4000-8000-000000000001';

test.describe('Human-Only Rec Requests (/recs, /recs/[id]) with Catalog-Linked Replies (#25)', () => {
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

  test('loads /recs and /recs/[id] publicly without login, filters by Wear Context & Price Tier, and redirects signed-out mutations', async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.goto('/recs', { waitUntil: 'load' });
    await expect(page.getByRole('heading', { name: 'Rec Requests', level: 1 })).toBeVisible();
    await expect(page.locator('[data-human-only-notice="true"]')).toContainText(
      '100% Human Replies',
    );
    const isMobile = testInfo.project.name === 'mobile';
    const priceTierLegend = page.locator(
      isMobile
        ? '[data-price-tier-legend="true"][data-price-tier-legend-viewport="mobile"]'
        : '[data-price-tier-legend="true"][data-price-tier-legend-viewport="desktop"]',
    );
    await expect(priceTierLegend).toBeVisible();
    await expect(priceTierLegend).toContainText(
      '₱ <₱1k · ₱₱ ₱1k–₱3k · ₱₱₱ ₱3k–₱8k · ₱₱₱₱ ₱8k+',
    );
    await expect(page.locator('[data-rec-card-id]')).toHaveCount(3);

    // Zero horizontal overflow & non-ecommerce boundary
    const feedOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(feedOverflow).toBe(false);
    const feedText = await page.locator('main').innerText();
    for (const banned of BANNED_ECOMMERCE_TERMS) {
      expect(feedText).not.toContain(banned);
    }

    // Filter by Wear Context + positive matching Price Tier (₱₱)
    if (isMobile) {
      await page.locator('[data-rec-wear-select="true"]').click();
      await page.getByRole('option', { name: 'Commute / Heat', exact: true }).click();
    } else {
      await page.locator('[data-rec-wear-filter="Commute / Heat"]').click();
    }
    await expect(page).toHaveURL(/wearContext=Commute/);
    await expect(page.locator('[data-rec-card-id]')).toHaveCount(1);
    await expect(page.locator(`[data-rec-card-id="${SEEDED_REC_ID}"]`)).toBeVisible();

    if (isMobile) {
      await page.locator('[data-rec-price-select="true"]').click();
      await page.getByRole('option', { name: '₱₱ (₱1k–₱3k)', exact: true }).click();
    } else {
      await page.locator('[data-rec-price-filter="₱₱"]').click();
    }
    await expect(page).toHaveURL(/priceTier=/);
    await expect(page.locator('[data-rec-card-id]')).toHaveCount(1);
    await expect(page.locator(`[data-rec-card-id="${SEEDED_REC_ID}"]`)).toBeVisible();

    // Compose with Price Tier filter that yields empty state, then clear
    if (isMobile) {
      await page.locator('[data-rec-price-select="true"]').click();
      await page.getByRole('option', { name: '₱₱₱₱ (₱8k+)', exact: true }).click();
    } else {
      await page.locator('[data-rec-price-filter="₱₱₱₱"]').click();
    }
    await expect(page.locator('[data-recs-empty="true"]')).toBeVisible();
    await page.getByRole('link', { name: 'Clear all filters' }).click();
    await expect(page).toHaveURL(/\/recs$/);
    await expect(page.locator('[data-rec-card-id]')).toHaveCount(3);

    // Signed-out click on Post Rec Request redirects to /login?next=/recs
    await page.locator('[data-post-rec-btn="true"]').click();
    await expect(page).toHaveURL(/\/login\?next=%2Frecs/);

    // Public load of seeded /recs/[id]
    await page.goto(`/recs/${SEEDED_REC_ID}`, { waitUntil: 'load' });
    await expect(page.locator('[data-rec-detail-id]')).toBeVisible();
    await expect(page.locator('[data-shelf-snapshot="true"]')).toContainText(
      'Public Owned Shelf Snapshot',
    );
    await expect(page.locator('[data-tagged-fragrance="scent-therapy-woody-sage"]')).toBeVisible();

    // Signed-out click on 1-click Add to Wishlist redirects cleanly with return path
    await page.locator('[data-wishlist-btn="scent-therapy-woody-sage"]').click();
    await expect(page).toHaveURL(
      new RegExp(`/login\\?next=${encodeURIComponent(`/recs/${SEEDED_REC_ID}`)}`),
    );

    // Signed-out click on Helpful upvote redirects cleanly with return path
    await page.goto(`/recs/${SEEDED_REC_ID}`, { waitUntil: 'load' });
    await page.locator('[data-upvote-reply-id]').first().click();
    await expect(page).toHaveURL(
      new RegExp(`/login\\?next=${encodeURIComponent(`/recs/${SEEDED_REC_ID}`)}`),
    );

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('supports posting with Owned Shelf snapshot (private-note isolated), ComboboxChips catalog-linked replies, upvoting, picking, 1-click Wishlist, and reporting', async ({
    page,
    browser,
    request,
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

    const emailA = `rec.a.${projTag}.${stamp}@example.test`;
    const handleA = `reca.${projTag}.${stamp}`;
    const emailB = `rec.b.${projTag}.${stamp}@example.test`;
    const handleB = `recb.${projTag}.${stamp}`;
    createdEmails.push(emailA, emailB);
    createdHandles.push(handleA, handleB);

    const secretNote = `SECRET_REC_SHELF_NOTE_${projTag}_${stamp}_DO_NOT_LEAK`;

    // 1. Sign in Collector A with 1 Owned bottle + 1 Wishlist bottle (Owned carries a secret privateNote)
    const loginARes = await page.request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: {
        email: emailA,
        handle: handleA,
        displayName: 'Requester Alpha',
      },
    });
    expect(loginARes.status()).toBe(200);

    // Fetch two published fragrance IDs via public catalog search
    const searchOwnedRes = await request.get('/api/catalog/search?q=woody+sage&limit=3');
    expect(searchOwnedRes.status()).toBe(200);
    const searchOwnedData = (await searchOwnedRes.json()) as {
      items: Array<{ id: string; slug: string; name: string }>;
    };
    const ownedFrag = searchOwnedData.items.find(
      (i) => i.slug === 'scent-therapy-woody-sage',
    );
    expect(ownedFrag).toBeTruthy();

    const searchWishRes = await request.get('/api/catalog/search?q=ulan&limit=3');
    const searchWishData = (await searchWishRes.json()) as {
      items: Array<{ id: string; slug: string; name: string }>;
    };
    const wishlistFrag = searchWishData.items.find(
      (i) => i.slug === 'simoy-ng-haraya-ulan',
    );
    expect(wishlistFrag).toBeTruthy();

    // Save Owned entry WITH privateNote, and Wishlist entry (must NOT appear in Owned snapshot!)
    const saveOwnedRes = await page.request.post('/api/shelf/entries', {
      data: {
        fragranceId: ownedFrag!.id,
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        privateNote: secretNote,
      },
    });
    expect(saveOwnedRes.status()).toBe(201);

    const saveWishRes = await page.request.post('/api/shelf/entries', {
      data: {
        fragranceId: wishlistFrag!.id,
        status: 'Wishlist',
        bottleFormat: 'Decant',
      },
    });
    expect(saveWishRes.status()).toBe(201);

    // 2. Open Post Rec Request ResponsiveSheet on /recs
    await page.goto('/recs', { waitUntil: 'load' });
    await page.locator('[data-post-rec-btn="true"]').click();

    const expectedSheetKind = isMobile ? 'drawer' : 'dialog';
    const sheetPopup = page.locator(`[data-responsive-sheet="${expectedSheetKind}"]`);
    await expect(sheetPopup).toBeVisible();

    // Mobile input >= 16px & zero horizontal overflow
    const promptFontSize = await sheetPopup
      .locator('textarea')
      .evaluate((el) => Number.parseFloat(window.getComputedStyle(el).fontSize));
    expect(promptFontSize).toBeGreaterThanOrEqual(16);

    const textInputFontSize = await sheetPopup
      .locator('input[type="text"]')
      .first()
      .evaluate((el) => Number.parseFloat(window.getComputedStyle(el).fontSize));
    expect(textInputFontSize).toBeGreaterThanOrEqual(16);

    const sheetOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(sheetOverflow).toBe(false);

    // Fill Rec Request
    const promptText = `Need an evening gourmand or smoky scent for Manila date nights (${stamp}) that stays balanced.`;
    await sheetPopup.locator('textarea').fill(promptText);
    await sheetPopup.getByRole('button', { name: 'Night Out / Date' }).click();
    await sheetPopup
      .getByRole('group', { name: 'Price Tier budget' })
      .getByRole('button', { name: /₱₱\s*₱1,000/ })
      .click();
    await sheetPopup.getByLabel('Preferred notes (optional)').fill('cinnamon, vanilla, birch');
    await sheetPopup.getByLabel('Notes to avoid (optional)').fill('heavy marine');

    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, `rec-requests-post-sheet-${testInfo.project.name}.png`),
      fullPage: false,
    });

    await sheetPopup.getByRole('button', { name: 'Post Rec Request' }).click();
    await expect(page).toHaveURL(/\/recs\/[0-9a-f-]{36}$/);

    const recUrl = new URL(page.url()).pathname;
    const recId = recUrl.split('/').pop()!;

    // Verify Owned Shelf snapshot attached (Owned included, Wishlist excluded, zero AI replies)
    await expect(page.locator('[data-rec-detail-id]')).toContainText(promptText);
    await expect(
      page.locator('[data-snapshot-slug="scent-therapy-woody-sage"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-snapshot-slug="simoy-ng-haraya-ulan"]'),
    ).toHaveCount(0);
    await expect(page.locator('[data-replies-empty="true"]')).toBeVisible();
    await expect(page.locator('main')).toContainText('Human Replies (0)');

    // Verify private note is strictly excluded from /recs and /recs/[id] HTML & RSC for anonymous visitors
    for (const checkPath of ['/recs', recUrl]) {
      const anonHtml = await (await request.get(checkPath)).text();
      expect(anonHtml).not.toContain(secretNote);

      const anonRsc = await (
        await request.get(checkPath, {
          headers: { RSC: '1', Accept: 'text/x-component' },
        })
      ).text();
      expect(anonRsc).not.toContain(secretNote);
    }

    // 3. Collector B visits /recs/[id], verifies private-note isolation, replies via ComboboxChips
    const contextB = await browser.newContext(
      isMobile
        ? { viewport: { width: 390, height: 844 } }
        : { viewport: { width: 1440, height: 900 } },
    );
    const pageB = await contextB.newPage();
    try {
      const loginBRes = await pageB.request.post('/api/test/auth/session', {
        headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
        data: {
          email: emailB,
          handle: handleB,
          displayName: 'Responder Beta',
        },
      });
      expect(loginBRes.status()).toBe(200);

      // Private-note isolation for secondary signed-in Collector B (HTML + RSC)
      const bHtml = await (await pageB.request.get(recUrl)).text();
      expect(bHtml).not.toContain(secretNote);
      const bRsc = await (
        await pageB.request.get(recUrl, {
          headers: { RSC: '1', Accept: 'text/x-component' },
        })
      ).text();
      expect(bRsc).not.toContain(secretNote);

      await pageB.goto(recUrl, { waitUntil: 'load' });

      // Server-side validation guards: 0 fragrances, >3 fragrances (4 valid IDs), or invalid UUID rejected with 400
      const zeroFragRes = await pageB.request.post(`/api/recs/${recId}/replies`, {
        data: {
          fragranceIds: [],
          explanation: 'Attempt without any catalog-linked fragrance.',
        },
      });
      expect(zeroFragRes.status()).toBe(400);

      const fourSearchRes = await request.get('/api/catalog/search?q=edp&limit=6');
      const fourSearchData = (await fourSearchRes.json()) as {
        items: Array<{ id: string }>;
      };
      if (fourSearchData.items.length >= 4) {
        const tooManyFragRes = await pageB.request.post(`/api/recs/${recId}/replies`, {
          data: {
            fragranceIds: fourSearchData.items.slice(0, 4).map((i) => i.id),
            explanation: 'Attempt tagging four published fragrances should fail validation.',
          },
        });
        expect(tooManyFragRes.status()).toBe(400);
      }

      const fakeFragRes = await pageB.request.post(`/api/recs/${recId}/replies`, {
        data: {
          fragranceIds: ['00000000-0000-4000-8000-000000000999'],
          explanation: 'Attempt with non-existent fragrance UUID.',
        },
      });
      expect(fakeFragRes.status()).toBe(400);

      // Tag 3 Fragrances using Base UI ComboboxChips (including typo "kamrah", alias "cdnim", and Collector A's Owned bottle)
      const comboboxInput = pageB.getByRole('combobox', {
        name: /Search and tag 1 to 3 published Fragrances/i,
      });
      const comboboxFontSize = await comboboxInput.evaluate((el) =>
        Number.parseFloat(window.getComputedStyle(el).fontSize),
      );
      expect(comboboxFontSize).toBeGreaterThanOrEqual(16);

      await comboboxInput.click();
      await comboboxInput.fill('kamrah');
      const khamrahOption = pageB.locator('[data-combobox-option="lattafa-khamrah"]');
      await expect(khamrahOption).toBeVisible();
      await khamrahOption.click();
      await expect(pageB.locator('[data-tagged-chip="lattafa-khamrah"]')).toBeVisible();

      // Tag 2nd Fragrance via alias search ("cdnim")
      await comboboxInput.fill('cdnim');
      const cdnimOption = pageB.locator(
        '[data-combobox-option="armaf-club-de-nuit-intense-man-edt"]',
      );
      await expect(cdnimOption).toBeVisible();
      await cdnimOption.click();
      await expect(
        pageB.locator('[data-tagged-chip="armaf-club-de-nuit-intense-man-edt"]'),
      ).toBeVisible();

      // Tag 3rd Fragrance ("woody sage", which Collector A already Owns) & verify 3-item cap disables 4th options
      await comboboxInput.fill('woody sage');
      const woodyOption = pageB.locator('[data-combobox-option="scent-therapy-woody-sage"]');
      await expect(woodyOption).toBeVisible();
      await woodyOption.click();
      await expect(
        pageB.locator('[data-tagged-chip="scent-therapy-woody-sage"]'),
      ).toBeVisible();
      await expect(pageB.locator('[data-combobox-count="3"]')).toBeVisible();

      await comboboxInput.fill('ulan');
      await expect(
        pageB.locator('[data-combobox-option="simoy-ng-haraya-ulan"]'),
      ).toHaveAttribute('data-disabled', '');

      // Verify chip removal & re-adding works cleanly
      await pageB
        .locator('[data-tagged-chip="scent-therapy-woody-sage"] button')
        .click();
      await expect(pageB.locator('[data-combobox-count="2"]')).toBeVisible();

      await comboboxInput.fill('woody sage');
      await expect(woodyOption).toBeVisible();
      await woodyOption.click();
      await expect(pageB.locator('[data-combobox-count="3"]')).toBeVisible();

      await pageB
        .locator('[data-rec-reply-form="true"] textarea')
        .fill(
          'Khamrah brings warm cinnamon-praline depth for cool indoor dates, while CDNIM EDT adds smoky birch contrast that complements your Woody Sage.',
        );

      await pageB.locator('[data-submit-reply-btn="true"]').click();

      const replyCardOnB = pageB.locator(`[data-rec-reply-handle="${handleB}"]`);
      await expect(replyCardOnB).toBeVisible();
      await expect(
        replyCardOnB.locator('[data-tagged-fragrance="lattafa-khamrah"]'),
      ).toBeVisible();
      await expect(
        replyCardOnB.locator(
          '[data-tagged-fragrance="armaf-club-de-nuit-intense-man-edt"]',
        ),
      ).toBeVisible();

      const replyId = await replyCardOnB.getAttribute('data-rec-reply-id');
      expect(replyId).toBeTruthy();

      // Non-requester cannot see Pick button and API forbids it (403)
      await expect(replyCardOnB.locator('[data-pick-reply-id]')).toHaveCount(0);
      const forbiddenPickRes = await pageB.request.post(
        `/api/recs/replies/${replyId}/pick`,
      );
      expect(forbiddenPickRes.status()).toBe(403);

      // Self-report is forbidden (400)
      const selfReportRes = await pageB.request.post(
        `/api/recs/replies/${replyId}/report`,
        { data: { reason: 'Spam or promotion' } },
      );
      expect(selfReportRes.status()).toBe(400);

      // 4. Collector A reloads /recs/[id]: upvotes, marks Picked / Helpful, 1-click saves to Wishlist, reports
      await page.reload({ waitUntil: 'load' });
      const replyCardOnA = page.locator(`[data-rec-reply-handle="${handleB}"]`);
      await expect(replyCardOnA).toBeVisible();

      // Upvote reply + toggle off + re-upvote (atomic without duplicate inflation)
      const upvoteBtn = replyCardOnA.locator(`[data-upvote-reply-id="${replyId}"]`);
      await upvoteBtn.click();
      await expect(upvoteBtn).toHaveAttribute('aria-pressed', 'true');
      await expect(upvoteBtn).toContainText('Helpful · 1');

      await upvoteBtn.click();
      await expect(upvoteBtn).toHaveAttribute('aria-pressed', 'false');
      await expect(upvoteBtn).not.toContainText('· 1');

      await upvoteBtn.click();
      await expect(upvoteBtn).toHaveAttribute('aria-pressed', 'true');
      await expect(upvoteBtn).toContainText('Helpful · 1');

      // Mark Picked / Helpful -> toggle off -> re-pick
      const pickBtn = replyCardOnA.locator(`[data-pick-reply-id="${replyId}"]`);
      await pickBtn.click();
      await expect(pickBtn).toHaveAttribute('aria-pressed', 'true');
      await expect(replyCardOnA.locator('[data-picked-badge="true"]')).toBeVisible();

      await pickBtn.click();
      await expect(pickBtn).toHaveAttribute('aria-pressed', 'false');
      await expect(replyCardOnA.locator('[data-picked-badge="true"]')).toHaveCount(0);

      await pickBtn.click();
      await expect(pickBtn).toHaveAttribute('aria-pressed', 'true');
      await expect(replyCardOnA.locator('[data-picked-badge="true"]')).toBeVisible();

      // Existing Owned Fragrance renders non-destructive "On Shelf · Owned" state (no Add to Wishlist button)
      await expect(
        replyCardOnA.locator(
          '[data-wishlist-state="owned"][data-wishlist-slug="scent-therapy-woody-sage"]',
        ),
      ).toBeVisible();
      await expect(
        replyCardOnA.locator('[data-wishlist-btn="scent-therapy-woody-sage"]'),
      ).toHaveCount(0);

      // Server-side createOnly guard keeps existing Owned entry untouched (never downgraded to Wishlist)
      const nonDestructiveRes = await page.request.post('/api/shelf/entries', {
        data: {
          fragranceId: ownedFrag!.id,
          status: 'Wishlist',
          bottleFormat: 'Full Bottle',
          createOnly: true,
        },
      });
      expect(nonDestructiveRes.status()).toBe(200);
      const nonDestructivePayload = (await nonDestructiveRes.json()) as {
        created: boolean;
        entry: { status: string };
      };
      expect(nonDestructivePayload.created).toBe(false);
      expect(nonDestructivePayload.entry.status).toBe('Owned');

      // 1-click Add to Wishlist on Lattafa Khamrah
      const wishlistBtn = replyCardOnA.locator('[data-wishlist-btn="lattafa-khamrah"]');
      await wishlistBtn.click();
      await expect(
        replyCardOnA.locator(
          '[data-wishlist-state="wishlist"][data-wishlist-slug="lattafa-khamrah"]',
        ),
      ).toBeVisible();

      // Reload confirms upvote, Picked / Helpful, and Wishlist state all persisted
      await page.reload({ waitUntil: 'load' });
      const reloadedReply = page.locator(`[data-rec-reply-handle="${handleB}"]`);
      await expect(
        reloadedReply.locator(`[data-upvote-reply-id="${replyId}"]`),
      ).toContainText('Helpful · 1');
      await expect(reloadedReply.locator('[data-picked-badge="true"]')).toBeVisible();
      await expect(
        reloadedReply.locator(
          '[data-wishlist-state="wishlist"][data-wishlist-slug="lattafa-khamrah"]',
        ),
      ).toBeVisible();

      // Capture populated live thread screenshot
      await page.screenshot({
        path: path.join(ARTIFACTS_DIR, `rec-requests-thread-live-${testInfo.project.name}.png`),
        fullPage: true,
      });

      // Confirm Khamrah landed on Collector A's Wishlist Shelf
      await page.goto(`/@${handleA}?tab=Wishlist`, { waitUntil: 'load' });
      await expect(page.locator('main')).toContainText('Khamrah');

      // Return to thread and verify Report Reply flow + duplicate 409 guard
      await page.goto(recUrl, { waitUntil: 'load' });
      const reportBtn = page.locator(`[data-report-reply-id="${replyId}"]`);
      await reportBtn.click();
      const reportSheet = page
        .locator(`[data-responsive-sheet="${expectedSheetKind}"]`)
        .last();
      await expect(reportSheet).toBeVisible();
      await reportSheet.getByRole('button', { name: 'Off-topic or unhelpful' }).click();
      await reportSheet.getByRole('button', { name: 'Submit Report' }).click();
      await expect(reportSheet).toBeHidden();
      await expect(reportBtn).toContainText('Reported');
      await expect(reportBtn).toBeDisabled();

      const dupReportRes = await page.request.post(
        `/api/recs/replies/${replyId}/report`,
        { data: { reason: 'Spam or promotion' } },
      );
      expect(dupReportRes.status()).toBe(409);

      // Non-ecommerce check on live populated thread
      const threadText = await page.locator('main').innerText();
      for (const banned of BANNED_ECOMMERCE_TERMS) {
        expect(threadText).not.toContain(banned);
      }
      expect(threadText).not.toContain(secretNote);
    } finally {
      await contextB.close().catch(() => {});
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
