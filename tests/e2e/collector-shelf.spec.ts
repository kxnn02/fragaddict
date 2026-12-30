import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const BANNED_ECOMMERCE_TERMS = ['Add to Cart', 'Checkout', 'Buy Now', 'Shop Now'];

type SeedCollector = {
  handle: string;
  shelfEntries: Array<{
    fragranceSlug: string;
    status: string;
    bottleFormat: string;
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

test.describe('Public Collector Shelf (/@[handle])', () => {
  test('surfaces sample public Shelf links from /shelf without login', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    const res = await page.goto('/shelf', { waitUntil: 'load' });
    expect(res?.status()).toBe(200);

    for (const handle of ['/@mikoscent', '/@claire.sniffs', '/@jelo.fragcom']) {
      await expect(page.locator(`a[href="${handle}"]`).first()).toBeVisible();
    }

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    const bodyText = await page.locator('main').innerText();
    for (const banned of BANNED_ECOMMERCE_TERMS) {
      expect(bodyText).not.toContain(banned);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('renders Wall (including Night vitrine), Tray, Spotlight, filters, Share toast, and breakdown cleanly', async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    const res = await page.goto('/@mikoscent', { waitUntil: 'load' });
    expect(res?.status()).toBe(200);
    await expect(page).toHaveTitle(/@mikoscent.*Miko Reyes/i);
    const metaDesc = await page.locator('meta[name="description"]').getAttribute('content');
    expect(metaDesc && metaDesc.trim().length).toBeGreaterThan(20);

    // Zero horizontal overflow & zero ecommerce UI
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    const mainText = await page.locator('main').innerText();
    for (const banned of BANNED_ECOMMERCE_TERMS) {
      expect(mainText).not.toContain(banned);
    }

    // Wall mode renders Full Bottle cutouts, archival boxes, 10ml Decant atomizer, and 2ml Sample card
    const wall = page.locator('[data-shelf-mode="wall"]');
    await expect(wall).toBeVisible();
    await expect(wall.locator('[data-shelf-entry]')).toHaveCount(6);
    await expect(wall.locator('[data-artifact-kind="decant"]')).toHaveCount(1);
    await expect(wall.locator('[data-artifact-kind="sample"]')).toHaveCount(1);
    await expect(wall.locator('[data-artifact-kind="archival-box"]')).toHaveCount(3);
    await expect(wall.locator('[data-artifact-kind="bottle"]')).toHaveCount(1);

    // Verify all images loaded cleanly and NO ancestor wrapper creates cutout stacking isolation
    const blendingAudit = await page.evaluate(async () => {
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
          if (
            style.transform !== 'none' ||
            opacity < 1 ||
            style.zIndex !== 'auto'
          ) {
            isolatingAncestors.push(
              `${current.className || current.tagName} (transform=${style.transform}, opacity=${style.opacity}, zIndex=${style.zIndex})`,
            );
          }
          current = current.parentElement;
        }
      }

      return { imageCount: imgs.length, broken, isolatingAncestors };
    });

    expect(blendingAudit.imageCount).toBeGreaterThan(0);
    expect(blendingAudit.broken).toEqual([]);
    expect(blendingAudit.isolatingAncestors).toEqual([]);

    // Floating PH climate pill switches Wall to localized #1D1C1A Vitrine Night alcove on Night
    const climateGroup = page.getByRole('group', { name: 'Tropical climate spotlight' });
    await climateGroup.getByRole('button', { name: 'Night', exact: true }).click();
    await expect(wall).toHaveAttribute('data-mood', 'night');
    const nightBg = await wall
      .locator('.wall-bottles-row')
      .first()
      .evaluate((el) => window.getComputedStyle(el).backgroundColor);
    expect(nightBg).toBe('rgb(29, 28, 26)');

    // F2: Night vitrine bottles must render as transparent cutouts with zero opaque white sticker box
    const nightBottleBgs = await wall
      .locator('.wall-bottle-img')
      .evaluateAll((imgs) =>
        imgs.map((img) => ({
          src: img.getAttribute('src'),
          bg: window.getComputedStyle(img).backgroundColor,
        })),
      );
    expect(nightBottleBgs.length).toBeGreaterThan(0);
    for (const item of nightBottleBgs) {
      expect(item.bg).toBe('rgba(0, 0, 0, 0)');
    }
    const artifactsDir = path.resolve(process.cwd(), '.verification-artifacts', 'latest');
    fs.mkdirSync(artifactsDir, { recursive: true });
    await wall.screenshot({
      path: path.join(artifactsDir, `collector-shelf-night-${testInfo.project.name}.png`),
    });

    // Reset climate to All
    await climateGroup.getByRole('button', { name: 'All', exact: true }).click();
    await expect(wall).toHaveAttribute('data-mood', 'day');

    // Bottle Format filter narrows Wall entries cleanly
    const selectFormat = async (label: 'Decant' | 'Sample' | 'Full Bottle' | 'All') => {
      if (testInfo.project.name === 'mobile') {
        await page.locator('[data-shelf-format-select="true"]').click();
        await page
          .getByRole('option', { name: label === 'All' ? 'All Formats' : label, exact: true })
          .click();
      } else {
        const formatGroup = page.getByRole('group', { name: 'Bottle Format filter' });
        await formatGroup.getByRole('button', { name: label }).click();
      }
    };

    await selectFormat('Decant');
    await expect(wall.locator('[data-shelf-entry]')).toHaveCount(1);
    await expect(wall.locator('[data-artifact-kind="decant"]')).toHaveCount(1);

    await selectFormat('Sample');
    await expect(wall.locator('[data-shelf-entry]')).toHaveCount(1);
    await expect(wall.locator('[data-artifact-kind="sample"]')).toHaveCount(1);

    await selectFormat('Full Bottle');
    await expect(wall.locator('[data-shelf-entry]')).toHaveCount(4);

    await selectFormat('All');
    await expect(wall.locator('[data-shelf-entry]')).toHaveCount(6);

    // Deterministic Owned Breakdown checks for @mikoscent
    const breakdownSection = page.locator('section[aria-label="Owned Shelf breakdown"]');
    await expect(breakdownSection).toBeVisible();
    await expect(breakdownSection).toContainText('6 Owned Fragrances');
    const formatCard = breakdownSection.locator('[data-breakdown-card="formats"]');
    await expect(formatCard).toContainText('Full Bottle');
    await expect(formatCard).toContainText('4 (67%)');
    await expect(formatCard).toContainText('Decant');
    await expect(formatCard).toContainText('1 (17%)');
    await expect(formatCard).toContainText('Sample');
    const houseCard = breakdownSection.locator('[data-breakdown-card="houses"]');
    await expect(houseCard).toContainText('6 Houses');
    await expect(houseCard).toContainText('Chanel');
    await expect(houseCard).toContainText('Creed');
    await expect(houseCard).toContainText('Wren Atelier');
    const accordCard = breakdownSection.locator('[data-breakdown-card="accords"]');
    await expect(accordCard).toContainText('Smoky');
    const wearCard = breakdownSection.locator('[data-breakdown-card="wear-contexts"]');
    await expect(wearCard).toContainText('Commute / Heat');
    await expect(wearCard).toContainText('All 5 tropical contexts covered');

    // Status tabs: Wishlist (2), Tried (2), back to Owned (6)
    await page.getByRole('tab', { name: /Wishlist/i }).click();
    await expect(page.locator('[data-shelf-mode="wall"] [data-shelf-entry]')).toHaveCount(2);
    await page.getByRole('tab', { name: /Tried/i }).click();
    await expect(page.locator('[data-shelf-mode="wall"] [data-shelf-entry]')).toHaveCount(2);
    await page.getByRole('tab', { name: /Owned/i }).click();

    // Switch to Tray mode
    const modeSwitch = page.getByRole('group', { name: 'Shelf layout' });
    await modeSwitch.getByRole('button', { name: 'Tray' }).click();
    const tray = page.locator('[data-shelf-mode="tray"]');
    await expect(tray).toBeVisible();
    await expect(tray.locator('.sculpted-tray-dish')).toBeVisible();
    await expect(tray.locator('.tray-curve-svg')).toBeVisible();
    await expect(tray.locator('[data-archive-entry]')).toHaveCount(10);
    await expect(tray.locator('.tray-balance-bar')).toBeVisible();

    // Switch to Spotlight mode
    await modeSwitch.getByRole('button', { name: 'Spotlight' }).click();
    const spotlight = page.locator('[data-shelf-mode="spotlight"]');
    await expect(spotlight).toBeVisible();
    await expect(spotlight.locator('.c-floating-plinth')).toBeVisible();
    await expect(spotlight.locator('[data-rail-entry]')).toHaveCount(6);
    await expect(spotlight.locator('.c-rail-num').first()).toHaveText('01.');
    await expect(spotlight.getByRole('link', { name: 'Full Detail →' })).toBeVisible();

    // F17: Spotlight public catalog description renders in regular UI sans (no italic blockquote)
    await expect(spotlight.locator('blockquote')).toHaveCount(0);
    const descStyle = await spotlight
      .locator('.c-catalog-desc')
      .evaluate((el) => window.getComputedStyle(el).fontStyle);
    expect(descStyle).toBe('normal');

    // Step rail forward to Armaf CDNIM and verify paired dupe jump strip
    await spotlight.getByRole('button', { name: 'Next fragrance on Shelf' }).click();
    await expect(spotlight.locator('.c-title')).toHaveText('Club de Nuit Intense Man');
    await expect(spotlight.locator('.paired-strip')).toBeVisible();
    await expect(spotlight.locator('.paired-strip')).toContainText('Creed Aventus');

    // Share action triggers Base UI Toast confirming /@mikoscent
    await page.getByRole('button', { name: 'Share' }).click();
    await expect(page.locator('.shelf-toast-root')).toContainText('Copied @mikoscent');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('never leaks any seeded privateNote in DOM, HTML, or RSC payloads across public routes', async ({
    page,
    request,
  }) => {
    expect(ALL_SEEDED_PRIVATE_NOTES.length).toBeGreaterThanOrEqual(30);

    const routesToAudit = [
      '/@mikoscent',
      '/@mikoscent?mode=spotlight',
      '/@mikoscent?tab=Wishlist&mode=spotlight',
      '/@mikoscent?tab=Tried&mode=spotlight',
      '/@jelo.fragcom?mode=spotlight',
      '/@claire.sniffs?mode=tray',
    ];

    for (const route of routesToAudit) {
      const apiRes = await request.get(route);
      expect(apiRes.status(), `HTTP status for ${route}`).toBe(200);
      const rawHtml = await apiRes.text();
      for (const note of ALL_SEEDED_PRIVATE_NOTES) {
        expect(rawHtml, `privateNote leaked in raw HTML on ${route}`).not.toContain(note);
      }

      await page.goto(route, { waitUntil: 'load' });
      const domText = await page.locator('body').innerText();
      const fullContent = await page.content();
      for (const note of ALL_SEEDED_PRIVATE_NOTES) {
        expect(domText, `privateNote leaked in DOM text on ${route}`).not.toContain(note);
        expect(fullContent, `privateNote leaked in RSC/content on ${route}`).not.toContain(note);
      }
    }
  });

  test('returns 404 for unknown Collector handle', async ({ page, request }) => {
    const res = await request.get('/@definitely-not-a-collector');
    expect(res.status()).toBe(404);

    const navRes = await page.goto('/@definitely-not-a-collector', { waitUntil: 'load' });
    expect(navRes?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'Entry not found' })).toBeVisible();
  });
});
