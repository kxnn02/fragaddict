import { expect, test } from '@playwright/test';

test.describe('Typography, Peso Glyph (₱), Contrast & Keyboard Accessibility (#49)', () => {
  test('activates Skip to main content on first Tab press and moves focus to #app-main (F12)', async ({
    page,
  }) => {
    const res = await page.goto('/', { waitUntil: 'load' });
    expect(res?.status()).toBe(200);

    await page.keyboard.press('Tab');

    const skipLink = page.locator('a.skip-link');
    await expect(skipLink).toBeFocused();
    await expect(skipLink).toHaveText('Skip to main content');
    await expect(skipLink).toBeVisible();

    const box = await skipLink.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeGreaterThanOrEqual(0);

    await page.keyboard.press('Enter');
    await expect(page.locator('#app-main')).toBeFocused();
  });

  test('loads U+20B1 Peso Sans/Serif font fallback and enforces 11px functional card label floor (F3, F19)', async ({
    page,
  }) => {
    const res = await page.goto('/', { waitUntil: 'load' });
    expect(res?.status()).toBe(200);

    const typographyAudit = await page.evaluate(async () => {
      await document.fonts.ready;
      const pesoFaces = Array.from(document.fonts)
        .filter((f) => f.family.replace(/['"]/g, '') === 'Peso Sans' || f.family.replace(/['"]/g, '') === 'Peso Serif')
        .map((f) => ({
          family: f.family.replace(/['"]/g, ''),
          unicodeRange: f.unicodeRange.toUpperCase(),
          status: f.status,
        }));

      const uiEl = document.querySelector('.frag-meta-bottom') ?? document.body;
      const titleEl = document.querySelector('.frag-name') ?? document.querySelector('h1');
      const typoHouse = document.querySelector('.typo-house');
      const originTag = document.querySelector('.origin-tag');

      return {
        pesoFaces,
        uiFontFamily: window.getComputedStyle(uiEl).fontFamily,
        titleFontFamily: titleEl ? window.getComputedStyle(titleEl).fontFamily : '',
        typoHousePx: typoHouse ? Number.parseFloat(window.getComputedStyle(typoHouse).fontSize) : null,
        originTagPx: originTag ? Number.parseFloat(window.getComputedStyle(originTag).fontSize) : null,
      };
    });

    const hasPesoSans = typographyAudit.pesoFaces.some(
      (f) => f.family === 'Peso Sans' && f.unicodeRange.includes('U+20B1'),
    );
    const hasPesoSerif = typographyAudit.pesoFaces.some(
      (f) => f.family === 'Peso Serif' && f.unicodeRange.includes('U+20B1'),
    );
    expect(hasPesoSans).toBe(true);
    expect(hasPesoSerif).toBe(true);
    expect(typographyAudit.uiFontFamily).toContain('Peso Sans');
    expect(typographyAudit.titleFontFamily).toContain('Peso Serif');
    expect(typographyAudit.typoHousePx).not.toBeNull();
    expect(typographyAudit.typoHousePx!).toBeGreaterThanOrEqual(11);
    expect(typographyAudit.originTagPx).not.toBeNull();
    expect(typographyAudit.originTagPx!).toBeGreaterThanOrEqual(11);
  });

  test('supports ArrowLeft/ArrowRight navigation in Shelf Spotlight while ignoring inputs and textareas (F12)', async ({
    page,
  }) => {
    const res = await page.goto('/@mikoscent?mode=spotlight', { waitUntil: 'load' });
    expect(res?.status()).toBe(200);

    const spotlight = page.locator('[data-shelf-mode="spotlight"]');
    await expect(spotlight).toBeVisible();

    const titleLocator = spotlight.locator('.c-title');
    const firstTitle = (await titleLocator.innerText()).trim();
    expect(firstTitle.length).toBeGreaterThan(0);

    await page.keyboard.press('ArrowRight');
    await expect(titleLocator).not.toHaveText(firstTitle);
    const secondTitle = (await titleLocator.innerText()).trim();

    await page.keyboard.press('ArrowLeft');
    await expect(titleLocator).toHaveText(firstTitle);

    // Ensure ArrowRight / ArrowLeft inside an <input> or <textarea> does not hijack Spotlight navigation
    await page.evaluate(() => {
      const input = document.createElement('input');
      input.id = 'e2e-spotlight-guard-input';
      input.type = 'text';
      input.value = 'test';
      document.body.appendChild(input);

      const textarea = document.createElement('textarea');
      textarea.id = 'e2e-spotlight-guard-textarea';
      textarea.value = 'test';
      document.body.appendChild(textarea);
    });

    await page.locator('#e2e-spotlight-guard-input').focus();
    await page.keyboard.press('ArrowRight');
    await expect(titleLocator).toHaveText(firstTitle);

    await page.locator('#e2e-spotlight-guard-textarea').focus();
    await page.keyboard.press('ArrowRight');
    await expect(titleLocator).toHaveText(firstTitle);

    // Ensure ArrowRight inside a tablist (e.g., Owned/Wishlist/Tried tabs) does not hijack Spotlight navigation
    await page.getByRole('tab', { name: /Owned/i }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(titleLocator).toHaveText(firstTitle);

    // Clean up and verify ArrowRight works again once focus leaves the input
    await page.evaluate(() => {
      document.getElementById('e2e-spotlight-guard-input')?.remove();
      document.getElementById('e2e-spotlight-guard-textarea')?.remove();
      (document.activeElement as HTMLElement | null)?.blur?.();
    });

    await page.keyboard.press('ArrowRight');
    await expect(titleLocator).toHaveText(secondTitle);
  });

  test('enforces WCAG AA placeholder contrast on Copilot textarea (F20)', async ({ page }) => {
    const res = await page.goto('/copilot', { waitUntil: 'load' });
    expect(res?.status()).toBe(200);

    const textarea = page.locator('#copilot-prompt-input');
    await expect(textarea).toBeVisible();

    const placeholderStyle = await textarea.evaluate((el) => {
      const style = window.getComputedStyle(el, '::placeholder');
      return {
        color: style.color,
        opacity: Number.parseFloat(style.opacity),
      };
    });

    // --ink-3 (#6c6962) on --bg (#f7f6f3) = 5.05:1 (>= 4.8:1 WCAG AA)
    expect(placeholderStyle.color).toBe('rgb(108, 105, 98)');
    expect(placeholderStyle.opacity).toBe(1);
  });

  test('enforces Fragrance Detail scale caption size, empty telemetry measure, and text-wrap polish (F22, F23)', async ({
    page,
  }) => {
    const res = await page.goto('/fragrances/wren-atelier-smoky-gourmand', { waitUntil: 'load' });
    expect(res?.status()).toBe(200);

    const detailAudit = await page.evaluate(() => {
      const perfScale = document.querySelector('.perf-box-scale');
      const emptyTelemetry = document.querySelector('.empty-telemetry');
      const sniffItem = document.querySelector('.sniff-list li');
      return {
        perfScalePx: perfScale ? Number.parseFloat(window.getComputedStyle(perfScale).fontSize) : null,
        emptyTelemetryMaxWidth: emptyTelemetry
          ? window.getComputedStyle(emptyTelemetry).maxWidth
          : null,
        sniffTextWrap: sniffItem ? window.getComputedStyle(sniffItem).textWrap : null,
      };
    });

    expect(detailAudit.perfScalePx).not.toBeNull();
    expect(detailAudit.perfScalePx!).toBeGreaterThanOrEqual(12);
    expect(detailAudit.emptyTelemetryMaxWidth).not.toBeNull();
    expect(detailAudit.emptyTelemetryMaxWidth).not.toBe('none');
    expect(detailAudit.sniffTextWrap).not.toBeNull();
    expect(detailAudit.sniffTextWrap).toBe('pretty');

    const recsRes = await page.goto('/recs', { waitUntil: 'load' });
    expect(recsRes?.status()).toBe(200);
    const recWrap = await page.evaluate(() => {
      const prompt = document.querySelector('.rec-card-prompt');
      return prompt ? window.getComputedStyle(prompt).textWrap : null;
    });
    expect(recWrap).not.toBeNull();
    expect(recWrap).toBe('balance');
  });
});
