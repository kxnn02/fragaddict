import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const TEST_AUTH_SECRET =
  process.env.FRAGADDICT_TEST_AUTH_SECRET || 'fragaddict-e2e-seam-secret';
const BANNED_ECOMMERCE_TERMS = ['Add to Cart', 'Checkout', 'Buy Now', 'Shop Now'];
const ARTIFACTS_DIR = path.resolve(process.cwd(), '.verification-artifacts', 'latest');

test.describe('2-Tap Shelf Entry Writes via ResponsiveSheet (#21)', () => {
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

  test('guides signed-out visitors to /login and returns them to their Fragrance or Catalog context', async ({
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
    const email = `ret.${projTag}.${stamp}@example.test`;
    const password = 'FragAddictPassword!23';
    const handle = `ret.${projTag}.${stamp}`;
    createdEmails.push(email);
    createdHandles.push(handle);

    // Pre-create account using non-browser request context so `page` remains signed out.
    const seedRes = await request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: { email, password, handle, displayName: 'Return Flow Collector' },
    });
    expect(seedRes.status()).toBe(200);

    // Catalog quick-add redirects signed-out visitors to /login?next=/catalog?q=kamrah
    await page.goto('/catalog?q=kamrah', { waitUntil: 'load' });
    await page.locator('[data-quick-shelf="lattafa-khamrah"]').click();
    await expect(page).toHaveURL(/\/login\?next=%2Fcatalog%3Fq%3Dkamrah/);

    // Fragrance Detail Add to Collection redirects to /login?next=/fragrances/lattafa-khamrah
    await page.goto('/fragrances/lattafa-khamrah', { waitUntil: 'load' });
    await page.locator('button.detail-shelf-btn').click();
    await expect(page).toHaveURL(/\/login\?next=%2Ffragrances%2Flattafa-khamrah/);

    // Signing in returns directly to /fragrances/lattafa-khamrah
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.locator('form button[type="submit"]').click();
    await expect(page).toHaveURL(/\/fragrances\/lattafa-khamrah$/);
    await expect(page.locator('button.detail-shelf-btn')).toContainText('Add to Collection');

    // New account sign-up also preserves `next` through /onboarding?next=...
    const newEmail = `retnew.${projTag}.${stamp}@example.test`;
    const newHandle = `rnw.${projTag}.${stamp}`;
    createdEmails.push(newEmail);
    createdHandles.push(newHandle);

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.locator('header').getByRole('link', { name: 'Sign in' })).toBeVisible();

    await page.goto('/fragrances/lattafa-khamrah', { waitUntil: 'load' });
    await page.locator('button.detail-shelf-btn').click();
    await expect(page).toHaveURL(/\/login\?next=%2Ffragrances%2Flattafa-khamrah/);

    await page.getByRole('tab', { name: 'Create account' }).click();
    const registerPanel = page.getByRole('tabpanel', { name: 'Create account' });
    await registerPanel.getByLabel('Display name').fill('New Signup Returner');
    await registerPanel.getByLabel('Email address').fill(newEmail);
    await registerPanel.getByLabel('Password').fill(password);
    await registerPanel.getByRole('button', { name: /Create account/i }).click();
    await expect(page).toHaveURL(/\/onboarding\?next=%2Ffragrances%2Flattafa-khamrah$/);

    await page.locator('#onboard-handle').fill(newHandle);
    await expect(
      page.locator('#onboard-handle-feedback .handle-status.is-available'),
    ).toContainText(`@${newHandle} is available`);
    await page.locator('.onboard-submit-btn').click();
    await expect(page).toHaveURL(/\/fragrances\/lattafa-khamrah$/);
    await expect(page.locator('button.detail-shelf-btn')).toContainText('Add to Collection');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('supports 2-tap add/edit/remove via ResponsiveSheet, updates breakdown live, and strictly isolates private notes', async ({
    page,
    browser,
    request,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    let allowInjected500ConsoleError = false;
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      if (
        allowInjected500ConsoleError &&
        text.includes('status of 500 (Internal Server Error)')
      ) {
        allowInjected500ConsoleError = false;
        return;
      }
      consoleErrors.push(text);
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    const isMobile = testInfo.project.name === 'mobile';
    const projTag = isMobile ? 'm' : 'd';
    const stamp = Date.now().toString(36).slice(-6);

    const emailA = `owner.${projTag}.${stamp}@example.test`;
    const handleA = `own.${projTag}.${stamp}`;
    const emailB = `viewer.${projTag}.${stamp}@example.test`;
    const handleB = `vwr.${projTag}.${stamp}`;
    createdEmails.push(emailA, emailB);
    createdHandles.push(handleA, handleB);

    const secretNote = `SECRET_OWNER_NOTE_${projTag}_${stamp}_ONLY_FOR_ME`;
    const updatedSecretNote = `UPDATED_SECRET_NOTE_${projTag}_${stamp}_PRIVATE`;

    // Sign in Collector A with 1 starter Fragrance (Creed Aventus)
    const loginARes = await page.request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: {
        email: emailA,
        handle: handleA,
        displayName: 'Shelf Writer Owner',
        starterFragranceSlugs: ['creed-aventus'],
      },
    });
    expect(loginARes.status()).toBe(200);

    // 1) Open ResponsiveSheet on /fragrances/lattafa-khamrah
    await page.goto('/fragrances/lattafa-khamrah', { waitUntil: 'load' });
    const addBtn = page.locator('button.detail-shelf-btn');
    await expect(addBtn).toBeVisible();
    await expect(addBtn).toContainText('Add to Collection');
    const khamrahId = await addBtn.getAttribute('data-fragrance-id');
    expect(khamrahId).toBeTruthy();

    await addBtn.click();

    const expectedVariant = isMobile ? 'drawer' : 'dialog';
    const sheet = page.locator(`[data-responsive-sheet="${expectedVariant}"]`);
    await expect(sheet).toBeVisible();

    // Verify >= 16px input/textarea font size, zero overflow, zero ecommerce UI
    const sheetAudit = await sheet.evaluate((el) => {
      const fields = Array.from(el.querySelectorAll('input, textarea, select'));
      const fontSizes = fields.map((field) =>
        Number.parseFloat(window.getComputedStyle(field).fontSize),
      );
      return {
        fontSizes,
        text: (el as HTMLElement).innerText,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    expect(sheetAudit.overflow).toBe(false);
    expect(sheetAudit.fontSizes.length).toBeGreaterThanOrEqual(1);
    for (const size of sheetAudit.fontSizes) {
      expect(size).toBeGreaterThanOrEqual(16);
    }
    for (const banned of BANNED_ECOMMERCE_TERMS) {
      expect(sheetAudit.text).not.toContain(banned);
    }

    // 2-tap selection: Owned + Decant + optional 4/5 rating + owner-only private note
    await sheet.getByRole('group', { name: 'Collection Status' }).getByRole('button', { name: 'Owned' }).click();
    await sheet.getByRole('group', { name: 'Bottle Format' }).getByRole('button', { name: 'Decant' }).click();
    const ratingFour = sheet.getByRole('button', { name: '4 out of 5' });
    await ratingFour.click();
    // Ensure pressed buttons preserve high-contrast white ink on Beli Teal even while hovered
    const pressedColors = await ratingFour.evaluate((el) => {
      const style = window.getComputedStyle(el);
      return { color: style.color, backgroundColor: style.backgroundColor };
    });
    expect(pressedColors).toEqual({
      color: 'rgb(255, 255, 255)',
      backgroundColor: 'rgb(14, 91, 99)',
    });
    await sheet.getByLabel(/Private Note/i).fill(secretNote);

    // Proof screenshot of open ResponsiveSheet (wait for enter animation to settle)
    await page.waitForTimeout(320);
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    const vp = page.viewportSize() ?? { width: 390, height: 844 };
    await page.screenshot({
      path: path.join(
        ARTIFACTS_DIR,
        `shelf-writes-sheet-${testInfo.project.name}-${vp.width}x${vp.height}.png`,
      ),
      fullPage: false,
    });

    await sheet.getByRole('button', { name: 'Save to Collection' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.locator('.shelf-toast-root').last()).toContainText('Saved to your collection');
    await expect(page.locator(`[data-fragrance-id="${khamrahId}"]`)).toContainText(
      'In Collection · Owned · Decant',
    );

    // Owner HTML on Fragrance Detail must NOT serialize privateNote via badge DTO
    const ownerDetailRes = await page.request.get('/fragrances/lattafa-khamrah');
    expect(ownerDetailRes.status()).toBe(200);
    expect(await ownerDetailRes.text()).not.toContain(secretNote);

    // 2) Verify /catalog shows saved state, syncs across client filter changes,
    //    fails closed with Retry if private note load fails, and supports quick-add
    await page.goto('/catalog?q=aventus', { waitUntil: 'load' });
    await expect(page.locator('[data-quick-shelf="creed-aventus"]')).toHaveAttribute(
      'data-on-shelf',
      'true',
    );
    await page.getByRole('button', { name: 'Clear all' }).click();
    await expect(page).toHaveURL(/\/catalog$/);
    await expect(page.locator('[data-quick-shelf="lattafa-khamrah"]')).toHaveAttribute(
      'data-on-shelf',
      'true',
    );

    // Fail the first GET /api/shelf/entries/* with 500 to confirm Save Changes is blocked
    // until Retry successfully loads the saved private note.
    let failOnce = true;
    const noteRoutePattern = `**/api/shelf/entries/${khamrahId}`;
    await page.route(noteRoutePattern, async (route) => {
      if (route.request().method() === 'GET' && failOnce) {
        failOnce = false;
        allowInjected500ConsoleError = true;
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Injected failure' }),
        });
        return;
      }
      await route.continue();
    });

    await page.locator('[data-quick-shelf="lattafa-khamrah"]').click();
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('.rsheet-alert')).toContainText(/Retry before saving/i);
    await expect(sheet.getByRole('button', { name: 'Save Changes' })).toBeDisabled();
    await sheet.getByRole('button', { name: 'Retry' }).click();
    await expect(sheet.getByLabel(/Private Note/i)).toHaveValue(secretNote);
    await expect(sheet.getByRole('button', { name: 'Save Changes' })).toBeEnabled();
    await sheet.getByRole('button', { name: isMobile ? 'Close sheet' : 'Close dialog' }).click();
    await expect(sheet).toBeHidden();
    await page.unroute(noteRoutePattern);
    expect(allowInjected500ConsoleError).toBe(false);

    if (isMobile) {
      const swipeArea = page.locator('.rsheet-swipe-area');
      await expect(swipeArea).toHaveCount(1);
      await expect(swipeArea).not.toHaveAttribute('data-disabled', '');
    }

    await page.locator('[data-quick-shelf="wren-atelier-smoky-gourmand"]').click();
    await expect(sheet).toBeVisible();
    await sheet.getByRole('group', { name: 'Collection Status' }).getByRole('button', { name: 'Wishlist' }).click();
    await sheet.getByRole('group', { name: 'Bottle Format' }).getByRole('button', { name: 'Sample' }).click();
    await sheet.getByRole('button', { name: 'Save to Collection' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.locator('.shelf-toast-root').last()).toContainText('Saved to your collection');
    await expect(page.locator('[data-quick-shelf="wren-atelier-smoky-gourmand"]')).toHaveAttribute(
      'data-on-shelf',
      'true',
    );

    // 3) Owner Spotlight on /@[handle] displays private note, Edit Entry, and updated breakdown
    await page.goto(`/@${handleA}?mode=spotlight&entry=lattafa-khamrah`, {
      waitUntil: 'load',
    });
    const spotlight = page.locator('[data-shelf-mode="spotlight"]');
    await expect(spotlight).toBeVisible();
    await expect(spotlight.locator('.c-meta')).toContainText('Owned · Decant · 4/5');
    await expect(spotlight.locator('[data-owner-private-note="true"]')).toContainText(secretNote);
    await expect(spotlight.getByRole('button', { name: 'Edit Entry' })).toBeVisible();

    const breakdownSection = page.locator('section[aria-label="Collection breakdown"]');
    await expect(breakdownSection).toContainText('2 owned fragrances');
    const formatCard = breakdownSection.locator('[data-breakdown-card="formats"]');
    await expect(formatCard).toContainText('1 (50%)');
    await expect(breakdownSection.locator('[data-breakdown-card="houses"]')).toContainText(
      'Lattafa',
    );

    // Check cutout blending & broken images on owner Spotlight
    const blendAudit = await page.evaluate(async () => {
      const imgs = Array.from(document.querySelectorAll('img'));
      await Promise.all(
        imgs.map((img) => {
          if (img.complete) return Promise.resolve();
          return new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true });
            img.addEventListener('error', () => resolve(), { once: true });
          });
        }),
      );
      const broken = imgs
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.getAttribute('src'));
      const isolatingAncestors: string[] = [];
      for (const img of imgs) {
        if (window.getComputedStyle(img).mixBlendMode !== 'multiply') continue;
        let current = img.parentElement;
        while (current && current !== document.body) {
          const style = window.getComputedStyle(current);
          const opacity = Number.parseFloat(style.opacity);
          if (style.transform !== 'none' || opacity < 1 || style.zIndex !== 'auto') {
            isolatingAncestors.push(`${current.className || current.tagName}`);
          }
          current = current.parentElement;
        }
      }
      return {
        broken,
        isolatingAncestors,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    expect(blendAudit.broken).toEqual([]);
    expect(blendAudit.isolatingAncestors).toEqual([]);
    expect(blendAudit.overflow).toBe(false);

    await page.screenshot({
      path: path.join(
        ARTIFACTS_DIR,
        `shelf-writes-owner-spotlight-${testInfo.project.name}-${vp.width}x${vp.height}.png`,
      ),
      fullPage: true,
    });

    // 4) Strict Privacy Assertions: anonymous + second signed-in Collector (HTML + direct RSC: 1)
    for (const publicRoute of [
      `/@${handleA}`,
      `/@${handleA}?mode=spotlight&entry=lattafa-khamrah`,
      '/fragrances/lattafa-khamrah',
    ]) {
      const anonRes = await request.get(publicRoute);
      expect(anonRes.status(), `status for ${publicRoute}`).toBe(200);
      expect(await anonRes.text(), `secretNote leaked on ${publicRoute}`).not.toContain(
        secretNote,
      );
    }

    for (const rscRoute of [
      `/@${handleA}`,
      `/@${handleA}?mode=spotlight&entry=lattafa-khamrah`,
    ]) {
      const anonRscRes = await request.get(rscRoute, { headers: { RSC: '1' } });
      expect(anonRscRes.status(), `RSC status for ${rscRoute}`).toBe(200);
      expect(anonRscRes.headers()['content-type'] ?? '').toContain('text/x-component');
      expect(await anonRscRes.text(), `secretNote leaked in RSC ${rscRoute}`).not.toContain(
        secretNote,
      );
    }

    const anonApiRes = await request.get(`/api/shelf/entries/${khamrahId}`);
    expect(anonApiRes.status()).toBe(401);

    const contextB = await browser.newContext({
      viewport: vp,
      isMobile,
      hasTouch: isMobile,
    });
    try {
      const loginBRes = await contextB.request.post('/api/test/auth/session', {
        headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
        data: {
          email: emailB,
          handle: handleB,
          displayName: 'Second Viewer',
        },
      });
      expect(loginBRes.status()).toBe(200);

      const pageB = await contextB.newPage();
      await pageB.goto(`/@${handleA}?mode=spotlight&entry=lattafa-khamrah`, {
        waitUntil: 'load',
      });
      await expect(pageB.locator('[data-owner-private-note]')).toHaveCount(0);
      await expect(pageB.getByRole('button', { name: 'Edit Entry' })).toHaveCount(0);
      expect(await pageB.locator('body').innerText()).not.toContain(secretNote);
      expect(await pageB.content()).not.toContain(secretNote);

      for (const rscRoute of [
        `/@${handleA}`,
        `/@${handleA}?mode=spotlight&entry=lattafa-khamrah`,
      ]) {
        const viewerBRscRes = await contextB.request.get(rscRoute, {
          headers: { RSC: '1' },
        });
        expect(viewerBRscRes.status(), `Viewer B RSC status for ${rscRoute}`).toBe(200);
        expect(viewerBRscRes.headers()['content-type'] ?? '').toContain('text/x-component');
        expect(
          await viewerBRscRes.text(),
          `secretNote leaked in Viewer B RSC ${rscRoute}`,
        ).not.toContain(secretNote);
      }

      const apiBRes = await contextB.request.get(`/api/shelf/entries/${khamrahId}`);
      expect(apiBRes.status()).toBe(200);
      const apiBJson = (await apiBRes.json()) as { entry: unknown };
      expect(apiBJson.entry).toBeNull();
    } finally {
      await contextB.close().catch(() => {});
    }

    // 5) Owner edits status (Owned -> Tried -> Owned), format, rating, and private note
    await spotlight.getByRole('button', { name: 'Edit Entry' }).click();
    await expect(sheet).toBeVisible();
    await expect(sheet.getByLabel(/Private Note/i)).toHaveValue(secretNote);
    await expect(
      sheet.getByRole('group', { name: 'Bottle Format' }).getByRole('button', { name: 'Decant' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.getByRole('button', { name: '4 out of 5' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await sheet.getByRole('group', { name: 'Collection Status' }).getByRole('button', { name: 'Tried' }).click();
    await sheet.getByRole('button', { name: 'Save Changes' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('tab', { name: /Owned/i })).toContainText('1');
    await expect(page.getByRole('tab', { name: /Tried/i })).toContainText('1');
    await expect(breakdownSection).toContainText('1 owned fragrance');
    await expect(spotlight.locator('.c-meta')).toContainText('Tried · Decant · 4/5');

    await spotlight.getByRole('button', { name: 'Edit Entry' }).click();
    await expect(sheet).toBeVisible();
    await sheet.getByRole('group', { name: 'Collection Status' }).getByRole('button', { name: 'Owned' }).click();
    await sheet.getByRole('group', { name: 'Bottle Format' }).getByRole('button', { name: 'Full Bottle' }).click();
    await sheet.getByRole('button', { name: '5 out of 5' }).click();
    await sheet.getByLabel(/Private Note/i).fill(updatedSecretNote);
    await sheet.getByRole('button', { name: 'Save Changes' }).click();

    await expect(sheet).toBeHidden();
    await expect(page.locator('.shelf-toast-root').last()).toContainText('Collection entry updated');
    await expect(spotlight.locator('.c-meta')).toContainText('Owned · Full Bottle · 5/5');
    await expect(spotlight.locator('[data-owner-private-note="true"]')).toContainText(
      updatedSecretNote,
    );
    await expect(formatCard).toContainText('2 (100%)');
    await expect(formatCard).toContainText('0 (0%)');

    // Reload to verify Postgres persistence
    await page.reload({ waitUntil: 'load' });
    await expect(page.locator('.c-meta')).toContainText('Owned · Full Bottle · 5/5');
    await expect(page.locator('[data-owner-private-note="true"]')).toContainText(
      updatedSecretNote,
    );
    await expect(page.locator('[data-breakdown-card="formats"]')).toContainText('2 (100%)');

    const anonAfterEdit = await request.get(`/@${handleA}?mode=spotlight&entry=lattafa-khamrah`);
    expect(anonAfterEdit.status()).toBe(200);
    expect(await anonAfterEdit.text()).not.toContain(updatedSecretNote);

    // 6) Owner two-step removal confirmation: Cancel preserves entry + privateNote; Confirm removes cleanly
    await page.locator('[data-shelf-mode="spotlight"]').getByRole('button', { name: 'Edit Entry' }).click();
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: 'Remove from Collection' }).click();

    // First click must NOT delete; inline confirmation must appear in sticky footer
    const removeConfirm = sheet.locator('.rsheet-foot [data-confirm-destructive="remove-shelf"]');
    await expect(removeConfirm).toBeVisible();
    await expect(removeConfirm).toContainText(/Remove this entry\?/i);
    await removeConfirm.getByRole('button', { name: 'Cancel' }).click();
    await expect(removeConfirm).toHaveCount(0);
    await expect(sheet.getByRole('button', { name: 'Remove from Collection' })).toBeVisible();

    // Close and reload to prove entry + owner-only private note are untouched after Cancel
    await sheet.getByRole('button', { name: isMobile ? 'Close sheet' : 'Close dialog' }).click();
    await expect(sheet).toBeHidden();
    await page.reload({ waitUntil: 'load' });
    await expect(page.locator('[data-owner-private-note="true"]')).toContainText(
      updatedSecretNote,
    );

    // Re-open, click Remove from Collection -> Confirm Remove -> deletes cleanly
    await page.locator('[data-shelf-mode="spotlight"]').getByRole('button', { name: 'Edit Entry' }).click();
    await expect(sheet).toBeVisible();
    await expect(sheet.getByLabel(/Private Note/i)).toHaveValue(updatedSecretNote);
    await sheet.getByRole('button', { name: 'Remove from Collection' }).click();
    await expect(removeConfirm).toBeVisible();
    await removeConfirm.locator('[data-confirm-remove="true"]').click();

    await expect(sheet).toBeHidden();
    await expect(page.locator('.shelf-toast-root').last()).toContainText('Removed from your collection');
    await expect(page.getByRole('tab', { name: /Owned/i })).toContainText('1');
    await expect(page.locator('section[aria-label="Collection breakdown"]')).toContainText(
      '1 owned fragrance',
    );
    await expect(
      page.locator('section[aria-label="Collection breakdown"] [data-breakdown-card="houses"]'),
    ).not.toContainText('Lattafa');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
