import { expect, test } from '@playwright/test';

const BANNED_ECOMMERCE_TERMS = ['Add to Cart', 'Checkout', 'Buy Now', 'Shop Now'];

test.describe('Public Fragrance Detail & House Detail', () => {
  test('navigates Discover -> Fragrance Detail -> House Detail -> bidirectional Inspired-By -> Discover', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    await page.goto('/', { waitUntil: 'load' });
    await page.locator('[data-specimen-slug="armaf-club-de-nuit-intense-man-edt"] a').click();
    await expect(page).toHaveURL('/fragrances/armaf-club-de-nuit-intense-man-edt');

    // SEO metadata and clean topbar (no raw internal route slugs)
    await expect(page).toHaveTitle(/Club de Nuit Intense Man.*Armaf/i);
    const fragTopbarText = await page.locator('.detail-topbar').innerText();
    expect(fragTopbarText).not.toContain('/fragrances/');
    expect(fragTopbarText).toContain('Catalog');
    expect(fragTopbarText).toContain('Armaf');
    const metaDesc = await page.locator('meta[name="description"]').getAttribute('content');
    expect(metaDesc && metaDesc.trim().length).toBeGreaterThan(20);

    // Zero horizontal overflow
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    // Non-ecommerce boundary and no synthetic prototype reviews
    const mainText = await page.locator('main').innerText();
    for (const banned of BANNED_ECOMMERCE_TERMS) {
      expect(mainText).not.toContain(banned);
    }
    expect(mainText).not.toContain('Prototype sample review');
    expect(mainText).not.toContain('Prototype sample:');

    // Photographed cutout loaded cleanly
    const heroImg = page.locator('.detail-plinth img');
    await expect(heroImg).toBeVisible();
    const imgLoaded = await heroImg.evaluate((el) => {
      const img = el as HTMLImageElement;
      return img.complete && img.naturalWidth > 0;
    });
    expect(imgLoaded).toBe(true);

    // Inspired-By Links and Similarity Votes render in separate sections
    const inspiredSection = page.locator('section[aria-label="Inspired-By Links"]');
    const similaritySection = page.locator('section[aria-label="Similarity Votes"]');
    await expect(inspiredSection).toBeVisible();
    await expect(similaritySection).toBeVisible();

    await expect(inspiredSection).toContainText('Creed — Aventus');
    await expect(inspiredSection).toContainText('Closeness');
    await expect(inspiredSection).toContainText('Performance vs. Original');
    await expect(inspiredSection).not.toContainText('Supremacy Not Only Intense');

    await expect(similaritySection).toContainText('Afnan — Supremacy Not Only Intense');
    await expect(similaritySection).not.toContainText('Creed — Aventus');

    // Fragrance Detail -> House Detail (Armaf)
    await page.locator('header.detail-header').getByRole('link', { name: 'Armaf', exact: true }).click();
    await expect(page).toHaveURL('/houses/armaf');
    const houseTopbarText = await page.locator('.detail-topbar').innerText();
    expect(houseTopbarText).not.toContain('/houses/');
    expect(houseTopbarText).toContain('Catalog');
    expect(houseTopbarText).toContain('Middle Eastern');
    await expect(page).toHaveTitle(/Armaf.*Middle Eastern/i);
    const houseMetaDesc = await page.locator('meta[name="description"]').getAttribute('content');
    expect(houseMetaDesc && houseMetaDesc.trim().length).toBeGreaterThan(20);
    await expect(page.locator('header.house-header')).toContainText('Middle Eastern');
    await expect(
      page.locator('section[aria-label="Official House and Where to Sniff"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-specimen-slug="armaf-club-de-nuit-intense-man-edt"]'),
    ).toBeVisible();

    // Navigate back to Armaf CDNIM -> bidirectional jump to Creed Aventus (typographic fallback)
    await page.goBack();
    await expect(page).toHaveURL('/fragrances/armaf-club-de-nuit-intense-man-edt');
    await page
      .locator('section[aria-label="Inspired-By Links"]')
      .getByRole('link', { name: /Creed — Aventus/i })
      .click();
    await expect(page).toHaveURL('/fragrances/creed-aventus');

    await expect(page.locator('[data-specimen-kind="typographic"]')).toBeVisible();
    const creedInspired = page.locator('section[aria-label="Inspired-By Links"]');
    await expect(creedInspired).toContainText('Dupes & Inspired-By Alternatives');
    await expect(creedInspired).toContainText('Father & Son — Debonair');
    await expect(creedInspired).toContainText('Armaf — Club de Nuit Intense Man');

    // Check zero broken images on Creed Aventus page
    const creedImgs = await page.locator('img').evaluateAll((imgs) =>
      imgs.map((el) => {
        const img = el as HTMLImageElement;
        return { src: img.getAttribute('src'), complete: img.complete, naturalWidth: img.naturalWidth };
      }),
    );
    for (const img of creedImgs) {
      expect(img.complete, `image incomplete: ${img.src}`).toBe(true);
      expect(img.naturalWidth, `image broken: ${img.src}`).toBeGreaterThan(0);
    }

    // Creed Aventus -> Creed House Detail -> Back to Discover
    await page.locator('header.detail-header').getByRole('link', { name: 'Creed', exact: true }).click();
    await expect(page).toHaveURL('/houses/creed');
    await page.getByRole('link', { name: 'Back to Discover' }).click();
    await expect(page).toHaveURL('/');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('renders Filipino Artisan House Detail, resolved typographic detail, and PNG dual-section Fragrance Detail', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    // Filipino Artisan House Detail
    await page.goto('/houses/wren-atelier', { waitUntil: 'load' });
    await expect(page).toHaveTitle(/Wren Atelier.*Filipino Artisan/i);
    await expect(page.locator('header.house-header')).toContainText('Filipino Artisan');
    await expect(page.locator('header.house-header')).toContainText('Est. 2023');

    const refLinks = page.locator('section[aria-label="Official House and Where to Sniff"] a');
    expect(await refLinks.count()).toBeGreaterThan(0);
    for (const rel of await refLinks.evaluateAll((els) => els.map((e) => e.getAttribute('rel')))) {
      expect(rel).toBe('noopener noreferrer nofollow');
    }

    const smokyCard = page.locator('[data-specimen-slug="wren-atelier-smoky-gourmand"]');
    await expect(smokyCard).toBeVisible();
    const smokyImgLoaded = await smokyCard.locator('img').evaluate((el) => {
      const img = el as HTMLImageElement;
      return img.complete && img.naturalWidth > 0;
    });
    expect(smokyImgLoaded).toBe(true);

    // Resolved typographic Fragrance Detail (starter spot-checks cleared per #28)
    await page.goto('/fragrances/parfums-astraux-yosi-break', { waitUntil: 'load' });
    await expect(page.locator('[data-specimen-kind="typographic"]')).toBeVisible();
    await expect(page.locator('.spotcheck-note')).toHaveCount(0);

    // PNG Fragrance Detail with both Inspired-By Link and Similarity Vote sections
    await page.goto('/fragrances/parfums-de-marly-althair', { waitUntil: 'load' });
    const althairImg = page.locator('.detail-plinth img.is-png');
    await expect(althairImg).toBeVisible();
    const althairLoaded = await althairImg.evaluate((el) => {
      const img = el as HTMLImageElement;
      return img.complete && img.naturalWidth > 0;
    });
    expect(althairLoaded).toBe(true);
    await expect(page.locator('section[aria-label="Inspired-By Links"]')).toContainText(
      'French Avenue — Liquid Brun',
    );
    await expect(page.locator('section[aria-label="Similarity Votes"]')).toContainText(
      'Lattafa — Khamrah',
    );

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('returns 404 for unknown Fragrance and House slugs', async ({ page, request }) => {
    const unknownFragRes = await request.get('/fragrances/unknown-fragrance-slug');
    expect(unknownFragRes.status()).toBe(404);

    const unknownHouseRes = await request.get('/houses/unknown-house-slug');
    expect(unknownHouseRes.status()).toBe(404);

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    const navRes = await page.goto('/fragrances/unknown-fragrance-slug', { waitUntil: 'load' });
    expect(navRes?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'Entry not found' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to Discover' })).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('renders honest 0-review Estimated fit pills, keyboard-accessible help popovers, and top-left desktop origin tag (#52)', async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.goto('/fragrances/wren-atelier-smoky-gourmand', { waitUntil: 'load' });

    // 1. 0-review telemetry renders quiet outlined Estimated fit pills + inline CTA (no colored 50%/60% inferred bars)
    const estimatedBlock = page.locator('[data-wear-telemetry="estimated"]');
    await expect(estimatedBlock).toBeVisible();
    await expect(estimatedBlock).toContainText('Estimated fit');
    expect(await estimatedBlock.locator('[data-estimated-fit-pill]').count()).toBeGreaterThan(0);
    await expect(page.locator('[data-wear-telemetry="live"]')).toHaveCount(0);
    await expect(page.locator('.wear-fill.is-inferred')).toHaveCount(0);

    const firstReportBtn = page.locator('[data-log-first-report-btn="true"]');
    await expect(firstReportBtn).toBeVisible();
    await expect(firstReportBtn).toContainText('Log the first PH wear report');

    // 2. Desktop (1440x900) origin tag is anchored cleanly at the top-left of .detail-visual-col
    if (testInfo.project.name === 'desktop') {
      const visualCol = page.locator('.detail-visual-col');
      const originTag = page.locator('.detail-visual-col > [data-detail-origin-tag="true"]');
      await expect(originTag).toBeVisible();
      const [colBox, tagBox] = await Promise.all([
        visualCol.boundingBox(),
        originTag.boundingBox(),
      ]);
      expect(colBox).not.toBeNull();
      expect(tagBox).not.toBeNull();
      expect(Math.abs(tagBox!.x - colBox!.x - 20)).toBeLessThanOrEqual(2);
      expect(Math.abs(tagBox!.y - colBox!.y - 20)).toBeLessThanOrEqual(2);
    }

    // 3. Keyboard-accessible '?' help popovers for Concentration and Inspired-By vs. Similarity
    const concentrationTrigger = page.locator('[data-help-trigger="concentration"]');
    await concentrationTrigger.focus();
    await page.keyboard.press('Enter');
    const concentrationPopover = page.locator('[data-help-popover="concentration"]');
    await expect(concentrationPopover).toBeVisible();
    await expect(concentrationPopover).toContainText('EDP');
    await page.keyboard.press('Escape');
    await expect(concentrationPopover).toBeHidden();

    // Check Inspired-By vs. Similarity popover on a fragrance with both sections
    await page.goto('/fragrances/armaf-club-de-nuit-intense-man-edt', { waitUntil: 'load' });
    const iblTrigger = page.locator('[data-help-trigger="inspired-by-vs-similarity"]').first();
    await iblTrigger.focus();
    await page.keyboard.press('Enter');
    const iblPopover = page.locator('[data-help-popover="inspired-by-vs-similarity"]');
    await expect(iblPopover).toBeVisible();
    await expect(iblPopover).toContainText('Inspired-By Links');
    await expect(iblPopover).toContainText('Similarity Votes');
    await page.keyboard.press('Escape');
    await expect(iblPopover).toBeHidden();

    // 4. Signed-out click on Log the first PH wear report redirects to /login?next=...
    await page.goto('/fragrances/wren-atelier-smoky-gourmand', { waitUntil: 'load' });
    await page.locator('[data-log-first-report-btn="true"]').click();
    await expect(page).toHaveURL(
      new RegExp(`/login\\?next=${encodeURIComponent('/fragrances/wren-atelier-smoky-gourmand')}`),
    );

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
