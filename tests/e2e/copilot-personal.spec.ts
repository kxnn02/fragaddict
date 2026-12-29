import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const TEST_AUTH_SECRET =
  process.env.FRAGADDICT_TEST_AUTH_SECRET || 'fragaddict-e2e-seam-secret';
const ARTIFACTS_DIR = path.resolve(process.cwd(), '.verification-artifacts', 'latest');

test.describe('AI Copilot Personal Tools: Shelf Audit (shelfHash Cached) & What to Wear Today (#27)', () => {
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

  test('runs empty-shelf guidance, shelfHash-cached Shelf Audit with invalidation, Owned-only What to Wear Today, and proves private notes never enter outbound LLM payloads', async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
    const email = `copilot-personal-${suffix}@fragaddict.test`;
    const handle = `cpers${suffix.slice(-7)}`;
    createdEmails.push(email);
    createdHandles.push(handle);

    const authRes = await page.request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: {
        email,
        name: 'Copilot Personal Collector',
        handle,
        displayName: 'Copilot Personal Collector',
      },
    });
    expect(authRes.status()).toBe(200);

    // 1. Empty Owned Shelf: both personal tools guide cleanly and consume 0 daily calls
    await page.goto('/copilot?tool=shelf-audit', { waitUntil: 'load' });
    await expect(page.locator('[data-copilot-quota="true"]')).toContainText(
      '5 / 5 daily calls remaining',
    );
    await page.locator('[data-audit-submit="true"]').click();
    await expect(page.locator('[data-audit-empty="true"]')).toBeVisible();
    await expect(page.locator('[data-copilot-quota="true"]')).toContainText(
      '5 / 5 daily calls remaining',
    );

    await page.locator('[data-copilot-tab="what-to-wear"]').click();
    await page.locator('[data-wear-submit="true"]').click();
    await expect(page.locator('[data-wear-empty="true"]')).toBeVisible();
    await expect(page.locator('[data-copilot-quota="true"]')).toContainText(
      '5 / 5 daily calls remaining',
    );

    // 2. Look up 3 published Fragrances and add 2 as Owned with a secret privateNote
    const lookupFragrance = async (query: string, slug: string) => {
      const res = await page.request.get(
        `/api/catalog/search?q=${encodeURIComponent(query)}`,
      );
      expect(res.status()).toBe(200);
      const items: Array<{ id: string; slug: string }> = (await res.json()).items ?? [];
      const found = items.find((i) => i.slug === slug);
      expect(found?.id).toBeTruthy();
      return found!;
    };
    const woodySage = await lookupFragrance('Woody Sage', 'scent-therapy-woody-sage');
    const khamrah = await lookupFragrance('Khamrah', 'lattafa-khamrah');
    const cdnim = await lookupFragrance(
      'Club de Nuit',
      'armaf-club-de-nuit-intense-man-edt',
    );

    const secretPrivateNote = `SECRET_PRIVATE_NOTE_NEVER_SEND_TO_LLM_${suffix}`;
    for (const frag of [woodySage, khamrah]) {
      const addRes = await page.request.post('/api/shelf/entries', {
        data: {
          fragranceId: frag.id,
          status: 'Owned',
          bottleFormat: 'Full Bottle',
          personalRating: 5,
          privateNote: secretPrivateNote,
        },
      });
      expect([200, 201]).toContain(addRes.status());
    }

    // Clear captured outbound LLM payloads before running Shelf Audit
    const clearRes = await page.request.delete('/api/test/ai/last-payload', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
    });
    expect(clearRes.status()).toBe(200);

    // 3. Shelf Audit #1 (fresh): decrements quota 5 -> 4, returns non-owned catalog cards
    await page.goto('/copilot?tool=shelf-audit', { waitUntil: 'load' });
    await page.locator('[data-audit-submit="true"]').click();
    await expect(page.locator('[data-audit-results="true"]')).toBeVisible();
    await expect(page.locator('[data-audit-results="true"]')).toHaveAttribute(
      'data-audit-cached',
      'false',
    );
    await expect(page.locator('[data-copilot-quota="true"]')).toContainText(
      '4 / 5 daily calls remaining',
    );

    const firstHash = await page
      .locator('[data-audit-results="true"]')
      .getAttribute('data-audit-hash');
    expect(firstHash).toBeTruthy();

    // Every Shelf Audit recommendation must be non-owned
    const auditRecIds = await page
      .locator('[data-audit-rec-id]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-audit-rec-id')));
    expect(auditRecIds.length).toBeGreaterThanOrEqual(1);
    for (const recId of auditRecIds) {
      expect([woodySage.id, khamrah.id]).not.toContain(recId);
    }

    // Capture proof screenshot for Shelf Audit
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    const viewportTag =
      testInfo.project.name === 'mobile' ? 'mobile-390x844' : 'desktop-1440x900';
    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, `copilot-shelf-audit-${viewportTag}.png`),
      fullPage: true,
    });

    // Verify exact outbound Shelf Audit LLM payload NEVER contains privateNote
    const auditPayloadRes = await page.request.get(
      '/api/test/ai/last-payload?tool=shelf_audit',
      { headers: { 'x-test-auth-secret': TEST_AUTH_SECRET } },
    );
    expect(auditPayloadRes.status()).toBe(200);
    const auditPayloads: Array<{ systemPrompt: string; userPrompt: string }> =
      (await auditPayloadRes.json()).payloads;
    expect(auditPayloads.length).toBe(1);
    expect(auditPayloads[0].systemPrompt).not.toContain(secretPrivateNote);
    expect(auditPayloads[0].userPrompt).not.toContain(secretPrivateNote);

    // 4. Shelf Audit #2 (unchanged Owned Shelf): hits cache, 0 calls consumed (stays 4 / 5)
    await page.locator('[data-audit-submit="true"]').click();
    await expect(page.locator('[data-audit-results="true"]')).toHaveAttribute(
      'data-audit-cached',
      'true',
    );
    await expect(page.locator('[data-audit-cache-badge="true"]')).toContainText(
      '0 calls used',
    );
    await expect(page.locator('[data-copilot-quota="true"]')).toContainText(
      '4 / 5 daily calls remaining',
    );

    // Confirm no second outbound LLM call was made on cache hit
    const auditPayloadAfterCacheRes = await page.request.get(
      '/api/test/ai/last-payload?tool=shelf_audit',
      { headers: { 'x-test-auth-secret': TEST_AUTH_SECRET } },
    );
    expect((await auditPayloadAfterCacheRes.json()).payloads.length).toBe(1);

    // 5. Add a 3rd Owned bottle -> Shelf Audit #3 automatically invalidates cache & decrements 4 -> 3
    const addThirdRes = await page.request.post('/api/shelf/entries', {
      data: {
        fragranceId: cdnim.id,
        status: 'Owned',
        bottleFormat: 'Decant',
        personalRating: 4,
        privateNote: secretPrivateNote,
      },
    });
    expect([200, 201]).toContain(addThirdRes.status());

    await page.locator('[data-audit-submit="true"]').click();
    await expect(page.locator('[data-audit-results="true"]')).toHaveAttribute(
      'data-audit-cached',
      'false',
    );
    const secondHash = await page
      .locator('[data-audit-results="true"]')
      .getAttribute('data-audit-hash');
    expect(secondHash).not.toBe(firstHash);
    await expect(page.locator('[data-copilot-quota="true"]')).toContainText(
      '3 / 5 daily calls remaining',
    );

    // 6. What to Wear Today: strictly recommends from the Collector's 3 Owned bottles
    const ownedIds = [woodySage.id, khamrah.id, cdnim.id];
    await page.locator('[data-copilot-tab="what-to-wear"]').click();
    await page.locator('[data-wear-context="Night Out / Date"]').click();
    await page.locator('[data-wear-weather="Breezy Evening"]').click();
    await page.locator('[data-wear-note="true"]').fill('Dinner in Poblacion');
    await page.locator('[data-wear-submit="true"]').click();

    await expect(page.locator('[data-wear-results="true"]')).toBeVisible();
    await expect(page.locator('[data-copilot-quota="true"]')).toContainText(
      '2 / 5 daily calls remaining',
    );

    const primaryId = await page
      .locator('[data-wear-primary-id]')
      .getAttribute('data-wear-primary-id');
    expect(ownedIds).toContain(primaryId);

    const runnerUpEl = page.locator('[data-wear-runnerup-id]');
    if ((await runnerUpEl.count()) > 0) {
      const runnerUpId = await runnerUpEl.getAttribute('data-wear-runnerup-id');
      expect(ownedIds).toContain(runnerUpId);
      expect(runnerUpId).not.toBe(primaryId);
    }

    // Capture proof screenshot for What to Wear Today
    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, `copilot-what-to-wear-${viewportTag}.png`),
      fullPage: true,
    });

    // Verify exact outbound What to Wear Today LLM payload NEVER contains privateNote
    const wearPayloadRes = await page.request.get(
      '/api/test/ai/last-payload?tool=what_to_wear',
      { headers: { 'x-test-auth-secret': TEST_AUTH_SECRET } },
    );
    expect(wearPayloadRes.status()).toBe(200);
    const wearPayloads: Array<{ systemPrompt: string; userPrompt: string }> =
      (await wearPayloadRes.json()).payloads;
    expect(wearPayloads.length).toBeGreaterThanOrEqual(1);
    for (const payload of wearPayloads) {
      expect(payload.systemPrompt).not.toContain(secretPrivateNote);
      expect(payload.userPrompt).not.toContain(secretPrivateNote);
    }

    // 7. Prove Zod rejects non-owned Fragrance IDs in What to Wear Today
    await page
      .locator('[data-wear-note="true"]')
      .fill('Test rejection [TEST_FORCE_HALLUCINATED_ID]');
    await page.locator('[data-wear-submit="true"]').click();
    await expect(page.locator('[data-copilot-error="true"]')).toBeVisible();
    await expect(page.locator('[data-copilot-error="true"]')).toHaveAttribute(
      'data-error-code',
      'grounding_validation_failed',
    );
    await expect(page.locator('[data-wear-results="true"]')).toHaveCount(0);

    const unexpectedConsoleErrors = consoleErrors.filter(
      (msg) => !msg.includes('status of 422'),
    );
    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
