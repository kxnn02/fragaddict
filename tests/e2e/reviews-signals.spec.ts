import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const TEST_AUTH_SECRET =
  process.env.FRAGADDICT_TEST_AUTH_SECRET || 'fragaddict-e2e-seam-secret';
const BANNED_ECOMMERCE_TERMS = ['Add to Cart', 'Checkout', 'Buy Now', 'Shop Now'];
const ARTIFACTS_DIR = path.resolve(process.cwd(), '.verification-artifacts', 'latest');
const TARGET_SLUG = 'armaf-club-de-nuit-intense-man-edt';
const TARGET_URL = `/fragrances/${TARGET_SLUG}`;

test.describe('Editable Tropical Reviews, Automatic Ownership Badges & Community Signals (#22)', () => {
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

  test('redirects signed-out visitors to /login?next=... when clicking Write Review, Rate closeness, or Similarity Vote', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.goto(TARGET_URL, { waitUntil: 'load' });
    await page.locator('[data-write-review-btn="true"]').first().click();
    await expect(page).toHaveURL(
      new RegExp(`/login\\?next=${encodeURIComponent(TARGET_URL)}`),
    );

    await page.goto(TARGET_URL, { waitUntil: 'load' });
    await page.locator('[data-rate-link-id]').first().click();
    await expect(page).toHaveURL(
      new RegExp(`/login\\?next=${encodeURIComponent(TARGET_URL)}`),
    );

    await page.goto(TARGET_URL, { waitUntil: 'load' });
    await page.locator('[data-similarity-toggle]').first().click();
    await expect(page).toHaveURL(
      new RegExp(`/login\\?next=${encodeURIComponent(TARGET_URL)}`),
    );

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('supports editable reviews, live aggregates, automatic ownership badge sync, filters, signals, reporting, and private-note isolation', async ({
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

    const emailA = `rev.a.${projTag}.${stamp}@example.test`;
    const handleA = `reva.${projTag}.${stamp}`;
    const emailB = `rev.b.${projTag}.${stamp}@example.test`;
    const handleB = `revb.${projTag}.${stamp}`;
    createdEmails.push(emailA, emailB);
    createdHandles.push(handleA, handleB);

    const secretNote = `SECRET_REVIEWER_NOTE_${projTag}_${stamp}_DO_NOT_LEAK`;

    // 1. Sign in Collector A (no Shelf Entry yet)
    const loginARes = await page.request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: {
        email: emailA,
        handle: handleA,
        displayName: 'Reviewer Alpha',
      },
    });
    expect(loginARes.status()).toBe(200);

    await page.goto(TARGET_URL, { waitUntil: 'load' });

    // 0-review state shows Estimated fit pills + inline Log the first PH wear report CTA (#52)
    await expect(page.locator('[data-wear-telemetry="estimated"]')).toBeVisible();
    await expect(page.locator('[data-wear-telemetry="live"]')).toHaveCount(0);

    // Open Write Review ResponsiveSheet via the inline Log the first PH wear report CTA
    await page.locator('[data-log-first-report-btn="true"]').click();
    const expectedSheetKind = isMobile ? 'drawer' : 'dialog';
    const sheetPopup = page.locator(`[data-responsive-sheet="${expectedSheetKind}"]`);
    await expect(sheetPopup).toBeVisible();

    // Mobile input >= 16px check & zero horizontal overflow
    const textareaFontSize = await sheetPopup.locator('textarea').evaluate((el) => {
      return Number.parseFloat(window.getComputedStyle(el).fontSize);
    });
    expect(textareaFontSize).toBeGreaterThanOrEqual(16);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    // Verify Post Review lives inside ResponsiveSheet's sticky footer slot (.rsheet-foot .rsheet-foot-row)
    const stickyFooter = sheetPopup.locator('.rsheet-foot .rsheet-foot-row');
    await expect(stickyFooter).toBeVisible();
    const postReviewBtn = stickyFooter.getByRole('button', { name: 'Post Review' });
    await expect(postReviewBtn).toBeVisible();
    await expect(sheetPopup.locator('.rsheet-body button[type="submit"]')).toHaveCount(0);
    const footerAlignment = await stickyFooter.evaluate((row) => {
      const btn = row.querySelector('button[type="submit"]');
      if (!btn) return null;
      const rowRect = row.getBoundingClientRect();
      const btnRect = btn.getBoundingClientRect();
      return {
        rightDelta: Math.abs(rowRect.right - btnRect.right),
        withinViewport: btnRect.bottom <= window.innerHeight && btnRect.top >= 0,
      };
    });
    expect(footerAlignment).not.toBeNull();
    expect(footerAlignment!.rightDelta).toBeLessThanOrEqual(2);
    expect(footerAlignment!.withinViewport).toBe(true);

    // Fill initial review (rating 4, Commute / Heat + Aircon / Office, 6–8h, Strong)
    await sheetPopup.getByRole('group', { name: 'Review rating' }).getByRole('button', { name: '4' }).click();
    await sheetPopup.getByRole('button', { name: 'Aircon / Office' }).click();
    await sheetPopup.getByRole('button', { name: '6–8h' }).click();
    await sheetPopup.getByRole('button', { name: 'Strong' }).click();
    await sheetPopup
      .locator('textarea')
      .fill('Sharp citrus opening that holds up well through BGC commute and office aircon.');

    // Capture proof screenshot of the open ReviewSheet
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, `reviews-signals-sheet-${testInfo.project.name}.png`),
      fullPage: false,
    });

    await sheetPopup.getByRole('button', { name: 'Post Review' }).click();
    await expect(sheetPopup).toBeHidden();

    // Verify immediate aggregate updates (switches from Estimated fit pills to live consensus bars)
    await expect(page.locator('[data-wear-telemetry="live"]')).toBeVisible();
    await expect(page.locator('[data-wear-telemetry="estimated"]')).toHaveCount(0);
    await expect(page.locator('[data-community-rating="live"]')).toContainText('4.0 / 5 (1)');
    await expect(page.locator('[data-wear-bar="Commute / Heat"]')).toContainText('100%');
    await expect(page.locator('[data-wear-bar="Aircon / Office"]')).toContainText('100%');
    await expect(page.locator('[data-perf-strip="longevity"]')).toContainText('6–8h');
    await expect(page.locator('[data-perf-strip="projection"]')).toContainText('Strong');

    const reviewCardA = page.locator(`[data-review-handle="${handleA}"]`);
    await expect(reviewCardA).toBeVisible();
    await expect(reviewCardA).toContainText('Sharp citrus opening');
    await expect(reviewCardA.locator('.ownership-badge')).toHaveCount(0);

    // 2. Edit in place (second submit updates existing record, no duplicate)
    await page.locator('[data-write-review-btn="true"]').first().click();
    await expect(sheetPopup).toBeVisible();
    await sheetPopup.getByRole('group', { name: 'Review rating' }).getByRole('button', { name: '5' }).click();
    // Uncheck Commute / Heat and Aircon / Office, select Night Out / Date
    await sheetPopup.getByRole('button', { name: 'Commute / Heat' }).click();
    await sheetPopup.getByRole('button', { name: 'Aircon / Office' }).click();
    await sheetPopup.getByRole('button', { name: 'Night Out / Date' }).click();
    await sheetPopup.getByRole('button', { name: '8h+' }).click();
    await sheetPopup.getByRole('button', { name: 'Beast Mode' }).click();
    await sheetPopup
      .locator('textarea')
      .fill('Updated review: smoky drydown shines on Manila evenings.');
    await sheetPopup.getByRole('button', { name: 'Update Review' }).click();
    await expect(sheetPopup).toBeHidden();

    await page.reload({ waitUntil: 'load' });
    await expect(page.locator('section[aria-label="Community Reviews"]')).toContainText('Reviews (1)');
    await expect(page.locator('[data-community-rating="live"]')).toContainText('5.0 / 5 (1)');
    await expect(page.locator('[data-wear-bar="Night Out / Date"]')).toContainText('100%');
    await expect(page.locator('[data-perf-strip="longevity"]')).toContainText('8h+');
    await expect(page.locator('[data-perf-strip="projection"]')).toContainText('Beast Mode');
    await expect(reviewCardA).toContainText('Updated review: smoky drydown shines');

    // 3. Automatic Ownership Badge sync via Shelf Entry writes (Tried -> Owned Full Bottle)
    await page.getByRole('button', { name: /Add to Shelf/i }).click();
    const shelfSheet = page.locator(`[data-responsive-sheet="${expectedSheetKind}"]`).last();
    await expect(shelfSheet).toBeVisible();

    // Keyboard-accessible Bottle Format '?' help popover inside ShelfEntrySheet (#52)
    const formatHelpTrigger = shelfSheet.locator('[data-help-trigger="bottle-format"]');
    await formatHelpTrigger.focus();
    await page.keyboard.press('Enter');
    const formatHelpPopover = page.locator('[data-help-popover="bottle-format"]');
    await expect(formatHelpPopover).toBeVisible();
    await expect(formatHelpPopover).toContainText('Full Bottle');
    await expect(formatHelpPopover).toContainText('Decant');
    await expect(formatHelpPopover).toContainText('Sample');
    await page.keyboard.press('Escape');
    await expect(formatHelpPopover).toBeHidden();
    await expect(shelfSheet).toBeVisible();

    await shelfSheet.getByRole('button', { name: 'Tried', exact: true }).click();
    await shelfSheet.getByRole('button', { name: 'Sample', exact: true }).click();
    await shelfSheet.locator('textarea').fill(secretNote);
    await shelfSheet.getByRole('button', { name: /Save to Shelf/i }).click();
    await expect(shelfSheet).toBeHidden();

    await expect(reviewCardA.locator('[data-ownership-badge="Tried"]')).toBeVisible();

    // Update Shelf Entry from Tried -> Owned + Full Bottle
    await page.getByRole('button', { name: /On Shelf/i }).click();
    await expect(shelfSheet).toBeVisible();
    await expect(shelfSheet.getByRole('button', { name: /Save Changes/i })).toBeEnabled();
    await shelfSheet.getByRole('button', { name: 'Owned', exact: true }).click();
    await shelfSheet.getByRole('button', { name: 'Full Bottle', exact: true }).click();
    await shelfSheet.getByRole('button', { name: /Save Changes/i }).click();
    await expect(shelfSheet).toBeHidden();

    await expect(
      reviewCardA.locator('[data-ownership-badge="Owned Full Bottle"]'),
    ).toBeVisible();

    // 4. Similarity Vote toggle persists per Collector without duplicate inflation
    const simToggle = page.locator('[data-similarity-toggle]').first();
    await expect(simToggle).toContainText('0 votes');
    await expect(simToggle).toHaveAttribute('aria-pressed', 'false');
    await simToggle.click();
    await expect(simToggle).toContainText('1 vote');
    await expect(simToggle).toHaveAttribute('aria-pressed', 'true');

    await page.reload({ waitUntil: 'load' });
    await expect(page.locator('[data-similarity-toggle]').first()).toContainText('1 vote');
    await expect(page.locator('[data-similarity-toggle]').first()).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Toggle off returns cleanly to baseline 0 votes
    await page.locator('[data-similarity-toggle]').first().click();
    await expect(page.locator('[data-similarity-toggle]').first()).toContainText('0 votes');
    await expect(page.locator('[data-similarity-toggle]').first()).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    // 5. Inspired-By Link rating persists and re-rating updates in place
    const inspiredSection = page.locator('section[aria-label="Inspired-By Links"]');
    await inspiredSection.locator('[data-rate-link-id]').first().click();
    const rateSheet = page.locator(`[data-responsive-sheet="${expectedSheetKind}"]`).last();
    await expect(rateSheet).toBeVisible();
    await rateSheet.getByRole('button', { name: '90%' }).click();
    await rateSheet.getByRole('button', { name: 'Stronger', exact: true }).click();
    await rateSheet.getByRole('button', { name: 'Save Rating' }).click();
    await expect(rateSheet).toBeHidden();

    await expect(inspiredSection).toContainText('90% (1)');
    await expect(inspiredSection).toContainText('Performance vs. Original: Stronger');

    // Re-rate in place (no duplicate inflation -> stays (1))
    await inspiredSection.locator('[data-rate-link-id]').first().click();
    await expect(rateSheet).toBeVisible();
    await rateSheet.getByRole('button', { name: '85%' }).click();
    await rateSheet.getByRole('button', { name: 'Comparable', exact: true }).click();
    await rateSheet.getByRole('button', { name: 'Update Rating' }).click();
    await expect(rateSheet).toBeHidden();

    await page.reload({ waitUntil: 'load' });
    await expect(inspiredSection).toContainText('85% (1)');
    await expect(inspiredSection).toContainText('Performance vs. Original: Comparable');

    // 6. Second Collector (B) without Shelf Entry posts a Commute / Heat review and reports Collector A's review
    const contextB = await browser.newContext(
      isMobile ? { viewport: { width: 390, height: 844 } } : { viewport: { width: 1440, height: 900 } },
    );
    const pageB = await contextB.newPage();
    try {
      const loginBRes = await pageB.request.post('/api/test/auth/session', {
        headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
        data: {
          email: emailB,
          handle: handleB,
          displayName: 'Reviewer Beta',
        },
      });
      expect(loginBRes.status()).toBe(200);

      await pageB.goto(TARGET_URL, { waitUntil: 'load' });

      // Collector B submits a review (no Shelf Entry -> no Ownership Badge)
      await pageB.locator('[data-write-review-btn="true"]').first().click();
      const sheetB = pageB.locator(`[data-responsive-sheet="${expectedSheetKind}"]`).last();
      await expect(sheetB).toBeVisible();
      await sheetB.getByRole('group', { name: 'Review rating' }).getByRole('button', { name: '3' }).click();
      await sheetB.getByRole('button', { name: '4–6h' }).click();
      await sheetB.getByRole('button', { name: 'Moderate' }).click();
      await sheetB.locator('textarea').fill('Fresh enough for daytime errands.');
      await sheetB.getByRole('button', { name: 'Post Review' }).click();
      await expect(sheetB).toBeHidden();

      await expect(pageB.locator('section[aria-label="Community Reviews"]')).toContainText(
        'Reviews (2)',
      );

      // Filter: Owned / Tried only hides Collector B, keeps Collector A
      const ownedFilterBtn = pageB.locator('[data-filter-owned-tried="true"]');
      await ownedFilterBtn.click();
      await expect(pageB.locator(`[data-review-handle="${handleA}"]`)).toBeVisible();
      await expect(pageB.locator(`[data-review-handle="${handleB}"]`)).toHaveCount(0);

      // Filter: Tap Commute / Heat bar while Owned / Tried only is active -> 0 matches, then reset
      await pageB.locator('[data-wear-bar="Commute / Heat"]').click();
      await expect(pageB.locator('section[aria-label="Community Reviews"]')).toContainText(
        'No Reviews match the active filters.',
      );
      await ownedFilterBtn.click();
      await expect(pageB.locator(`[data-review-handle="${handleB}"]`)).toBeVisible();
      await expect(pageB.locator(`[data-review-handle="${handleA}"]`)).toHaveCount(0);

      // Clear Wear Context chip
      await pageB.locator('[data-active-wear-filter="Commute / Heat"]').click();
      await expect(pageB.locator(`[data-review-handle="${handleA}"]`)).toBeVisible();
      await expect(pageB.locator(`[data-review-handle="${handleB}"]`)).toBeVisible();

      // Report Collector A's review
      const cardAOnB = pageB.locator(`[data-review-handle="${handleA}"]`);
      const reviewAId = await cardAOnB.getAttribute('data-review-id');
      expect(reviewAId).toBeTruthy();

      await cardAOnB.locator('[data-report-review-btn]').click();
      const reportSheet = pageB.locator(`[data-responsive-sheet="${expectedSheetKind}"]`).last();
      await expect(reportSheet).toBeVisible();
      await reportSheet.getByRole('button', { name: 'Spam or promotion' }).click();
      await reportSheet.locator('textarea').fill('Duplicate promotional post test.');
      await reportSheet.getByRole('button', { name: 'Submit Report' }).click();
      await expect(reportSheet).toBeHidden();

      await expect(cardAOnB.locator('[data-report-review-btn]')).toContainText('Reported');
      await expect(cardAOnB.locator('[data-report-review-btn]')).toBeDisabled();

      // Duplicate report via API returns 409 (no duplicate inflation)
      const dupReportRes = await pageB.request.post(`/api/reviews/${reviewAId}/report`, {
        data: { reason: 'Spam or promotion', details: 'Second attempt' },
      });
      expect(dupReportRes.status()).toBe(409);

      // Self-report by Collector A returns 400
      const selfReportRes = await page.request.post(`/api/reviews/${reviewAId}/report`, {
        data: { reason: 'Spam or promotion', details: 'Self-report attempt' },
      });
      expect(selfReportRes.status()).toBe(400);

      // Reload persists Reported state
      await pageB.reload({ waitUntil: 'load' });
      await expect(
        pageB.locator(`[data-review-handle="${handleA}"] [data-report-review-btn]`),
      ).toContainText('Reported');

      // Capture proof screenshot of live populated detail page
      await pageB.screenshot({
        path: path.join(ARTIFACTS_DIR, `reviews-signals-detail-${testInfo.project.name}.png`),
        fullPage: true,
      });

      // Non-ecommerce boundary check
      const mainText = await pageB.locator('main').innerText();
      for (const banned of BANNED_ECOMMERCE_TERMS) {
        expect(mainText).not.toContain(banned);
      }

      // 7. Strict Private-Note Isolation (Contract #4) for Collector B & Anonymous
      expect(mainText).not.toContain(secretNote);

      const bHtmlRes = await pageB.request.get(TARGET_URL);
      expect(await bHtmlRes.text()).not.toContain(secretNote);

      const bRscRes = await pageB.request.get(TARGET_URL, {
        headers: { RSC: '1', Accept: 'text/x-component' },
      });
      expect(await bRscRes.text()).not.toContain(secretNote);

      const anonHtmlRes = await request.get(TARGET_URL);
      expect(await anonHtmlRes.text()).not.toContain(secretNote);

      const anonRscRes = await request.get(TARGET_URL, {
        headers: { RSC: '1', Accept: 'text/x-component' },
      });
      expect(await anonRscRes.text()).not.toContain(secretNote);

      // 8. Collector A two-step Delete Review confirmation in sticky footer: Cancel preserves review; Confirm deletes cleanly
      await page.locator('[data-write-review-btn="true"]').first().click();
      await expect(sheetPopup).toBeVisible();
      const editFooter = sheetPopup.locator('.rsheet-foot .rsheet-foot-row');
      await expect(editFooter.getByRole('button', { name: 'Delete Review' })).toBeVisible();
      await expect(editFooter.getByRole('button', { name: 'Update Review' })).toBeVisible();

      await editFooter.getByRole('button', { name: 'Delete Review' }).click();
      const deleteConfirm = sheetPopup.locator(
        '.rsheet-foot [data-confirm-destructive="delete-review"]',
      );
      await expect(deleteConfirm).toBeVisible();
      await deleteConfirm.getByRole('button', { name: 'Cancel' }).click();
      await expect(deleteConfirm).toHaveCount(0);
      await expect(editFooter.getByRole('button', { name: 'Delete Review' })).toBeVisible();

      await sheetPopup
        .getByRole('button', { name: isMobile ? 'Close sheet' : 'Close dialog' })
        .click();
      await expect(sheetPopup).toBeHidden();
      await page.reload({ waitUntil: 'load' });
      await expect(page.locator(`[data-review-handle="${handleA}"]`)).toBeVisible();

      // Re-open, click Delete Review -> Confirm Delete -> deletes cleanly
      await page.locator('[data-write-review-btn="true"]').first().click();
      await expect(sheetPopup).toBeVisible();
      await editFooter.getByRole('button', { name: 'Delete Review' }).click();
      await expect(deleteConfirm).toBeVisible();
      await deleteConfirm.locator('[data-confirm-delete="true"]').click();
      await expect(sheetPopup).toBeHidden();

      const deleteAgainRes = await page.request.delete(`/api/reviews/${reviewAId}`);
      expect(deleteAgainRes.status()).toBe(404);

      await page.reload({ waitUntil: 'load' });
      await expect(page.locator(`[data-review-handle="${handleA}"]`)).toHaveCount(0);
      await expect(page.locator('section[aria-label="Community Reviews"]')).toContainText(
        'Reviews (1)',
      );
    } finally {
      await contextB.close().catch(() => {});
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
