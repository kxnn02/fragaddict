import { expect, test } from '@playwright/test';
import { Client } from 'pg';

const TEST_AUTH_SECRET =
  process.env.FRAGADDICT_TEST_AUTH_SECRET || 'fragaddict-e2e-seam-secret';
const BANNED_ECOMMERCE_TERMS = ['Add to Cart', 'Checkout', 'Buy Now', 'Shop Now'];

test.describe('In-app /admin Roles Management Panel & API (#59)', () => {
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

  test('rejects signed-out and non-admin requests to /api/admin/roles with HTTP 403', async ({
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

    // 1. Anonymous callers get HTTP 403 on GET, POST, PATCH /api/admin/roles
    const anonGet = await request.get('/api/admin/roles');
    expect(anonGet.status()).toBe(403);

    const anonPost = await request.post('/api/admin/roles', {
      data: { handle: 'miko.santos', role: 'admin' },
    });
    expect(anonPost.status()).toBe(403);

    const anonPatch = await request.patch('/api/admin/roles', {
      data: { handle: 'miko.santos', role: 'admin' },
    });
    expect(anonPatch.status()).toBe(403);

    // 2. Signed-in non-admin Collector gets HTTP 403 and cannot view Admin Roles UI
    const collectorEmail = `roles.nonadmin.${projTag}.${stamp}@example.test`;
    const collectorHandle = `rnoadm.${projTag}.${stamp}`;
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
    await expect(page.getByRole('tab', { name: /Admin Roles/i })).toHaveCount(0);

    const nonAdminGet = await page.request.get('/api/admin/roles?q=miko');
    expect(nonAdminGet.status()).toBe(403);

    const nonAdminPost = await page.request.post('/api/admin/roles', {
      data: { handle: collectorHandle, role: 'admin' },
    });
    expect(nonAdminPost.status()).toBe(403);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('grants and revokes Admin role via /admin UI, enforces self-demotion & unlinked guards, records audit log, and immediately revokes access', async ({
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

    const adminEmail = `roles.admin.${projTag}.${stamp}@example.test`;
    const adminHandle = `radm.${projTag}.${stamp}`;
    const targetEmail = `roles.target.${projTag}.${stamp}@example.test`;
    const targetHandle = `rcol.${projTag}.${stamp}`;
    createdEmails.push(adminEmail, targetEmail);
    createdHandles.push(adminHandle, targetHandle);

    // 1. Create target Collector in a separate browser context (initially role: 'collector')
    const targetCtx = await browser.newContext({ viewport: vp });
    const targetLoginRes = await targetCtx.request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: {
        email: targetEmail,
        handle: targetHandle,
        displayName: 'Candidate Moderator',
        role: 'collector',
      },
    });
    expect(targetLoginRes.status()).toBe(200);

    // Confirm target starts with HTTP 403 on /api/admin/roles
    const beforeGrantAccess = await targetCtx.request.get('/api/admin/roles');
    expect(beforeGrantAccess.status()).toBe(403);

    // 2. Sign in as Admin in main page
    const adminLoginRes = await page.request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: {
        email: adminEmail,
        handle: adminHandle,
        displayName: 'Lead Moderator',
        role: 'admin',
      },
    });
    expect(adminLoginRes.status()).toBe(200);
    const adminLoginData = (await adminLoginRes.json()) as {
      collector: { id: string; handle: string };
    };
    const adminCollectorId = adminLoginData.collector.id;

    // 3. Open /admin and switch to Admin Roles tab
    await page.goto('/admin', { waitUntil: 'load' });
    await expect(
      page.getByRole('heading', { name: 'Moderation Queue' }),
    ).toBeVisible();

    await page.getByRole('tab', { name: /Admin Roles/i }).click();
    await expect(
      page.getByRole('heading', { name: 'Grant Admin Access' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Current Admin Collectors' }),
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

    // 4. Verify last-remaining-admin guard (UI single-admin disabled/protected state + API 409 last_admin_forbidden)
    // Temporarily stash any pre-existing admin rows in TEST_DATABASE_URL so adminHandle is guaranteed to be the sole Admin.
    const testDbUrl = process.env.TEST_DATABASE_URL;
    expect(testDbUrl).toBeTruthy();
    const pgClient = new Client({ connectionString: testDbUrl });
    await pgClient.connect();
    let stashedAdminIds: string[] = [];

    try {
      const otherAdmins = await pgClient.query<{ id: string }>(
        `SELECT id FROM collectors WHERE role = 'admin' AND id <> $1`,
        [adminCollectorId],
      );
      stashedAdminIds = otherAdmins.rows.map((r) => r.id);
      if (stashedAdminIds.length > 0) {
        await pgClient.query(
          `UPDATE collectors SET role = 'collector' WHERE id = ANY($1::uuid[])`,
          [stashedAdminIds],
        );
        await page.reload({ waitUntil: 'load' });
        await page.getByRole('tab', { name: /Admin Roles/i }).click();
      }

      await expect(page.getByTestId('admin-roles-total')).toHaveText('1 Admin');

      const selfRow = page.locator(
        `[data-testid="admin-role-row"][data-collector-handle="${adminHandle}"]`,
      );
      await expect(selfRow).toBeVisible();
      await expect(selfRow.getByText('You', { exact: true })).toBeVisible();
      await expect(selfRow).toContainText('Last remaining admin');
      await expect(
        selfRow.getByRole('button', { name: /Revoke Admin/i }),
      ).toBeDisabled();

      const lastAdminRes = await page.request.post('/api/admin/roles', {
        data: { collectorId: adminCollectorId, role: 'collector' },
      });
      expect(lastAdminRes.status()).toBe(409);
      const lastAdminData = (await lastAdminRes.json()) as {
        code?: string;
        error?: string;
      };
      expect(lastAdminData.code).toBe('last_admin_forbidden');

      // 5. Verify API-level guards: unlinked seeded collector (409), unknown handle (404), invalid payload (400)
      const unlinkedRes = await page.request.post('/api/admin/roles', {
        data: { handle: 'mikoscent', role: 'admin' },
      });
      expect(unlinkedRes.status()).toBe(409);
      const unlinkedData = (await unlinkedRes.json()) as { code?: string };
      expect(unlinkedData.code).toBe('collector_unlinked');

      const notFoundRes = await page.request.post('/api/admin/roles', {
        data: { handle: `ghost.${stamp}`, role: 'admin' },
      });
      expect(notFoundRes.status()).toBe(404);

      const invalidRes = await page.request.post('/api/admin/roles', {
        data: { role: 'admin' },
      });
      expect(invalidRes.status()).toBe(400);

      // 6. Search linked Collector by @handle and grant Admin role with optional reason
      const grantReason = `Trusted moderator onboarding ${stamp}`;
      const searchInput = page.getByPlaceholder(
        'Search linked Collectors by @handle or name…',
      );
      await searchInput.fill(`@${targetHandle}`);

      const targetOption = page.locator(
        `[data-testid="admin-role-search-option"][data-collector-handle="${targetHandle}"]`,
      );
      await expect(targetOption).toBeVisible();
      await targetOption.click();

      await expect(page.getByTestId('admin-role-selected')).toContainText(
        `@${targetHandle}`,
      );

      const grantReasonInput = page.getByPlaceholder('Trusted community moderator');
      await grantReasonInput.fill(grantReason);

      await page.getByRole('button', { name: 'Grant Admin' }).click();

      // Immediate UI update: target appears in Current Admin Collectors list (now 2 Admins)
      const targetAdminRow = page.locator(
        `[data-testid="admin-role-row"][data-collector-handle="${targetHandle}"]`,
      );
      await expect(targetAdminRow).toBeVisible();
      await expect(page.getByTestId('admin-roles-total')).toHaveText('2 Admins');

      // With 2 Admins active, self-demotion is specifically rejected with self_demotion_forbidden (409)
      await expect(
        selfRow.getByRole('button', { name: /Revoke Admin/i }),
      ).toBeDisabled();
      const selfDemoteRes = await page.request.post('/api/admin/roles', {
        data: { collectorId: adminCollectorId, role: 'collector' },
      });
      expect(selfDemoteRes.status()).toBe(409);
      const selfDemoteData = (await selfDemoteRes.json()) as {
        code?: string;
        error?: string;
      };
      expect(selfDemoteData.code).toBe('self_demotion_forbidden');

      // Target Collector immediately gains /admin API access (HTTP 200)
      const afterGrantAccess = await targetCtx.request.get('/api/admin/roles');
      expect(afterGrantAccess.status()).toBe(200);

      // Verify Audit Log tab immediately reflects grant_admin_role with source: admin_ui and acting admin
      await page.getByRole('tab', { name: /Audit Log/i }).click();
      const grantAuditRow = page
        .locator('[data-audit-action="grant_admin_role"][data-audit-source="admin_ui"]')
        .filter({ hasText: `@${targetHandle}` })
        .first();
      await expect(grantAuditRow).toBeVisible();
      await expect(grantAuditRow).toContainText(`@${adminHandle}`);
      await expect(grantAuditRow).toContainText(grantReason);

      // 7. Return to Admin Roles tab and revoke the newly granted Admin with confirmation
      await page.getByRole('tab', { name: /Admin Roles/i }).click();
      await expect(targetAdminRow).toBeVisible();

      // Dismiss any transient toast notification that could overlap mobile actions
      const toastCloseBtns = page.locator('.shelf-toast-close');
      const toastCount = await toastCloseBtns.count();
      for (let i = 0; i < toastCount; i += 1) {
        await toastCloseBtns.first().click({ force: true }).catch(() => {});
      }

      const revokeBtn = targetAdminRow.getByRole('button', { name: /Revoke Admin/i });
      await revokeBtn.scrollIntoViewIfNeeded();
      await revokeBtn.click();

      const revokeReason = `Completed rotation ${stamp}`;
      const revokeReasonInput = page.getByPlaceholder(
        'Moderator rotation or offboarding',
      );
      await expect(revokeReasonInput).toBeVisible();
      await revokeReasonInput.fill(revokeReason);

      await page.getByRole('button', { name: 'Confirm Revoke' }).click();

      // Immediate UI update: target is removed from Current Admin Collectors list (back to 1 Admin)
      await expect(targetAdminRow).toHaveCount(0);
      await expect(page.getByTestId('admin-roles-total')).toHaveText('1 Admin');

      // Revoked Collector immediately receives HTTP 403 on /admin endpoints on next request
      const afterRevokeRoles = await targetCtx.request.get('/api/admin/roles');
      expect(afterRevokeRoles.status()).toBe(403);

      const afterRevokeQueue = await targetCtx.request.get('/api/admin/queue');
      expect(afterRevokeQueue.status()).toBe(403);

      // Verify Audit Log records revoke_admin_role with source: admin_ui and acting admin
      await page.getByRole('tab', { name: /Audit Log/i }).click();
      const revokeAuditRow = page
        .locator('[data-audit-action="revoke_admin_role"][data-audit-source="admin_ui"]')
        .filter({ hasText: `@${targetHandle}` })
        .first();
      await expect(revokeAuditRow).toBeVisible();
      await expect(revokeAuditRow).toContainText(`@${adminHandle}`);
      await expect(revokeAuditRow).toContainText(revokeReason);
    } finally {
      if (stashedAdminIds.length > 0) {
        await pgClient.query(
          `UPDATE collectors SET role = 'admin' WHERE id = ANY($1::uuid[])`,
          [stashedAdminIds],
        );
      }
      await pgClient.end();
      await targetCtx.close();
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
