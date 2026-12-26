import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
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

function parsePngDimensions(buf: Buffer): { width: number; height: number } {
  expect(buf.length).toBeGreaterThanOrEqual(24);
  expect(buf.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
  expect(buf.subarray(12, 16).toString('ascii')).toBe('IHDR');
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

const ALL_SEEDED_PRIVATE_NOTES = loadSeededPrivateNotes();

test.describe('Shelf Open Graph share card (/@[handle]/opengraph-image)', () => {
  test('emits complete OG/Twitter metadata and serves 1200x630 PNGs with zero private-note leaks', async ({
    page,
    request,
  }) => {
    expect(ALL_SEEDED_PRIVATE_NOTES.length).toBeGreaterThanOrEqual(30);
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

    const handles = ['mikoscent', 'jelo.fragcom', 'claire.sniffs'] as const;

    for (const handle of handles) {
      const pageRes = await page.goto(`/@${handle}`, { waitUntil: 'load' });
      expect(pageRes?.status(), `HTTP status for /@${handle}`).toBe(200);

      const ogTitle = await page.locator('meta[property="og:title"]').getAttribute('content');
      const ogDescription = await page
        .locator('meta[property="og:description"]')
        .getAttribute('content');
      const ogType = await page.locator('meta[property="og:type"]').getAttribute('content');
      const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content');
      const ogImageWidth = await page
        .locator('meta[property="og:image:width"]')
        .getAttribute('content');
      const ogImageHeight = await page
        .locator('meta[property="og:image:height"]')
        .getAttribute('content');
      const twitterCard = await page.locator('meta[name="twitter:card"]').getAttribute('content');
      const twitterImage = await page
        .locator('meta[name="twitter:image"]')
        .getAttribute('content');

      expect(ogTitle, `og:title for @${handle}`).toContain(`@${handle}`);
      expect(ogDescription && ogDescription.trim().length, `og:description for @${handle}`).toBeGreaterThan(20);
      expect(ogType, `og:type for @${handle}`).toBe('profile');
      expect(ogImage, `og:image for @${handle}`).toBeTruthy();
      expect(ogImage!.endsWith(`/@${handle}/opengraph-image`)).toBe(true);
      expect(ogImageWidth, `og:image:width for @${handle}`).toBe('1200');
      expect(ogImageHeight, `og:image:height for @${handle}`).toBe('630');
      expect(twitterCard, `twitter:card for @${handle}`).toBe('summary_large_image');
      expect(twitterImage, `twitter:image for @${handle}`).toBe(ogImage);

      const metaCombined = [ogTitle ?? '', ogDescription ?? '', ogImage ?? ''].join('\n');
      for (const note of ALL_SEEDED_PRIVATE_NOTES) {
        expect(metaCombined, `privateNote leaked in metadata for @${handle}`).not.toContain(note);
      }
      for (const banned of BANNED_ECOMMERCE_TERMS) {
        expect(metaCombined, `ecommerce term leaked in metadata for @${handle}`).not.toContain(banned);
      }

      // Fetch the exact rewritten /@[handle]/opengraph-image URL advertised in meta tags.
      const ogRes = await request.get(ogImage!);
      expect(ogRes.status(), `OG image HTTP status for @${handle}`).toBe(200);
      expect(ogRes.headers()['content-type'] ?? '').toContain('image/png');

      const body = await ogRes.body();
      expect(body.length, `PNG byte size for @${handle}`).toBeGreaterThan(15_000);
      expect(parsePngDimensions(body), `PNG dimensions for @${handle}`).toEqual({
        width: 1200,
        height: 630,
      });

      const bodyUtf8 = body.toString('utf8');
      const bodyLatin1 = body.toString('latin1');
      for (const note of ALL_SEEDED_PRIVATE_NOTES) {
        expect(bodyUtf8, `privateNote leaked in PNG utf8 for @${handle}`).not.toContain(note);
        expect(bodyLatin1, `privateNote leaked in PNG latin1 for @${handle}`).not.toContain(note);
      }

      const artifactPath = path.join(ARTIFACTS_DIR, `og-${handle}-1200x630.png`);
      fs.writeFileSync(artifactPath, body);

      // Verify the underlying /collectors/[handle]/opengraph-image route directly too.
      const directRes = await request.get(`/collectors/${handle}/opengraph-image`);
      expect(directRes.status(), `Direct route HTTP status for @${handle}`).toBe(200);
      expect(directRes.headers()['content-type'] ?? '').toContain('image/png');
      const directBody = await directRes.body();
      expect(parsePngDimensions(directBody)).toEqual({ width: 1200, height: 630 });
    }
  });

  test('returns HTTP 404 cleanly for unknown or invalid handles without emitting og:image tags', async ({
    page,
    request,
  }) => {
    for (const missingPath of [
      '/@definitely-not-a-collector/opengraph-image',
      '/collectors/definitely-not-a-collector/opengraph-image',
      '/@bad!handle/opengraph-image',
    ]) {
      const res = await request.get(missingPath);
      expect(res.status(), `HTTP status for ${missingPath}`).toBe(404);
    }

    const navRes = await page.goto('/@definitely-not-a-collector', { waitUntil: 'load' });
    expect(navRes?.status()).toBe(404);
    await expect(page.locator('meta[property="og:image"]')).toHaveCount(0);
    await expect(page.locator('meta[name="twitter:image"]')).toHaveCount(0);
  });
});
