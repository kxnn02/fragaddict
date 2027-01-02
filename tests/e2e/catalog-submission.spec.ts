import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const TEST_AUTH_SECRET =
  process.env.FRAGADDICT_TEST_AUTH_SECRET || 'fragaddict-e2e-seam-secret';
const BANNED_ECOMMERCE_TERMS = ['Add to Cart', 'Checkout', 'Buy Now', 'Shop Now'];
const ARTIFACTS_DIR = path.resolve(process.cwd(), '.verification-artifacts', 'latest');
const SAMPLE_BOTTLE_JPG = path.resolve(
  process.cwd(),
  'public',
  'bottles',
  'scent-therapy-woody-sage.jpg',
);

test.describe('Catalog Submission (Instant Pending on Submitter Shelf) + R2 Stub (#23)', () => {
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

  test('redirects signed-out visitors to /login preserving catalog search context', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.goto('/catalog?q=UnlistedPinoyScent', { waitUntil: 'load' });
    const emptySubmitBtn = page
      .locator('.catalog-empty [data-submit-fragrance-trigger="true"]');
    await expect(emptySubmitBtn).toBeVisible();
    await emptySubmitBtn.click();

    await expect(page).toHaveURL(/\/login\?next=%2Fcatalog%3Fq%3DUnlistedPinoyScent/);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('submits missing Fragrance with R2 photo upload, shows Pending immediately on owner Shelf, and strictly isolates it publicly', async ({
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
    const vp = page.viewportSize() ?? { width: 390, height: 844 };

    const emailA = `submitter.${projTag}.${stamp}@example.test`;
    const handleA = `sub.${projTag}.${stamp}`;
    const emailB = `bystander.${projTag}.${stamp}@example.test`;
    const handleB = `bys.${projTag}.${stamp}`;
    createdEmails.push(emailA, emailB);
    createdHandles.push(handleA, handleB);

    const proposedHouseName = `Atelier Intramuros ${projTag.toUpperCase()} ${stamp}`;
    const pendingFragName = `Sampaguita Midnight ${projTag.toUpperCase()} ${stamp}`;
    const secondFragName = `Calamansi Mist ${projTag.toUpperCase()} ${stamp}`;

    // Sign in Collector A with 1 published starter Fragrance (Creed Aventus)
    const loginARes = await page.request.post('/api/test/auth/session', {
      headers: { 'x-test-auth-secret': TEST_AUTH_SECRET },
      data: {
        email: emailA,
        handle: handleA,
        displayName: 'Catalog Submitter',
        starterFragranceSlugs: ['creed-aventus'],
      },
    });
    expect(loginARes.status()).toBe(200);

    // 1) Search for missing fragrance on /catalog and open lazy-loaded Submit Fragrance sheet
    await page.goto(`/catalog?q=${encodeURIComponent(pendingFragName)}`, {
      waitUntil: 'load',
    });
    const emptySubmitBtn = page.locator(
      '.catalog-empty [data-submit-fragrance-trigger="true"]',
    );
    await expect(emptySubmitBtn).toBeVisible();
    await emptySubmitBtn.click();

    const expectedVariant = isMobile ? 'drawer' : 'dialog';
    const sheet = page.locator(`[data-responsive-sheet="${expectedVariant}"]`);
    await expect(sheet).toBeVisible();

    // Verify >= 16px input font sizes, zero horizontal overflow, zero ecommerce terms
    const sheetAudit = await sheet.evaluate((el) => {
      const fields = Array.from(
        el.querySelectorAll('input:not([type="file"]), textarea, select'),
      );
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
    expect(sheetAudit.fontSizes.length).toBeGreaterThanOrEqual(4);
    for (const size of sheetAudit.fontSizes) {
      expect(size).toBeGreaterThanOrEqual(16);
    }
    for (const banned of BANNED_ECOMMERCE_TERMS) {
      expect(sheetAudit.text).not.toContain(banned);
    }

    // 2) Propose a new Filipino Artisan House, keep Price Tier optional, pick Inspired-By via Base UI Combobox
    await sheet
      .getByRole('group', { name: 'House source' })
      .getByRole('button', { name: 'Propose New House' })
      .click();
    await sheet.getByLabel('Proposed House Name').fill(proposedHouseName);
    await sheet
      .getByRole('group', { name: 'Proposed House Origin Tier' })
      .getByRole('button', { name: 'Filipino Artisan' })
      .click();

    // Fragrance Name is pre-filled from the empty catalog search query
    await expect(sheet.getByLabel('2. Fragrance Name')).toHaveValue(pendingFragName);
    await sheet
      .getByRole('group', { name: 'Fragrance Concentration' })
      .getByRole('button', { name: 'Extrait' })
      .click();

    // Base UI Combobox for optional Inspired-By Link target
    const inspiredInput = sheet.getByLabel('Inspired-By Link target Fragrance');
    await inspiredInput.fill('Aventus');
    const aventusOption = page
      .locator('.rsheet-combobox-item')
      .filter({ hasText: 'Creed — Aventus' })
      .first();
    await expect(aventusOption).toBeVisible();
    await aventusOption.click();
    await expect(sheet.locator('[data-inspired-selected="creed-aventus"]')).toBeVisible();

    // 3) Reject invalid SVG file, then upload valid JPG via R2 presigned PUT stub
    const fileInput = sheet.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: 'bad.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    });
    await expect(sheet.locator('.rsheet-alert')).toContainText(
      /Upload a JPG, PNG, or WebP bottle photo/i,
    );

    const jpgBuffer = fs.readFileSync(SAMPLE_BOTTLE_JPG);
    await fileInput.setInputFiles({
      name: 'sampaguita-bottle.jpg',
      mimeType: 'image/jpeg',
      buffer: jpgBuffer,
    });
    await expect(sheet.locator('[data-upload-status="ready"]')).toBeVisible();

    // Optional accords & notes
    await sheet
      .getByRole('group', { name: 'Fragrance accords' })
      .getByRole('button', { name: 'White Floral' })
      .click();
    await sheet
      .getByRole('group', { name: 'Fragrance accords' })
      .getByRole('button', { name: 'Woody' })
      .click();
    await sheet.getByLabel('Top notes').fill('Calamansi, Bergamot');

    // Proof screenshot of open Submit Fragrance ResponsiveSheet
    await page.waitForTimeout(300);
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    await page.screenshot({
      path: path.join(
        ARTIFACTS_DIR,
        `catalog-submission-sheet-${testInfo.project.name}-${vp.width}x${vp.height}.png`,
      ),
      fullPage: false,
    });

    // Capture the POST /api/catalog/submissions response so we can probe isolation by exact slug/id
    const submissionResponsePromise = page.waitForResponse(
      (res) =>
        res.url().includes('/api/catalog/submissions') &&
        res.request().method() === 'POST',
    );
    await sheet.getByRole('button', { name: 'Submit & Add to Collection' }).click();
    const submissionRes = await submissionResponsePromise;
    expect(submissionRes.status()).toBe(201);
    const submissionJson = (await submissionRes.json()) as {
      fragrance: { id: string; slug: string; status: string; imageUrl: string | null };
      house: { id: string; slug: string; name: string; status: string };
      shelfUrl: string;
    };
    expect(submissionJson.fragrance.status).toBe('pending');
    expect(submissionJson.house.status).toBe('pending');
    expect(submissionJson.fragrance.imageUrl).toMatch(
      /^\/api\/test\/storage\/object\/submissions\/.+\.jpg$/,
    );

    // 4) Submitter immediately sees Pending entry on their own /@[handle] Shelf
    await expect(page).toHaveURL(new RegExp(`/@${handleA.replace(/\./g, '\\.')}`));
    const spotlight = page.locator('[data-shelf-mode="spotlight"]');
    await expect(spotlight).toBeVisible();
    await expect(spotlight.locator('.c-title')).toHaveText(pendingFragName);
    await expect(spotlight.locator('[data-pending-badge="true"]')).toContainText('Pending');
    await expect(spotlight.locator('[data-pending-notice="true"]')).toContainText(
      /Pending review/i,
    );
    // Pending entry omits public View fragrance link (which is 404 publicly)
    await expect(spotlight.getByRole('link', { name: /View fragrance/i })).toHaveCount(0);

    // Uploaded R2 stub bottle photo renders cleanly with naturalWidth > 0
    const heroImg = spotlight.locator('.c-hero-figure img');
    await expect(heroImg).toBeVisible();
    const imgDiagnostics = await page.evaluate(async () => {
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
      return {
        broken: imgs
          .filter((img) => !img.complete || img.naturalWidth === 0)
          .map((img) => img.getAttribute('src')),
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    expect(imgDiagnostics.broken).toEqual([]);
    expect(imgDiagnostics.overflow).toBe(false);

    // Proof screenshot of owner's Spotlight showing Pending badge + uploaded R2 bottle photo
    await page.screenshot({
      path: path.join(
        ARTIFACTS_DIR,
        `catalog-submission-owner-spotlight-${testInfo.project.name}-${vp.width}x${vp.height}.png`,
      ),
      fullPage: true,
    });

    // Verify Wall mode displays Pending badge on slab caption too
    await page.getByRole('group', { name: 'Shelf layout' }).getByRole('button', { name: 'Wall' }).click();
    const wall = page.locator('[data-shelf-mode="wall"]');
    await expect(wall).toBeVisible();
    await expect(
      wall.locator(`[data-shelf-entry="${submissionJson.fragrance.slug}"]`),
    ).toHaveAttribute('data-catalog-status', 'pending');
    await expect(wall.locator('[data-pending-badge="true"]').first()).toContainText('Pending');
    await page.waitForTimeout(220);

    await page.screenshot({
      path: path.join(
        ARTIFACTS_DIR,
        `catalog-submission-owner-wall-${testInfo.project.name}-${vp.width}x${vp.height}.png`,
      ),
      fullPage: false,
    });

    // Submitter can also edit their Pending Shelf Entry (e.g., Full Bottle -> Decant)
    await wall.locator(`[data-shelf-entry="${submissionJson.fragrance.slug}"]`).click();
    await expect(spotlight).toBeVisible();
    await spotlight.getByRole('button', { name: 'Edit Entry' }).click();
    await expect(sheet).toBeVisible();
    await sheet
      .getByRole('group', { name: 'Bottle Format' })
      .getByRole('button', { name: 'Decant' })
      .click();
    await sheet.getByRole('button', { name: 'Save Changes' }).click();
    await expect(sheet).toBeHidden();
    await expect(spotlight.locator('.c-meta')).toContainText('Owned · Decant · Extrait');

    // Also submit a second photo-less Pending Fragrance directly from /@[handle] using an existing published House
    await page.locator('[data-submit-fragrance-trigger="true"]').click();
    await expect(sheet).toBeVisible();
    const houseComboInput = sheet.getByLabel('Search existing House');
    await houseComboInput.fill('Wren Atelier');
    const wrenOption = page
      .locator('.rsheet-combobox-item')
      .filter({ hasText: 'Wren Atelier' })
      .first();
    await expect(wrenOption).toBeVisible();
    await wrenOption.click();
    await sheet.getByLabel('2. Fragrance Name').fill(secondFragName);
    await sheet
      .getByRole('group', { name: 'Optional PHP Price Tier' })
      .getByRole('button', { name: '₱₱', exact: true })
      .click();
    await sheet
      .getByRole('group', { name: 'Initial Collection Status' })
      .getByRole('button', { name: 'Wishlist' })
      .click();
    await sheet.getByRole('button', { name: 'Submit & Add to Collection' }).click();
    await expect(sheet).toBeHidden();
    await expect(spotlight.locator('.c-title')).toHaveText(secondFragName);
    await expect(
      spotlight.locator('.c-hero-figure [data-artifact-kind="archival-box"]'),
    ).toBeVisible();

    // 5) Guard against external hotlink URLs or tampered imageKeys at the API boundary
    const hotlinkAttempt = await page.request.post('/api/catalog/submissions', {
      data: {
        houseMode: 'new',
        proposedHouseName: 'Hotlink House',
        proposedHouseOriginTier: 'Filipino Artisan',
        name: 'Hotlink Attempt',
        concentration: 'EDP',
        imageKey: 'https://fimgs.net/mdimg/perfume/375x500.12345.jpg',
      },
    });
    expect(hotlinkAttempt.status()).toBe(400);

    // 6) Strict Public Isolation: Discover, /catalog, search API, houses API, detail, house, and anonymous /@[handle]
    for (const publicRoute of [
      '/',
      '/catalog',
      '/fragrances/creed-aventus',
      '/houses/wren-atelier',
      `/@${handleA}`,
      `/@${handleA}?mode=spotlight&entry=${encodeURIComponent(submissionJson.fragrance.slug)}`,
    ]) {
      const anonRes = await request.get(publicRoute);
      expect(anonRes.status(), `HTTP 200 expected for ${publicRoute}`).toBe(200);
      const html = await anonRes.text();
      expect(html, `pendingFragName leaked on ${publicRoute}`).not.toContain(pendingFragName);
      expect(html, `proposedHouseName leaked on ${publicRoute}`).not.toContain(
        proposedHouseName,
      );
      expect(html, `secondFragName leaked on ${publicRoute}`).not.toContain(secondFragName);
      if (submissionJson.fragrance.imageUrl) {
        expect(html, `pending imageUrl leaked on ${publicRoute}`).not.toContain(
          submissionJson.fragrance.imageUrl,
        );
      }
    }

    // Public /catalog?q=<pendingName> must return 0 matches (only echoing the empty-state query)
    const catalogSearchRes = await request.get(
      `/catalog?q=${encodeURIComponent(pendingFragName)}`,
    );
    expect(catalogSearchRes.status()).toBe(200);
    const catalogSearchHtml = await catalogSearchRes.text();
    expect(catalogSearchHtml).toContain('No fragrances match');
    expect(catalogSearchHtml).not.toContain(submissionJson.fragrance.slug);
    expect(catalogSearchHtml).not.toContain(proposedHouseName);
    if (submissionJson.fragrance.imageUrl) {
      expect(catalogSearchHtml).not.toContain(submissionJson.fragrance.imageUrl);
    }

    // Direct RSC: 1 payload on anonymous /@[handle] must exclude Pending entries
    const anonRscRes = await request.get(`/@${handleA}`, { headers: { RSC: '1' } });
    expect(anonRscRes.status()).toBe(200);
    expect(anonRscRes.headers()['content-type'] ?? '').toContain('text/x-component');
    const anonRscText = await anonRscRes.text();
    expect(anonRscText).toContain('Creed');
    expect(anonRscText).not.toContain(pendingFragName);
    expect(anonRscText).not.toContain(proposedHouseName);
    expect(anonRscText).not.toContain(secondFragName);

    // Direct /fragrances/[pendingSlug] and /houses/[pendingHouseSlug] return 404
    const pendingFragPage = await request.get(`/fragrances/${submissionJson.fragrance.slug}`);
    expect(pendingFragPage.status()).toBe(404);
    const pendingHousePage = await request.get(`/houses/${submissionJson.house.slug}`);
    expect(pendingHousePage.status()).toBe(404);

    // Autocomplete search API and houses API exclude Pending rows
    const searchApiRes = await request.get(
      `/api/catalog/search?q=${encodeURIComponent(pendingFragName)}`,
    );
    expect(searchApiRes.status()).toBe(200);
    const searchApiJson = (await searchApiRes.json()) as { items: unknown[] };
    expect(searchApiJson.items).toEqual([]);

    const housesApiRes = await request.get('/api/catalog/houses');
    expect(housesApiRes.status()).toBe(200);
    const housesApiText = await housesApiRes.text();
    expect(housesApiText).not.toContain(proposedHouseName);

    // 7) Second signed-in Collector B cannot see Pending entries on /@[handleA] or attach Shelf Entries to them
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
          displayName: 'Bystander Collector',
        },
      });
      expect(loginBRes.status()).toBe(200);

      const pageB = await contextB.newPage();
      await pageB.goto(`/@${handleA}`, { waitUntil: 'load' });
      await expect(pageB.locator('[data-pending-badge="true"]')).toHaveCount(0);
      expect(await pageB.locator('body').innerText()).not.toContain(pendingFragName);
      expect(await pageB.content()).not.toContain(pendingFragName);
      expect(await pageB.content()).not.toContain(proposedHouseName);

      const viewerBRscRes = await contextB.request.get(`/@${handleA}`, {
        headers: { RSC: '1' },
      });
      expect(viewerBRscRes.status()).toBe(200);
      expect(viewerBRscRes.headers()['content-type'] ?? '').toContain('text/x-component');
      const viewerBRscText = await viewerBRscRes.text();
      expect(viewerBRscText).not.toContain(pendingFragName);
      expect(viewerBRscText).not.toContain(proposedHouseName);

      // Collector B cannot add Collector A's Pending Fragrance to their own Shelf
      const crossAddRes = await contextB.request.post('/api/shelf/entries', {
        data: {
          fragranceId: submissionJson.fragrance.id,
          status: 'Owned',
          bottleFormat: 'Full Bottle',
        },
      });
      expect(crossAddRes.status()).toBe(404);
    } finally {
      await contextB.close().catch(() => {});
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
