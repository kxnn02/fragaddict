import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const TEST_AUTH_SECRET =
  process.env.FRAGADDICT_TEST_AUTH_SECRET || 'fragaddict-e2e-seam-secret';
const BANNED_ECOMMERCE_TERMS = ['Add to Cart', 'Checkout', 'Buy Now', 'Shop Now'];
const ARTIFACTS_DIR = path.resolve(process.cwd(), '.verification-artifacts', 'latest');

type SeedCollector = {
  handle: string;
  shelfEntries: Array<{
    privateNote?: string | null;
  }>;
};

function loadSeededPrivateNotes(): string[] {
  const seedPath = path.resolve(process.cwd(), 'data', 'prototype-seed.json');
  const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8')) as {
    sampleCollectors: SeedCollector[];
  };
  const notes: string[] = [];
  for (const collector of seed.sampleCollectors) {
    for (const entry of collector.shelfEntries) {
      if (entry.privateNote && entry.privateNote.trim()) {
        notes.push(entry.privateNote.trim());
      }
    }
  }
  return notes;
}

const ALL_SEEDED_PRIVATE_NOTES = loadSeededPrivateNotes();

test.describe('Better Auth, @handle onboarding & /login', () => {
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

  test('keeps public routes open, prompts cleanly on /shelf, guards /onboarding, and renders accessible /login', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    // Public Discover & Collector Shelf remain open anonymously
    expect((await page.goto('/', { waitUntil: 'load' }))?.status()).toBe(200);
    expect((await page.goto('/@mikoscent', { waitUntil: 'load' }))?.status()).toBe(200);

    // /shelf shows clean sign-in CTAs + public sample Shelves when signed out
    const shelfRes = await page.goto('/collection', { waitUntil: 'load' });
    expect(shelfRes?.status()).toBe(200);
    await expect(page.locator('main').getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(
      page.locator('main').getByRole('link', { name: 'Claim your @handle' }),
    ).toBeVisible();
    for (const handle of ['/@mikoscent', '/@claire.sniffs', '/@jelo.fragcom']) {
      await expect(page.locator(`a[href="${handle}"]`).first()).toBeVisible();
    }

    const shelfOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(shelfOverflow).toBe(false);

    // /onboarding redirects signed-out visitors cleanly to /login?next=/onboarding
    await page.goto('/onboarding', { waitUntil: 'load' });
    await expect(page).toHaveURL(/\/login\?next=%2Fonboarding|\/login\?next=\/onboarding/);

    // /login renders Gallery Monochrome tabs, >= 16px inputs, zero overflow, zero ecommerce UI
    const loginRes = await page.goto('/login', { waitUntil: 'load' });
    expect(loginRes?.status()).toBe(200);
    await expect(page.getByRole('tab', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Create account' })).toBeVisible();

    const inputFontSizes = await page.locator('input').evaluateAll((inputs) =>
      inputs.map((el) => Number.parseFloat(window.getComputedStyle(el).fontSize)),
    );
    expect(inputFontSizes.length).toBeGreaterThanOrEqual(2);
    for (const size of inputFontSizes) {
      expect(size).toBeGreaterThanOrEqual(16);
    }

    const loginOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(loginOverflow).toBe(false);

    // /login?error=access_denied renders an inline role="alert" banner cleanly
    const oauthErrRes = await page.goto('/login?error=access_denied', { waitUntil: 'load' });
    expect(oauthErrRes?.status()).toBe(200);
    await expect(page.locator('.auth-alert[role="alert"]')).toContainText(/cancelled/i);

    const loginText = await page.locator('main').innerText();
    for (const banned of BANNED_ECOMMERCE_TERMS) {
      expect(loginText).not.toContain(banned);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('signs up via email, rejects reserved and duplicate handles, picks 3+ starter Fragrances, redirects /shelf, signs out, and re-logs in', async ({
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
    const email = `onboard.${projTag}.${stamp}@example.test`;
    const password = 'FragAddictPassword!23';
    const handle = `scent.${projTag}.${stamp}`;
    const displayName = projTag === 'm' ? 'Bea Santos' : 'Rafael Lim';
    createdEmails.push(email);
    createdHandles.push(handle);

    // Register via /login Create account tab
    await page.goto('/login?tab=register', { waitUntil: 'load' });
    await page.getByLabel('Display name').fill(displayName);
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: /Create account/i }).click();

    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByRole('heading', { name: 'Reserve your @handle' })).toBeVisible();

    const handleInput = page.locator('#onboard-handle');

    // Reject reserved handles inline
    for (const reserved of ['admin', 'shelf', 'catalog']) {
      await handleInput.fill(reserved);
      const alert = page.locator('#onboard-handle-feedback [role="alert"]');
      await expect(alert).toBeVisible();
      await expect(alert).toContainText(`@${reserved}`);
      await expect(alert).toContainText(/reserved/i);
    }

    // Also confirm server rejects reserved handle on submit attempt
    await handleInput.fill('admin');
    await page.locator('.onboard-submit-btn').click();
    await expect(page.locator('#onboard-handle-feedback [role="alert"]')).toContainText(
      /@admin/i,
    );

    // Reject duplicate seeded handle inline
    await handleInput.fill('mikoscent');
    const duplicateAlert = page.locator('#onboard-handle-feedback [role="alert"]');
    await expect(duplicateAlert).toBeVisible();
    await expect(duplicateAlert).toContainText(/already claimed/i);

    // Enter valid available @handle & PH location
    await handleInput.fill(handle);
    await expect(page.locator('#onboard-handle-feedback .handle-status.is-available')).toContainText(
      `@${handle} is available`,
    );
    await page.locator('#onboard-location').fill('Quezon City, PH');

    // Filter by canonical Filipino Inspired-By pill and confirm matching published Fragrances appear
    await page.getByRole('button', { name: 'Filipino Inspired-By' }).click();
    const filipinoInspiredCards = page.locator('[data-starter-slug]');
    expect(await filipinoInspiredCards.count()).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'All', exact: true }).click();

    // Pick 3 starter Fragrances from published catalog (mix of cutout & typographic)
    const picks = [
      'armaf-club-de-nuit-intense-man-edt',
      'lattafa-khamrah',
      'creed-aventus',
    ];
    for (const slug of picks) {
      await page.locator(`[data-starter-slug="${slug}"]`).click();
      await expect(page.locator(`[data-starter-slug="${slug}"]`)).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    }
    await expect(page.locator('.onboard-count-pill')).toContainText('3 selected');

    // Verify onboarding layout has >= 16px inputs, zero overflow, zero ecommerce UI, and zero cutout isolation
    const onboardAudit = await page.evaluate(async () => {
      await document.fonts.ready;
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

      const inputFontSizes = Array.from(document.querySelectorAll('input')).map((el) =>
        Number.parseFloat(window.getComputedStyle(el).fontSize),
      );

      return {
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        broken,
        isolatingAncestors,
        inputFontSizes,
      };
    });

    expect(onboardAudit.overflow).toBe(false);
    expect(onboardAudit.broken).toEqual([]);
    expect(onboardAudit.isolatingAncestors).toEqual([]);
    for (const size of onboardAudit.inputFontSizes) {
      expect(size).toBeGreaterThanOrEqual(16);
    }

    const onboardText = await page.locator('main').innerText();
    for (const banned of BANNED_ECOMMERCE_TERMS) {
      expect(onboardText).not.toContain(banned);
    }

    // Save proof screenshot of populated onboarding screen
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    const vp = page.viewportSize() ?? { width: 390, height: 844 };
    await page.screenshot({
      path: path.join(
        ARTIFACTS_DIR,
        `auth-onboarding-form-${testInfo.project.name}-${vp.width}x${vp.height}.png`,
      ),
      fullPage: true,
    });

    // Complete onboarding -> land on /@[handle] showing all 3 picked bottles
    await page.locator('.onboard-submit-btn').click();
    await expect(page).toHaveURL(new RegExp(`/@${handle.replaceAll('.', '\\.')}$`));
    await expect(page.getByRole('heading', { name: `@${handle}` })).toBeVisible();
    await expect(page.locator('[data-shelf-mode="wall"] [data-shelf-entry]')).toHaveCount(3);
    await expect(page.locator('[data-shelf-mode="wall"]')).toContainText('Khamrah');
    await expect(page.locator('[data-shelf-mode="wall"]')).toContainText('Aventus');

    // /shelf smart-redirects signed-in Collector straight to /@[handle]
    await page.goto('/collection', { waitUntil: 'load' });
    await expect(page).toHaveURL(new RegExp(`/@${handle.replaceAll('.', '\\.')}$`));

    // Verify public /@[handle] never leaks email, authUserId, or seeded privateNote values
    const sessionCheck = await page.request.get('/api/auth/get-session');
    const sessionJson = (await sessionCheck.json()) as { user?: { id?: string; email?: string } };
    const authUserId = sessionJson.user?.id;
    expect(authUserId).toBeTruthy();

    const anonRes = await request.get(`/@${handle}`);
    expect(anonRes.status()).toBe(200);
    const anonHtml = await anonRes.text();
    expect(anonHtml).not.toContain(email);
    expect(anonHtml).not.toContain(authUserId!);
    for (const note of ALL_SEEDED_PRIVATE_NOTES) {
      expect(anonHtml).not.toContain(note);
    }

    // Header stays overflow-free when signed in with @handle + Sign out
    const signedInHeaderOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(signedInHeaderOverflow).toBe(false);

    // Sign out cleanly -> header shows Sign in and /shelf shows signed-out prompt
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.locator('header').getByRole('link', { name: 'Sign in' })).toBeVisible();

    await page.goto('/collection', { waitUntil: 'load' });
    await expect(page).toHaveURL(/\/collection$/);
    await expect(page.locator('main').getByRole('link', { name: 'Sign in' })).toBeVisible();

    // Re-login via /login email form -> smart-redirects to /@[handle]
    await page.goto('/login', { waitUntil: 'load' });
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.locator('form button[type="submit"]').click();
    await expect(page).toHaveURL(new RegExp(`/@${handle.replaceAll('.', '\\.')}$`));
    await expect(page.getByRole('heading', { name: `@${handle}` })).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('establishes real Better Auth sessions for collector and admin roles via guarded test auth seam', async ({
    page,
    request,
  }, testInfo) => {
    const projTag = testInfo.project.name === 'mobile' ? 'm' : 'd';
    const stamp = Date.now().toString(36).slice(-6);

    // Reject missing/wrong test-auth secret
    const forbiddenRes = await request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': 'wrong-secret' },
      data: { email: `bad.${stamp}@example.test` },
    });
    expect(forbiddenRes.status()).toBe(403);

    // 1) Collector role via test auth seam
    const collectorEmail = `seam.col.${projTag}.${stamp}@example.test`;
    const collectorHandle = `col.${projTag}.${stamp}`;
    createdEmails.push(collectorEmail);
    createdHandles.push(collectorHandle);

    const colRes = await page.request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: {
        email: collectorEmail,
        handle: collectorHandle,
        role: 'collector',
        displayName: 'Seam Collector',
        starterFragranceSlugs: ['lattafa-khamrah', 'creed-aventus'],
      },
    });
    expect(colRes.status()).toBe(200);
    const colJson = (await colRes.json()) as { collector: { role: string; handle: string } };
    expect(colJson.collector.role).toBe('collector');
    expect(colJson.collector.handle).toBe(collectorHandle);

    await page.goto('/collection', { waitUntil: 'load' });
    await expect(page).toHaveURL(new RegExp(`/@${collectorHandle.replaceAll('.', '\\.')}$`));
    await expect(page.locator('[data-shelf-mode="wall"] [data-shelf-entry]')).toHaveCount(2);

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.locator('header').getByRole('link', { name: 'Sign in' })).toBeVisible();

    // 2) Admin role via test auth seam
    const adminEmail = `seam.adm.${projTag}.${stamp}@example.test`;
    const adminHandle = `adm.${projTag}.${stamp}`;
    createdEmails.push(adminEmail);
    createdHandles.push(adminHandle);

    const admRes = await page.request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: {
        email: adminEmail,
        handle: adminHandle,
        role: 'admin',
        displayName: 'Seam Moderator',
      },
    });
    expect(admRes.status()).toBe(200);
    const admJson = (await admRes.json()) as { collector: { role: string; handle: string } };
    expect(admJson.collector.role).toBe('admin');
    expect(admJson.collector.handle).toBe(adminHandle);

    await page.goto('/collection', { waitUntil: 'load' });
    await expect(page).toHaveURL(new RegExp(`/@${adminHandle.replaceAll('.', '\\.')}$`));
    await expect(page.locator('header').getByRole('link', { name: `@${adminHandle}` })).toBeVisible();

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.locator('header').getByRole('link', { name: 'Sign in' })).toBeVisible();

    // 3) Un-onboarded email user signing in via /login?next=<non-/shelf> still lands on /onboarding
    const pendingEmail = `seam.new.${projTag}.${stamp}@example.test`;
    const pendingPassword = 'FragAddictPassword!23';
    createdEmails.push(pendingEmail);

    const pendingRes = await request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: {
        email: pendingEmail,
        password: pendingPassword,
        name: 'Pending Onboarding Collector',
      },
    });
    expect(pendingRes.status()).toBe(200);

    await page.goto('/login?next=/fragrances/lattafa-khamrah', { waitUntil: 'load' });
    await page.getByLabel('Email address').fill(pendingEmail);
    await page.getByLabel('Password').fill(pendingPassword);
    await page.locator('form button[type="submit"]').click();
    await expect(page).toHaveURL(/\/onboarding\?next=%2Ffragrances%2Flattafa-khamrah$/);
  });
});
