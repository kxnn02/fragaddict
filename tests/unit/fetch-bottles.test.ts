import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { unzipSync } from 'fflate';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { parseBottleManifest } from '@/domain/bottle-manifest';
import type { HouseOriginTier } from '@/domain/catalog';
import {
  bundleNeedsCutoutZip,
  createEmptyFetchState,
  FetchStateSchema,
  findAuthorizedStockistCandidate,
  findOfficialStorefrontCandidate,
  findOpenBeautyFactsCandidate,
  findPressKitFile,
  findWikimediaCommonsCandidate,
  hasOpenBeautyFactsBrandMatch,
  HostRateLimiter,
  HOUSE_OFFICIAL_STOREFRONTS,
  inferStorefrontPlatformFromUrl,
  isAllowedDownloadImageUrl,
  isAllowedOfficialStorefrontUrl,
  isAllowedWikimediaLicense,
  isBlockedHost,
  isPrivateOrLoopbackHost,
  isValidManualBottleUrl,
  loadFetchState,
  normalizeProductUrlKey,
  parseFetchBottlesArgs,
  politeFetch,
  prepareOpaqueImageOutput,
  runFetchBottlesCli,
  saveFetchState,
  selectTargetFragrances,
  stripConcentrationSuffix,
  toOpenBeautyFactsFullResUrl,
  triageBottleImageBuffer,
  type CatalogSeedFragrance,
  type CatalogSeedHouse,
  type FetchState,
  type StorefrontCache,
} from '../../scripts/catalog/fetch-bottles';

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function makeFragrance(
  overrides: Partial<CatalogSeedFragrance> & { slug: string; originTier: HouseOriginTier },
): CatalogSeedFragrance {
  return {
    houseSlug: 'test-house',
    name: overrides.slug,
    concentration: 'EDP',
    imageMode: 'typographic-fallback',
    sources: [],
    needsSpotCheck: false,
    ...overrides,
  };
}

async function createSyntheticNativeAlphaPng(width = 400, height = 600): Promise<Buffer> {
  // Transparent 400x600 canvas with a centered 200x400 opaque bottle silhouette (~33% opaque).
  const channels = 4;
  const raw = Buffer.alloc(width * height * channels, 0);
  const xStart = Math.floor(width * 0.25);
  const xEnd = Math.floor(width * 0.75);
  const yStart = Math.floor(height * 0.16);
  const yEnd = Math.floor(height * 0.84);

  for (let y = yStart; y < yEnd; y += 1) {
    for (let x = xStart; x < xEnd; x += 1) {
      const idx = (y * width + x) * channels;
      raw[idx] = 180;
      raw[idx + 1] = 140;
      raw[idx + 2] = 90;
      raw[idx + 3] = 255;
    }
  }

  return sharp(raw, { raw: { width, height, channels } }).png().toBuffer();
}

async function createSyntheticOpaquePngWithAlphaChannel(
  width = 400,
  height = 600,
): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 245, g: 245, b: 242, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

async function createSyntheticOpaqueJpeg(width = 400, height = 600): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 245, g: 245, b: 242 },
    },
  })
    .jpeg({ quality: 85 })
    .toBuffer();
}

describe('host allowlist and blocklist guardrails', () => {
  it('blocks competitor encyclopedias and third-party reseller domains', () => {
    const blockedUrls = [
      'https://www.fragrantica.com/perfume/Creed/Aventus-9828.html',
      'https://fragrantica.com/images/perfume.jpg',
      'https://www.parfumo.com/Perfumes/Lattafa/Khamrah',
      'https://parfumo.com/media/bottle.png',
      'https://dubaifragranceshop.ph/products/lattafa-khamrah',
      'https://www.dubaifragranceshop.ph/cdn/shop/files/bottle.jpg',
      'https://perfumevaultmnl.com/products/parfums-astraux-yosi-break',
      'https://www.sephora.ph/products/versace-dylan-blue',
      'https://www.scento.com/perfume-database',
    ];

    for (const url of blockedUrls) {
      expect(isBlockedHost(url), `Expected ${url} to be blocked`).toBe(true);
      expect(isAllowedOfficialStorefrontUrl(url), `Expected ${url} not to be allowlisted`).toBe(
        false,
      );
      expect(
        isAllowedDownloadImageUrl(url, 'official-storefront'),
        `Expected ${url} image download to be rejected`,
      ).toBe(false);
    }
  });

  it('allows official PH, Middle Eastern, and Global brand storefronts', () => {
    const allowedUrls = [
      'https://www.symmetrylabparfums.com/products/ecstatic-rouge-extrait-de-parfum',
      'https://scenttherapyperfumes.com/products/woody-sage',
      'https://fatherandson.ph/products/debonair',
      'https://tadhana.ph/products/sample',
      'https://www.simoyngharaya.com/products/ulan-eau-de-parfum',
      'https://www.abondance.ph/products/creme-de-coco',
      'https://wrenatelier.com.ph/product/smoky-gourmand',
      'https://lattafa.com/products/khamrah',
      'https://armaf.com/products/club-de-nuit-intense-man',
      'https://afnan.com/products/supremacy-not-only-intense',
      'https://frenchavenue.com/products/liquid-brun',
      'https://creedboutique.com/products/aventus',
      'https://parfums-de-marly.com/products/althair',
      'https://soldejaneiro.com/products/cheirosa-62',
      'https://artofscent.com/products/creed-aventus-100ml',
      'https://rustans.com/products/creed-aventus',
    ];

    for (const url of allowedUrls) {
      expect(isBlockedHost(url), `Expected ${url} not to be blocked`).toBe(false);
      expect(isAllowedOfficialStorefrontUrl(url), `Expected ${url} to be allowlisted`).toBe(true);
    }
  });

  it('rejects unlisted third-party domains and non-http protocols', () => {
    expect(isAllowedOfficialStorefrontUrl('https://random-perfume-blog.example/bottle.png')).toBe(
      false,
    );
    expect(isAllowedOfficialStorefrontUrl('file:///etc/passwd')).toBe(false);
    expect(isAllowedOfficialStorefrontUrl('not-a-url')).toBe(false);
  });

  it('validates download image URLs per adapter license', () => {
    expect(
      isAllowedDownloadImageUrl(
        'https://cdn.shopify.com/s/files/1/0123/products/bottle.png',
        'official-storefront',
      ),
    ).toBe(true);
    expect(
      isAllowedDownloadImageUrl(
        'https://images.openbeautyfacts.org/images/products/123/front.jpg',
        'open-beauty-facts',
      ),
    ).toBe(true);
    expect(
      isAllowedDownloadImageUrl(
        'https://upload.wikimedia.org/wikipedia/commons/a/ab/Chanel_No5.jpg',
        'wikimedia-cc',
      ),
    ).toBe(true);
    expect(
      isAllowedDownloadImageUrl(
        'https://www.fragrantica.com/mdimg/perfume/375x500.jpg',
        'wikimedia-cc',
      ),
    ).toBe(false);
  });

  it('filters Wikimedia Commons licenses strictly to CC0 / CC-BY / CC-BY-SA / Public Domain', () => {
    expect(isAllowedWikimediaLicense('CC0')).toBe(true);
    expect(isAllowedWikimediaLicense('CC BY 4.0')).toBe(true);
    expect(isAllowedWikimediaLicense('CC BY-SA 3.0')).toBe(true);
    expect(isAllowedWikimediaLicense('Public domain')).toBe(true);
    expect(isAllowedWikimediaLicense('PD-self')).toBe(true);

    expect(isAllowedWikimediaLicense('CC BY-NC 4.0')).toBe(false);
    expect(isAllowedWikimediaLicense('CC BY-ND 4.0')).toBe(false);
    expect(isAllowedWikimediaLicense('CC BY-NC-SA 4.0')).toBe(false);
    expect(isAllowedWikimediaLicense('Fair use')).toBe(false);
    expect(isAllowedWikimediaLicense('Copyrighted')).toBe(false);
    expect(isAllowedWikimediaLicense('')).toBe(false);
    expect(isAllowedWikimediaLicense(null)).toBe(false);
  });
});

describe('CLI argument parsing', () => {
  it('parses defaults and supported flags cleanly', () => {
    expect(parseFetchBottlesArgs([])).toEqual({
      ok: true,
      wave: undefined,
      tier: undefined,
      top: undefined,
      slugs: [],
      dropinDir: 'data/raw-bottles/press-kits',
      concurrency: 4,
      force: false,
      fromQa: undefined,
      retryRejected: false,
    });

    expect(
      parseFetchBottlesArgs([
        '--wave',
        '1',
        '--tier',
        'Filipino Artisan',
        '--top',
        '25',
        '--slug',
        'lattafa-khamrah',
        '--slug',
        'creed-aventus,armaf-club-de-nuit-intense-man-edt',
        '--dropin',
        'custom/press-kits',
        '--concurrency',
        '6',
        '--force',
      ]),
    ).toEqual({
      ok: true,
      wave: 1,
      tier: 'Filipino Artisan',
      top: 25,
      slugs: [
        'lattafa-khamrah',
        'creed-aventus',
        'armaf-club-de-nuit-intense-man-edt',
      ],
      dropinDir: 'custom/press-kits',
      concurrency: 6,
      force: true,
      fromQa: undefined,
      retryRejected: false,
    });

    expect(parseFetchBottlesArgs(['--from-qa'])).toMatchObject({
      ok: true,
      fromQa: 'data/raw-bottles/qa-decisions.json',
      retryRejected: false,
    });

    expect(
      parseFetchBottlesArgs(['--from-qa', 'custom/qa.json', '--retry-rejected']),
    ).toMatchObject({
      ok: true,
      fromQa: 'custom/qa.json',
      retryRejected: true,
    });
  });

  it('rejects unknown or invalid flag values', () => {
    expect(parseFetchBottlesArgs(['--unknown']).ok).toBe(false);
    expect(parseFetchBottlesArgs(['--wave', '2']).ok).toBe(false);
    expect(parseFetchBottlesArgs(['--tier', 'NonExistentTier']).ok).toBe(false);
    expect(parseFetchBottlesArgs(['--top', '0']).ok).toBe(false);
    expect(parseFetchBottlesArgs(['--concurrency', '-1']).ok).toBe(false);
  });
});

describe('Wave 1 prioritization and resumable slicing', () => {
  const emptyManifest = parseBottleManifest({
    version: 1,
    excludedSlugs: ['rasasi-hawas-for-him'],
    bottles: {},
  });

  it('selects all Filipino fragrances plus top 250 ranked non-Filipino fragrances for --wave 1', () => {
    const syntheticCatalog: CatalogSeedFragrance[] = [];

    for (let i = 0; i < 10; i += 1) {
      syntheticCatalog.push(
        makeFragrance({ slug: `ph-artisan-${i}`, originTier: 'Filipino Artisan' }),
      );
    }
    for (let i = 0; i < 15; i += 1) {
      syntheticCatalog.push(
        makeFragrance({ slug: `ph-inspired-${i}`, originTier: 'Filipino Inspired-By' }),
      );
    }
    // Add a featured global slug late in the catalog to verify priority promotion
    for (let i = 0; i < 300; i += 1) {
      syntheticCatalog.push(
        makeFragrance({
          slug: `global-fragrance-${i}`,
          originTier: i % 2 === 0 ? 'Middle Eastern' : 'Global Designer',
        }),
      );
    }
    syntheticCatalog.push(
      makeFragrance({
        slug: 'lattafa-khamrah',
        originTier: 'Middle Eastern',
        imageMode: 'verified-reference',
        sources: ['https://lattafa.com/products/khamrah'],
      }),
    );

    const selected = selectTargetFragrances(
      syntheticCatalog,
      emptyManifest,
      createEmptyFetchState(),
      { wave: 1 },
    );

    // 25 Filipino + 250 non-Filipino = 275 total
    expect(selected.length).toBe(275);
    const selectedSlugs = new Set(selected.map((f) => f.slug));
    for (let i = 0; i < 10; i += 1) {
      expect(selectedSlugs.has(`ph-artisan-${i}`)).toBe(true);
    }
    for (let i = 0; i < 15; i += 1) {
      expect(selectedSlugs.has(`ph-inspired-${i}`)).toBe(true);
    }
    // Featured/starter fragrance promoted into top 250 even though appended at end
    expect(selectedSlugs.has('lattafa-khamrah')).toBe(true);
  });

  it('skips excludedSlugs, manifest bottles, and already-fetched slugs unless --force is set', () => {
    const catalog: CatalogSeedFragrance[] = [
      makeFragrance({ slug: 'rasasi-hawas-for-him', originTier: 'Middle Eastern' }),
      makeFragrance({ slug: 'already-in-manifest', originTier: 'Filipino Artisan' }),
      makeFragrance({ slug: 'already-fetched', originTier: 'Filipino Artisan' }),
      makeFragrance({ slug: 'previously-not-found', originTier: 'Filipino Artisan' }),
      makeFragrance({ slug: 'fresh-candidate', originTier: 'Filipino Artisan' }),
    ];

    const manifest = parseBottleManifest({
      version: 1,
      excludedSlugs: ['rasasi-hawas-for-him'],
      bottles: {
        'already-in-manifest': {
          objectKey: 'catalog/bottles/already-in-manifest.webp',
          imageFraming: 'png',
          sourceUrl: null,
          license: 'brand-press-kit',
          verifiedAt: '2027-01-02T00:00:00.000Z',
        },
      },
    });

    const state: FetchState = {
      version: 1,
      updatedAt: '2027-01-02T00:00:00.000Z',
      entries: {
        'already-fetched': {
          slug: 'already-fetched',
          status: 'fetched',
          sourceUrl: 'https://wrenatelier.com.ph/img.png',
          license: 'official-storefront',
          triageBucket: 'native-alpha',
          fetchedAt: '2027-01-02T00:00:00.000Z',
        },
        'previously-not-found': {
          slug: 'previously-not-found',
          status: 'not-found',
          sourceUrl: null,
          license: null,
          triageBucket: null,
          fetchedAt: '2027-01-02T00:00:00.000Z',
        },
      },
    };

    const resumed = selectTargetFragrances(catalog, manifest, state, {});
    expect(resumed.map((f) => f.slug)).toEqual(['previously-not-found', 'fresh-candidate']);

    const forced = selectTargetFragrances(catalog, manifest, state, { force: true });
    // excludedSlugs are always skipped even under --force
    expect(forced.map((f) => f.slug)).toEqual([
      'already-in-manifest',
      'already-fetched',
      'previously-not-found',
      'fresh-candidate',
    ]);
  });

  it('supports --tier, --top, and --slug filters cleanly', () => {
    const catalog: CatalogSeedFragrance[] = [
      makeFragrance({ slug: 'a-ph', originTier: 'Filipino Artisan' }),
      makeFragrance({ slug: 'b-ph', originTier: 'Filipino Artisan' }),
      makeFragrance({ slug: 'c-me', originTier: 'Middle Eastern' }),
    ];

    expect(
      selectTargetFragrances(catalog, emptyManifest, createEmptyFetchState(), {
        tier: 'Filipino Artisan',
        top: 1,
      }).map((f) => f.slug),
    ).toEqual(['a-ph']);

    expect(
      selectTargetFragrances(catalog, emptyManifest, createEmptyFetchState(), {
        slugs: ['c-me', 'a-ph'],
      }).map((f) => f.slug),
    ).toEqual(['c-me', 'a-ph']);
  });

  it('matches Wave 1 size against the real committed data/catalog-seed.json', () => {
    const seedPath = path.join(REPO_ROOT, 'data', 'catalog-seed.json');
    const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8')) as {
      fragrances: CatalogSeedFragrance[];
    };

    const wave1 = selectTargetFragrances(
      seed.fragrances,
      emptyManifest,
      createEmptyFetchState(),
      { wave: 1 },
    );

    const phCount = wave1.filter(
      (f) => f.originTier === 'Filipino Artisan' || f.originTier === 'Filipino Inspired-By',
    ).length;
    // All 202 PH fragrances + up to 250 non-PH (minus excluded rasasi-hawas-for-him if in top 250)
    expect(phCount).toBe(202);
    expect(wave1.length).toBeGreaterThanOrEqual(451);
    expect(wave1.length).toBeLessThanOrEqual(452);
    expect(wave1.some((f) => f.slug === 'rasasi-hawas-for-him')).toBe(false);
  });
});

describe('sharp native-alpha vs opaque triage', () => {
  it('routes a valid native-transparent PNG straight to native-alpha', async () => {
    const pngBuffer = await createSyntheticNativeAlphaPng(400, 600);
    const result = await triageBottleImageBuffer(pngBuffer);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.triageBucket).toBe('native-alpha');
      expect(result.width).toBe(400);
      expect(result.height).toBe(600);
      expect(result.hasAlpha).toBe(true);
      expect(result.transparentBorderRatio).toBeGreaterThanOrEqual(0.6);
      expect(result.opaqueRatio).toBeGreaterThanOrEqual(0.05);
      expect(result.opaqueRatio).toBeLessThanOrEqual(0.92);
    }
  });

  it('routes an opaque JPEG to needs-cutout', async () => {
    const jpegBuffer = await createSyntheticOpaqueJpeg(400, 600);
    const result = await triageBottleImageBuffer(jpegBuffer);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.triageBucket).toBe('needs-cutout');
      expect(result.hasAlpha).toBe(false);
      expect(result.transparentBorderRatio).toBe(0);
    }
  });

  it('routes a PNG with an opaque alpha channel (no transparent border) to needs-cutout', async () => {
    const opaquePng = await createSyntheticOpaquePngWithAlphaChannel(400, 600);
    const result = await triageBottleImageBuffer(opaquePng);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.triageBucket).toBe('needs-cutout');
      expect(result.hasAlpha).toBe(true);
      expect(result.transparentBorderRatio).toBeLessThan(0.6);
    }
  });

  it('rejects low-resolution images (< 350px shortest side)', async () => {
    const tinyPng = await createSyntheticNativeAlphaPng(300, 450);
    const result = await triageBottleImageBuffer(tinyPng);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('too-small');
    }
  });

  it('rejects wide banners and extreme aspect ratios outside 0.3..1.6', async () => {
    const wideBanner = await createSyntheticOpaqueJpeg(1000, 400);
    const wideResult = await triageBottleImageBuffer(wideBanner);
    expect(wideResult.ok).toBe(false);
    if (!wideResult.ok) {
      expect(wideResult.reason).toBe('invalid-aspect-ratio');
    }

    const narrowStrip = await createSyntheticOpaqueJpeg(360, 1400);
    const narrowResult = await triageBottleImageBuffer(narrowStrip);
    expect(narrowResult.ok).toBe(false);
    if (!narrowResult.ok) {
      expect(narrowResult.reason).toBe('invalid-aspect-ratio');
    }
  });

  it('rejects undecodable non-image buffers cleanly', async () => {
    const result = await triageBottleImageBuffer(Buffer.from('<html>Not an image</html>'));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('invalid-image');
    }
  });
});

describe('fetch-state.json persistence, press-kit lookup, and needs-cutout.zip bundling', () => {
  it('validates and persists fetch-state.json round-trip', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fragaddict-fetch-state-'));
    try {
      const statePath = path.join(tmpDir, 'fetch-state.json');
      const state: FetchState = {
        version: 1,
        updatedAt: '2027-01-02T12:00:00.000Z',
        entries: {
          'lattafa-khamrah': {
            slug: 'lattafa-khamrah',
            status: 'fetched',
            sourceUrl: 'https://lattafa.com/products/khamrah',
            license: 'official-storefront',
            triageBucket: 'needs-cutout',
            attribution: null,
            error: null,
            fetchedAt: '2027-01-02T12:00:00.000Z',
          },
        },
      };

      expect(FetchStateSchema.safeParse(state).success).toBe(true);
      saveFetchState(statePath, state);
      const reloaded = loadFetchState(statePath);
      expect(reloaded).toEqual(state);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('discovers local press-kit files by slug priority (.png -> .webp -> .jpg)', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fragaddict-presskit-'));
    try {
      fs.writeFileSync(path.join(tmpDir, 'wren-atelier-smoky-gourmand.jpg'), Buffer.from('jpg'));
      fs.writeFileSync(path.join(tmpDir, 'wren-atelier-smoky-gourmand.png'), Buffer.from('png'));
      fs.writeFileSync(path.join(tmpDir, 'simoy-ng-haraya-ulan.webp'), Buffer.from('webp'));

      expect(findPressKitFile(tmpDir, 'wren-atelier-smoky-gourmand')).toBe(
        path.join(tmpDir, 'wren-atelier-smoky-gourmand.png'),
      );
      expect(findPressKitFile(tmpDir, 'simoy-ng-haraya-ulan')).toBe(
        path.join(tmpDir, 'simoy-ng-haraya-ulan.webp'),
      );
      expect(findPressKitFile(tmpDir, 'missing-slug')).toBeNull();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('bundles needs-cutout files into a readable zip archive via fflate', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fragaddict-zip-'));
    try {
      const cutoutDir = path.join(tmpDir, 'needs-cutout');
      fs.mkdirSync(cutoutDir, { recursive: true });
      const jpeg = await createSyntheticOpaqueJpeg(400, 600);
      fs.writeFileSync(path.join(cutoutDir, 'lattafa-khamrah.jpg'), jpeg);
      fs.writeFileSync(path.join(cutoutDir, 'creed-aventus.jpg'), jpeg);

      const zipPath = path.join(tmpDir, 'needs-cutout.zip');
      const summary = bundleNeedsCutoutZip(cutoutDir, zipPath);

      expect(summary.fileCount).toBe(2);
      expect(summary.bytes).toBeGreaterThan(0);
      expect(fs.existsSync(zipPath)).toBe(true);

      const unzipped = unzipSync(new Uint8Array(fs.readFileSync(zipPath)));
      expect(Object.keys(unzipped).sort()).toEqual([
        'creed-aventus.jpg',
        'lattafa-khamrah.jpg',
      ]);
      expect(Buffer.from(unzipped['lattafa-khamrah.jpg']).equals(jpeg)).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('runs end-to-end with local press-kit drop-ins, routes ready/needs-cutout/originals, bundles zip, and resumes cleanly', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fragaddict-cli-e2e-'));
    try {
      const dataDir = path.join(tmpRoot, 'data');
      const pressKitDir = path.join(dataDir, 'raw-bottles', 'press-kits');
      fs.mkdirSync(pressKitDir, { recursive: true });

      fs.writeFileSync(
        path.join(dataDir, 'catalog-seed.json'),
        JSON.stringify({
          houses: [
            {
              slug: 'wren-atelier',
              name: 'Wren Atelier',
              originTier: 'Filipino Artisan',
              sources: [],
            },
          ],
          fragrances: [
            makeFragrance({
              slug: 'alpha-bottle',
              houseSlug: 'wren-atelier',
              originTier: 'Filipino Artisan',
            }),
            makeFragrance({
              slug: 'opaque-bottle',
              houseSlug: 'wren-atelier',
              originTier: 'Filipino Artisan',
            }),
          ],
        }),
      );

      fs.writeFileSync(
        path.join(dataDir, 'bottle-manifest.json'),
        JSON.stringify({
          version: 1,
          excludedSlugs: [],
          bottles: {},
        }),
      );

      const alphaPng = await createSyntheticNativeAlphaPng(400, 600);
      const opaqueJpg = await createSyntheticOpaqueJpeg(400, 600);
      fs.writeFileSync(path.join(pressKitDir, 'alpha-bottle.png'), alphaPng);
      fs.writeFileSync(path.join(pressKitDir, 'opaque-bottle.jpg'), opaqueJpg);

      const exitCode = await runFetchBottlesCli(['--wave', '1'], tmpRoot);
      expect(exitCode).toBe(0);

      expect(
        fs.existsSync(path.join(dataDir, 'raw-bottles', 'ready', 'alpha-bottle.png')),
      ).toBe(true);
      expect(
        fs.existsSync(path.join(dataDir, 'raw-bottles', 'needs-cutout', 'opaque-bottle.jpg')),
      ).toBe(true);
      expect(
        fs.existsSync(path.join(dataDir, 'raw-bottles', 'originals', 'opaque-bottle.jpg')),
      ).toBe(true);
      expect(fs.existsSync(path.join(dataDir, 'raw-bottles', 'needs-cutout.zip'))).toBe(true);

      const state = loadFetchState(path.join(dataDir, 'raw-bottles', 'fetch-state.json'));
      expect(state.entries['alpha-bottle']).toMatchObject({
        slug: 'alpha-bottle',
        status: 'fetched',
        sourceUrl: null,
        license: 'brand-press-kit',
        triageBucket: 'press-kit',
      });
      expect(state.entries['opaque-bottle']).toMatchObject({
        slug: 'opaque-bottle',
        status: 'fetched',
        sourceUrl: null,
        license: 'brand-press-kit',
        triageBucket: 'needs-cutout',
      });

      // Second run resumes cleanly and skips already-fetched slugs
      const prevAlphaTimestamp = state.entries['alpha-bottle'].fetchedAt;
      const resumeCode = await runFetchBottlesCli(['--wave', '1'], tmpRoot);
      expect(resumeCode).toBe(0);
      const stateAfterResume = loadFetchState(
        path.join(dataDir, 'raw-bottles', 'fetch-state.json'),
      );
      expect(stateAfterResume.entries['alpha-bottle'].fetchedAt).toBe(prevAlphaTimestamp);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('removes stale files from the opposite triage bucket on --force re-fetch', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fragaddict-stale-force-'));
    try {
      const dataDir = path.join(tmpRoot, 'data');
      const pressKitDir = path.join(dataDir, 'raw-bottles', 'press-kits');
      fs.mkdirSync(pressKitDir, { recursive: true });

      fs.writeFileSync(
        path.join(dataDir, 'catalog-seed.json'),
        JSON.stringify({
          houses: [
            {
              slug: 'wren-atelier',
              name: 'Wren Atelier',
              originTier: 'Filipino Artisan',
              sources: [],
            },
          ],
          fragrances: [
            makeFragrance({
              slug: 'flip-bottle',
              houseSlug: 'wren-atelier',
              originTier: 'Filipino Artisan',
            }),
          ],
        }),
      );
      fs.writeFileSync(
        path.join(dataDir, 'bottle-manifest.json'),
        JSON.stringify({ version: 1, excludedSlugs: [], bottles: {} }),
      );

      // Run 1: opaque JPEG -> lands in needs-cutout/flip-bottle.jpg
      const opaqueJpg = await createSyntheticOpaqueJpeg(400, 600);
      fs.writeFileSync(path.join(pressKitDir, 'flip-bottle.jpg'), opaqueJpg);
      expect(await runFetchBottlesCli(['--slug', 'flip-bottle'], tmpRoot)).toBe(0);
      expect(
        fs.existsSync(path.join(dataDir, 'raw-bottles', 'needs-cutout', 'flip-bottle.jpg')),
      ).toBe(true);
      expect(
        fs.existsSync(path.join(dataDir, 'raw-bottles', 'ready', 'flip-bottle.png')),
      ).toBe(false);

      // Run 2: replace press-kit with native-alpha PNG and --force -> ready/flip-bottle.png, stale needs-cutout removed
      fs.rmSync(path.join(pressKitDir, 'flip-bottle.jpg'));
      const alphaPng = await createSyntheticNativeAlphaPng(400, 600);
      fs.writeFileSync(path.join(pressKitDir, 'flip-bottle.png'), alphaPng);
      expect(await runFetchBottlesCli(['--slug', 'flip-bottle', '--force'], tmpRoot)).toBe(0);
      expect(
        fs.existsSync(path.join(dataDir, 'raw-bottles', 'ready', 'flip-bottle.png')),
      ).toBe(true);
      expect(
        fs.existsSync(path.join(dataDir, 'raw-bottles', 'needs-cutout', 'flip-bottle.jpg')),
      ).toBe(false);

      // Run 3: flip back to opaque JPEG with --force -> stale ready/flip-bottle.png removed
      fs.rmSync(path.join(pressKitDir, 'flip-bottle.png'));
      fs.writeFileSync(path.join(pressKitDir, 'flip-bottle.jpg'), opaqueJpg);
      expect(await runFetchBottlesCli(['--slug', 'flip-bottle', '--force'], tmpRoot)).toBe(0);
      expect(
        fs.existsSync(path.join(dataDir, 'raw-bottles', 'needs-cutout', 'flip-bottle.jpg')),
      ).toBe(true);
      expect(
        fs.existsSync(path.join(dataDir, 'raw-bottles', 'ready', 'flip-bottle.png')),
      ).toBe(false);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

describe('WooCommerce storefronts, OBF brand matching, transcoding, and SSRF guardrails', () => {
  it('configures scent-therapy-ph and lattafa as WooCommerce and infers platform + direct URL matching', async () => {
    expect(HOUSE_OFFICIAL_STOREFRONTS['scent-therapy-ph'].platform).toBe('woocommerce');
    expect(HOUSE_OFFICIAL_STOREFRONTS.lattafa.platform).toBe('woocommerce');
    expect(inferStorefrontPlatformFromUrl('https://scenttherapyperfumes.com/product/woody-sage/')).toBe(
      'woocommerce',
    );
    expect(
      normalizeProductUrlKey('https://www.scenttherapyperfumes.com/product/woody-sage/'),
    ).toBe('scenttherapyperfumes.com/product/woody-sage');

    const requestedUrls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes('/wp-json/wc/store/v1/products')) {
        return new Response(
          JSON.stringify([
            {
              name: 'Completely Different Display Name',
              slug: 'woody-sage',
              permalink: 'https://scenttherapyperfumes.com/product/woody-sage/',
              images: [{ src: 'https://scenttherapyperfumes.com/wp-content/uploads/woody-sage.jpg' }],
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('Not Found', { status: 404 });
    };

    const fragrance = makeFragrance({
      slug: 'scent-therapy-ph-woody-sage',
      houseSlug: 'scent-therapy-ph',
      name: 'Woody Sage',
      originTier: 'Filipino Inspired-By',
      sources: ['https://scenttherapyperfumes.com/product/woody-sage'],
    });
    const house: CatalogSeedHouse = {
      slug: 'scent-therapy-ph',
      name: 'Scent Therapy PH',
      originTier: 'Filipino Inspired-By',
      sources: ['https://scenttherapyperfumes.com'],
    };

    const cache: StorefrontCache = new Map();
    const candidate = await findOfficialStorefrontCandidate(
      fragrance,
      house,
      new HostRateLimiter(),
      cache,
      mockFetch,
    );

    expect(requestedUrls[0]).toContain('/wp-json/wc/store/v1/products');
    expect(candidate).toEqual({
      license: 'official-storefront',
      sourceUrl: 'https://scenttherapyperfumes.com/product/woody-sage/',
      imageUrl: 'https://scenttherapyperfumes.com/wp-content/uploads/woody-sage.jpg',
      candidateUrls: ['https://scenttherapyperfumes.com/wp-content/uploads/woody-sage.jpg'],
    });
  });

  it('falls back to WooCommerce when Shopify /products.json returns empty or 404', async () => {
    const requestedUrls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes('/products.json')) {
        return new Response('Not Found', { status: 404 });
      }
      if (url.includes('/wp-json/wc/store/v1/products')) {
        return new Response(
          JSON.stringify([
            {
              name: 'Armaf Club de Nuit Intense Man',
              slug: 'club-de-nuit-intense-man',
              permalink: 'https://armaf.com/product/club-de-nuit-intense-man/',
              images: [{ src: 'https://armaf.com/wp-content/uploads/cdnim.jpg' }],
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('Not Found', { status: 404 });
    };

    const fragrance = makeFragrance({
      slug: 'armaf-club-de-nuit-intense-man',
      houseSlug: 'armaf',
      name: 'Club de Nuit Intense Man',
      originTier: 'Middle Eastern',
      sources: [],
    });
    const house: CatalogSeedHouse = {
      slug: 'armaf',
      name: 'Armaf',
      originTier: 'Middle Eastern',
      sources: ['https://armaf.com'],
    };

    const candidate = await findOfficialStorefrontCandidate(
      fragrance,
      house,
      new HostRateLimiter(),
      new Map(),
      mockFetch,
    );

    expect(requestedUrls.some((u) => u.includes('/products.json'))).toBe(true);
    expect(requestedUrls.some((u) => u.includes('/wp-json/wc/store/v1/products'))).toBe(true);
    expect(candidate?.imageUrl).toBe('https://armaf.com/wp-content/uploads/cdnim.jpg');
  });

  it('requires positive Open Beauty Facts brand matching before accepting generic fragrance names', async () => {
    expect(hasOpenBeautyFactsBrandMatch('Byredo', 'Some Other Brand', 'Velvet')).toBe(false);
    expect(hasOpenBeautyFactsBrandMatch('Byredo', 'Byredo', 'Bal d Afrique')).toBe(true);
    expect(
      hasOpenBeautyFactsBrandMatch('Maison Francis Kurkdjian', 'Maison Margiela', 'Replica'),
    ).toBe(false);

    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          products: [
            {
              code: '111111',
              brands: 'Unrelated Generic Cosmetics',
              product_name: 'Velvet Rose',
              image_front_url: 'https://images.openbeautyfacts.org/images/products/111/front.jpg',
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );

    const fragrance = makeFragrance({
      slug: 'jo-malone-velvet-rose',
      houseSlug: 'jo-malone',
      name: 'Velvet Rose',
      originTier: 'Global Niche',
    });
    const house: CatalogSeedHouse = {
      slug: 'jo-malone',
      name: 'Jo Malone',
      originTier: 'Global Niche',
      sources: [],
    };

    const rejected = await findOpenBeautyFactsCandidate(
      fragrance,
      house,
      new HostRateLimiter(),
      mockFetch,
    );
    expect(rejected).toBeNull();
  });

  it('transcodes opaque TIFF/GIF images into valid PNG bytes before saving as .png', async () => {
    const tiffBuffer = await sharp({
      create: {
        width: 400,
        height: 600,
        channels: 3,
        background: { r: 230, g: 225, b: 215 },
      },
    })
      .tiff()
      .toBuffer();

    const prepared = await prepareOpaqueImageOutput(tiffBuffer, 'tiff');
    expect(prepared.ext).toBe('png');
    const meta = await sharp(prepared.buffer).metadata();
    expect(meta.format).toBe('png');
    expect(meta.width).toBe(400);
    expect(meta.height).toBe(600);
  });

  it('blocks private/loopback/link-local hosts, unsafe redirects, and oversized responses in politeFetch', async () => {
    const privateUrls = [
      'http://localhost:3000/secret',
      'http://127.0.0.1/secret',
      'http://10.0.0.5/internal',
      'http://172.16.0.1/internal',
      'http://192.168.1.10/internal',
      'http://169.254.169.254/latest/meta-data/',
      'http://[::1]/secret',
      'http://[::ffff:127.0.0.1]/secret',
    ];
    for (const url of privateUrls) {
      expect(isPrivateOrLoopbackHost(url), `Expected ${url} to be private/loopback`).toBe(true);
    }
    expect(isPrivateOrLoopbackHost('https://lattafa.com/product/khamrah')).toBe(false);

    // 1. Redirect to blocked host is rejected
    const redirectToBlockedFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url === 'https://lattafa.com/img.jpg') {
        return new Response(null, {
          status: 302,
          headers: { location: 'https://www.fragrantica.com/img.jpg' },
        });
      }
      throw new Error('Should not follow redirect to blocked host');
    };
    expect(
      await politeFetch('https://lattafa.com/img.jpg', new HostRateLimiter(), {
        fetchImpl: redirectToBlockedFetch,
      }),
    ).toBeNull();

    // 2. Redirect to link-local metadata IP is rejected
    const redirectToPrivateFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url === 'https://lattafa.com/img.jpg') {
        return new Response(null, {
          status: 302,
          headers: { location: 'http://169.254.169.254/latest/meta-data/' },
        });
      }
      throw new Error('Should not follow redirect to private IP');
    };
    expect(
      await politeFetch('https://lattafa.com/img.jpg', new HostRateLimiter(), {
        fetchImpl: redirectToPrivateFetch,
      }),
    ).toBeNull();

    // 3. Exceeding max redirects (> 5) returns null
    let hopCount = 0;
    const infiniteRedirectFetch: typeof fetch = async () => {
      hopCount += 1;
      return new Response(null, {
        status: 302,
        headers: { location: `https://lattafa.com/hop-${hopCount}` },
      });
    };
    expect(
      await politeFetch('https://lattafa.com/hop-0', new HostRateLimiter(), {
        fetchImpl: infiniteRedirectFetch,
      }),
    ).toBeNull();

    // 4. Enforces byte cap on streamed response body
    const oversizedFetch: typeof fetch = async () =>
      new Response(new Uint8Array(2048), { status: 200 });
    expect(
      await politeFetch('https://lattafa.com/large.json', new HostRateLimiter(), {
        maxBytes: 1024,
        fetchImpl: oversizedFetch,
      }),
    ).toBeNull();

    const okFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    const okRes = await politeFetch('https://lattafa.com/ok.json', new HostRateLimiter(), {
      maxBytes: 1024,
      fetchImpl: okFetch,
    });
    expect(okRes).not.toBeNull();
    expect(await okRes?.json()).toEqual({ ok: true });
  });

  it('upgrades Open Beauty Facts 400px thumbnail URLs to full-resolution URLs', () => {
    expect(
      toOpenBeautyFactsFullResUrl(
        'https://images.openbeautyfacts.org/images/products/334/890/148/6385/front_en.12.400.jpg',
      ),
    ).toBe(
      'https://images.openbeautyfacts.org/images/products/334/890/148/6385/front_en.12.full.jpg',
    );
    expect(
      toOpenBeautyFactsFullResUrl(
        'https://images.openbeautyfacts.org/images/products/123/front_fr.3.200.png',
      ),
    ).toBe('https://images.openbeautyfacts.org/images/products/123/front_fr.3.full.png');
    // Non-OBF URLs are untouched
    expect(
      toOpenBeautyFactsFullResUrl('https://lattafa.com/wp-content/uploads/khamrah.400.jpg'),
    ).toBe('https://lattafa.com/wp-content/uploads/khamrah.400.jpg');
  });
});

describe('authorized PH luxury stockists, multi-candidate galleries, and rejectedUrls', () => {
  it('captures up to 5 gallery imageUrls on official storefronts and skips rejectedUrls', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/products.json')) {
        return new Response(
          JSON.stringify({
            products: [
              {
                title: 'Aventus Eau de Parfum 100ml',
                handle: 'aventus',
                vendor: 'Creed',
                images: [
                  { src: 'https://cdn.shopify.com/s/files/1/aventus-1.jpg' },
                  { src: 'https://cdn.shopify.com/s/files/1/aventus-2.jpg' },
                  { src: 'https://cdn.shopify.com/s/files/1/aventus-3.jpg' },
                  { src: 'https://cdn.shopify.com/s/files/1/aventus-4.jpg' },
                  { src: 'https://cdn.shopify.com/s/files/1/aventus-5.jpg' },
                  { src: 'https://cdn.shopify.com/s/files/1/aventus-6.jpg' },
                ],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('Not Found', { status: 404 });
    };

    const fragrance = makeFragrance({
      slug: 'creed-aventus',
      houseSlug: 'creed',
      name: 'Aventus',
      originTier: 'Global Niche',
    });
    const house: CatalogSeedHouse = {
      slug: 'creed',
      name: 'Creed',
      originTier: 'Global Niche',
      sources: ['https://creedboutique.com'],
    };

    const candidate = await findOfficialStorefrontCandidate(
      fragrance,
      house,
      new HostRateLimiter(),
      new Map(),
      mockFetch,
      new Set(['https://cdn.shopify.com/s/files/1/aventus-1.jpg']),
    );

    expect(candidate).not.toBeNull();
    expect(candidate?.imageUrl).toBe('https://cdn.shopify.com/s/files/1/aventus-2.jpg');
    expect(candidate?.candidateUrls).toHaveLength(5);
    expect(candidate?.candidateUrls).toEqual([
      'https://cdn.shopify.com/s/files/1/aventus-1.jpg',
      'https://cdn.shopify.com/s/files/1/aventus-2.jpg',
      'https://cdn.shopify.com/s/files/1/aventus-3.jpg',
      'https://cdn.shopify.com/s/files/1/aventus-4.jpg',
      'https://cdn.shopify.com/s/files/1/aventus-5.jpg',
    ]);
  });

  it('matches Art of Scent /products.json with strict brand matching and extracts gallery candidateUrls', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.startsWith('https://artofscent.com/products.json')) {
        return new Response(
          JSON.stringify({
            products: [
              {
                title: 'Wrong Brand Orpheon',
                handle: 'wrong-brand-orpheon',
                vendor: 'Imposter House',
                images: [{ src: 'https://cdn.shopify.com/s/files/1/wrong.jpg' }],
              },
              {
                title: 'Orphéon Eau de Parfum 75ml',
                handle: 'diptyque-orpheon-edp',
                vendor: 'Diptyque',
                images: [
                  { src: 'https://cdn.shopify.com/s/files/1/orpheon-1.jpg' },
                  { src: 'https://cdn.shopify.com/s/files/1/orpheon-2.jpg' },
                  { src: 'https://cdn.shopify.com/s/files/1/orpheon-3.jpg' },
                ],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('Not Found', { status: 404 });
    };

    const fragrance = makeFragrance({
      slug: 'diptyque-orpheon',
      houseSlug: 'diptyque',
      name: 'Orpheon',
      originTier: 'Global Niche',
    });
    const house: CatalogSeedHouse = {
      slug: 'diptyque',
      name: 'Diptyque',
      originTier: 'Global Niche',
      sources: [],
    };

    const candidate = await findAuthorizedStockistCandidate(
      fragrance,
      house,
      new HostRateLimiter(),
      new Map(),
      mockFetch,
    );

    expect(candidate).toEqual({
      license: 'official-storefront',
      sourceUrl: 'https://artofscent.com/products/diptyque-orpheon-edp',
      imageUrl: 'https://cdn.shopify.com/s/files/1/orpheon-1.jpg',
      candidateUrls: [
        'https://cdn.shopify.com/s/files/1/orpheon-1.jpg',
        'https://cdn.shopify.com/s/files/1/orpheon-2.jpg',
        'https://cdn.shopify.com/s/files/1/orpheon-3.jpg',
      ],
    });
  });

  it('uses Rustans predictive search + /products/<handle>.json gallery and enforces brand match', async () => {
    const requestedUrls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.startsWith('https://artofscent.com/products.json')) {
        return new Response(JSON.stringify({ products: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.startsWith('https://rustans.com/search/suggest.json')) {
        return new Response(
          JSON.stringify({
            resources: {
              results: {
                products: [
                  {
                    title: 'Baccarat Rouge 540 Candle',
                    handle: 'wrong-brand-br540',
                    vendor: 'Unrelated Brand',
                    url: '/products/wrong-brand-br540',
                    image: 'https://cdn.shopify.com/s/files/1/wrong-br540.jpg',
                  },
                  {
                    title: 'Baccarat Rouge 540 Eau de Parfum 70ml',
                    handle: 'mfk-baccarat-rouge-540-edp',
                    vendor: 'Maison Francis Kurkdjian',
                    url: '/products/mfk-baccarat-rouge-540-edp',
                    image: 'https://cdn.shopify.com/s/files/1/br540-thumb.jpg',
                  },
                ],
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url === 'https://rustans.com/products/mfk-baccarat-rouge-540-edp.json') {
        return new Response(
          JSON.stringify({
            product: {
              images: [
                { src: 'https://cdn.shopify.com/s/files/1/br540-1.jpg' },
                { src: 'https://cdn.shopify.com/s/files/1/br540-2.jpg' },
                { src: 'https://cdn.shopify.com/s/files/1/br540-3.jpg' },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('Not Found', { status: 404 });
    };

    const fragrance = makeFragrance({
      slug: 'maison-francis-kurkdjian-baccarat-rouge-540-edp',
      houseSlug: 'maison-francis-kurkdjian',
      name: 'Baccarat Rouge 540 Eau de Parfum',
      originTier: 'Global Niche',
    });
    const house: CatalogSeedHouse = {
      slug: 'maison-francis-kurkdjian',
      name: 'Maison Francis Kurkdjian',
      originTier: 'Global Niche',
      sources: [],
    };

    const candidate = await findAuthorizedStockistCandidate(
      fragrance,
      house,
      new HostRateLimiter(),
      new Map(),
      mockFetch,
      new Set(['https://cdn.shopify.com/s/files/1/br540-1.jpg']),
    );

    expect(requestedUrls.some((u) => u.includes('/search/suggest.json'))).toBe(true);
    expect(requestedUrls).toContain(
      'https://rustans.com/products/mfk-baccarat-rouge-540-edp.json',
    );
    expect(candidate).toEqual({
      license: 'official-storefront',
      sourceUrl: 'https://rustans.com/products/mfk-baccarat-rouge-540-edp',
      imageUrl: 'https://cdn.shopify.com/s/files/1/br540-2.jpg',
      candidateUrls: [
        'https://cdn.shopify.com/s/files/1/br540-1.jpg',
        'https://cdn.shopify.com/s/files/1/br540-2.jpg',
        'https://cdn.shopify.com/s/files/1/br540-3.jpg',
      ],
    });
  });
});

describe('OBF short-name fallback and Wikidata P18 Wikimedia fallback', () => {
  it('strips concentration suffixes while preserving core modifiers like Intense', () => {
    expect(stripConcentrationSuffix('Sauvage Eau de Parfum')).toBe('Sauvage');
    expect(stripConcentrationSuffix('Club de Nuit Intense Man EDT')).toBe(
      'Club de Nuit Intense Man',
    );
    expect(stripConcentrationSuffix('Dior Homme Intense Eau de Parfum')).toBe(
      'Dior Homme Intense',
    );
    expect(stripConcentrationSuffix('Baccarat Rouge 540 Extrait de Parfum')).toBe(
      'Baccarat Rouge 540',
    );
    expect(stripConcentrationSuffix('Acqua di Gio Cologne')).toBe('Acqua di Gio');
    expect(stripConcentrationSuffix('Parfum')).toBe('Parfum');
  });

  it('retries OBF once with short name when full query misses, while enforcing brand match and rejectedUrls', async () => {
    const queries: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      queries.push(url);
      if (url.includes(encodeURIComponent('Dior Sauvage Eau de Parfum'))) {
        return new Response(JSON.stringify({ products: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes(encodeURIComponent('Dior Sauvage'))) {
        return new Response(
          JSON.stringify({
            products: [
              {
                code: '999',
                brands: 'Clone Brand',
                product_name: 'Sauvage',
                image_front_url: 'https://images.openbeautyfacts.org/images/products/999/front.400.jpg',
              },
              {
                code: '123',
                brands: 'Dior',
                product_name: 'Sauvage',
                image_front_url: 'https://images.openbeautyfacts.org/images/products/123/front.400.jpg',
              },
              {
                code: '456',
                brands: 'Dior',
                product_name: 'Sauvage',
                image_front_url: 'https://images.openbeautyfacts.org/images/products/456/front.400.jpg',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('Not Found', { status: 404 });
    };

    const fragrance = makeFragrance({
      slug: 'dior-sauvage-edp',
      houseSlug: 'dior',
      name: 'Sauvage Eau de Parfum',
      originTier: 'Global Designer',
    });
    const house: CatalogSeedHouse = {
      slug: 'dior',
      name: 'Dior',
      originTier: 'Global Designer',
      sources: [],
    };

    const candidate = await findOpenBeautyFactsCandidate(
      fragrance,
      house,
      new HostRateLimiter(),
      mockFetch,
      new Set(['https://images.openbeautyfacts.org/images/products/123/front.full.jpg']),
    );

    expect(queries).toHaveLength(2);
    expect(candidate).toEqual({
      license: 'open-beauty-facts',
      sourceUrl: 'https://world.openbeautyfacts.org/product/456',
      imageUrl: 'https://images.openbeautyfacts.org/images/products/456/front.full.jpg',
      candidateUrls: [
        'https://images.openbeautyfacts.org/images/products/123/front.full.jpg',
        'https://images.openbeautyfacts.org/images/products/456/front.full.jpg',
      ],
    });
  });

  it('falls back to Wikidata P18 when direct Commons search misses and enforces CC license', async () => {
    const requestedUrls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes('commons.wikimedia.org/w/api.php') && url.includes('generator=search')) {
        return new Response(JSON.stringify({ query: { pages: {} } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('www.wikidata.org/w/api.php') && url.includes('action=wbsearchentities')) {
        return new Response(
          JSON.stringify({
            search: [
              {
                id: 'Q420829',
                label: 'Chanel No. 5',
                description: 'perfume by Chanel',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('www.wikidata.org/w/api.php') && url.includes('action=wbgetentities')) {
        return new Response(
          JSON.stringify({
            entities: {
              Q420829: {
                claims: {
                  P18: [
                    { mainsnak: { datavalue: { value: 'Chanel_No5_NC.jpg' } } },
                    { mainsnak: { datavalue: { value: 'Chanel_No5_CCBY.jpg' } } },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('commons.wikimedia.org/w/api.php') && url.includes('titles=')) {
        return new Response(
          JSON.stringify({
            query: {
              pages: {
                '1': {
                  title: 'File:Chanel_No5_NC.jpg',
                  imageinfo: [
                    {
                      url: 'https://upload.wikimedia.org/wikipedia/commons/1/11/Chanel_No5_NC.jpg',
                      descriptionurl: 'https://commons.wikimedia.org/wiki/File:Chanel_No5_NC.jpg',
                      mime: 'image/jpeg',
                      extmetadata: {
                        LicenseShortName: { value: 'CC BY-NC 4.0' },
                        Artist: { value: 'Blocked Artist' },
                      },
                    },
                  ],
                },
                '2': {
                  title: 'File:Chanel_No5_CCBY.jpg',
                  imageinfo: [
                    {
                      url: 'https://upload.wikimedia.org/wikipedia/commons/2/22/Chanel_No5_CCBY.jpg',
                      descriptionurl: 'https://commons.wikimedia.org/wiki/File:Chanel_No5_CCBY.jpg',
                      mime: 'image/jpeg',
                      extmetadata: {
                        LicenseShortName: { value: 'CC BY-SA 4.0' },
                        Artist: { value: '<a>Commons Photographer</a>' },
                      },
                    },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('Not Found', { status: 404 });
    };

    const fragrance = makeFragrance({
      slug: 'chanel-no-5',
      houseSlug: 'chanel',
      name: 'No. 5',
      originTier: 'Global Designer',
    });
    const house: CatalogSeedHouse = {
      slug: 'chanel',
      name: 'Chanel',
      originTier: 'Global Designer',
      sources: [],
    };

    const candidate = await findWikimediaCommonsCandidate(
      fragrance,
      house,
      new HostRateLimiter(),
      mockFetch,
    );

    expect(requestedUrls.some((u) => u.includes('www.wikidata.org/w/api.php'))).toBe(true);
    expect(candidate).toEqual({
      license: 'wikimedia-cc',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Chanel_No5_CCBY.jpg',
      imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/2/22/Chanel_No5_CCBY.jpg',
      candidateUrls: [
        'https://upload.wikimedia.org/wikipedia/commons/2/22/Chanel_No5_CCBY.jpg',
      ],
      attribution: 'CC BY-SA 4.0 — Commons Photographer',
    });
  });
});

describe('--from-qa and --retry-rejected recovery mode', () => {
  it('validates manual URLs strictly against protocol, blocklist, and private IPs', () => {
    expect(isValidManualBottleUrl('https://brand-cdn.example.com/bottle.png')).toBe(true);
    expect(isValidManualBottleUrl('https://www.fragrantica.com/mdimg/perfume/375x500.jpg')).toBe(
      false,
    );
    expect(isValidManualBottleUrl('http://127.0.0.1/bottle.png')).toBe(false);
    expect(isValidManualBottleUrl('http://169.254.169.254/latest/meta-data/')).toBe(false);
    expect(isValidManualBottleUrl('ftp://brand.example.com/bottle.png')).toBe(false);
  });

  it('handles wrong-photo (rejectedUrls + next candidate), selectedCandidateUrl, and manualUrls in --from-qa', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fragaddict-from-qa-'));
    try {
      const dataDir = path.join(tmpRoot, 'data');
      const rawDir = path.join(dataDir, 'raw-bottles');
      const needsCutoutDir = path.join(rawDir, 'needs-cutout');
      const readyDir = path.join(rawDir, 'ready');
      fs.mkdirSync(needsCutoutDir, { recursive: true });
      fs.mkdirSync(readyDir, { recursive: true });

      fs.writeFileSync(
        path.join(dataDir, 'catalog-seed.json'),
        JSON.stringify({
          houses: [
            {
              slug: 'creed',
              name: 'Creed',
              originTier: 'Global Niche',
              sources: ['https://creedboutique.com'],
            },
          ],
          fragrances: [
            makeFragrance({
              slug: 'wrong-photo-slug',
              houseSlug: 'creed',
              name: 'Aventus',
              originTier: 'Global Niche',
            }),
            makeFragrance({
              slug: 'selected-candidate-slug',
              houseSlug: 'creed',
              name: 'Green Irish Tweed',
              originTier: 'Global Niche',
            }),
            makeFragrance({
              slug: 'manual-url-slug',
              houseSlug: 'creed',
              name: 'Silver Mountain Water',
              originTier: 'Global Niche',
            }),
            makeFragrance({
              slug: 'blocked-manual-slug',
              houseSlug: 'creed',
              name: 'Millesime Imperial',
              originTier: 'Global Niche',
            }),
          ],
        }),
      );
      fs.writeFileSync(
        path.join(dataDir, 'bottle-manifest.json'),
        JSON.stringify({ version: 1, excludedSlugs: [], bottles: {} }),
      );

      const opaqueJpg = await createSyntheticOpaqueJpeg(400, 600);
      const alphaPng = await createSyntheticNativeAlphaPng(400, 600);

      // Stale opaque file in needs-cutout for wrong-photo-slug to verify opposite-bucket cleanup
      fs.writeFileSync(path.join(needsCutoutDir, 'wrong-photo-slug.jpg'), opaqueJpg);

      const initialState: FetchState = {
        version: 1,
        updatedAt: '2027-01-02T00:00:00.000Z',
        entries: {
          'wrong-photo-slug': {
            slug: 'wrong-photo-slug',
            status: 'fetched',
            sourceUrl: 'https://creedboutique.com/products/aventus',
            imageUrl: 'https://cdn.shopify.com/s/files/1/bad-1.jpg',
            candidateUrls: [
              'https://cdn.shopify.com/s/files/1/bad-1.jpg',
              'https://cdn.shopify.com/s/files/1/good-2.png',
            ],
            license: 'official-storefront',
            triageBucket: 'needs-cutout',
            fetchedAt: '2027-01-02T00:00:00.000Z',
          },
          'selected-candidate-slug': {
            slug: 'selected-candidate-slug',
            status: 'fetched',
            sourceUrl: 'https://creedboutique.com/products/git',
            imageUrl: 'https://cdn.shopify.com/s/files/1/git-1.jpg',
            candidateUrls: [
              'https://cdn.shopify.com/s/files/1/git-1.jpg',
              'https://cdn.shopify.com/s/files/1/git-2.jpg',
              'https://cdn.shopify.com/s/files/1/git-3.png',
            ],
            license: 'official-storefront',
            triageBucket: 'needs-cutout',
            fetchedAt: '2027-01-02T00:00:00.000Z',
          },
        },
      };
      saveFetchState(path.join(rawDir, 'fetch-state.json'), initialState);

      const qaDecisionsPath = path.join(rawDir, 'qa-decisions.json');
      fs.writeFileSync(
        qaDecisionsPath,
        JSON.stringify({
          decisions: {
            'wrong-photo-slug': {
              status: 'rejected',
              reason: 'wrong-photo',
            },
            'selected-candidate-slug': {
              status: 'approved',
              selectedCandidateUrl: 'https://cdn.shopify.com/s/files/1/git-3.png',
            },
          },
          manualUrls: {
            'manual-url-slug': 'https://press.creed-assets.example/smw-bottle.png',
            'blocked-manual-slug': 'https://www.fragrantica.com/mdimg/perfume/375x500.jpg',
          },
        }),
      );

      const downloadedUrls: string[] = [];
      const mockFetch: typeof fetch = async (input) => {
        const url = String(input);
        downloadedUrls.push(url);
        if (url === 'https://cdn.shopify.com/s/files/1/good-2.png') {
          return new Response(new Uint8Array(alphaPng), {
            status: 200,
            headers: { 'content-type': 'image/png' },
          });
        }
        if (url === 'https://cdn.shopify.com/s/files/1/git-3.png') {
          return new Response(new Uint8Array(alphaPng), {
            status: 200,
            headers: { 'content-type': 'image/png' },
          });
        }
        if (url === 'https://press.creed-assets.example/smw-bottle.png') {
          return new Response(new Uint8Array(opaqueJpg), {
            status: 200,
            headers: { 'content-type': 'image/jpeg' },
          });
        }
        throw new Error(`Unexpected fetch URL: ${url}`);
      };

      const exitCode = await runFetchBottlesCli(['--from-qa'], tmpRoot, mockFetch);
      expect(exitCode).toBe(0);

      // Never re-fetched the rejected bad-1.jpg URL
      expect(downloadedUrls).not.toContain('https://cdn.shopify.com/s/files/1/bad-1.jpg');
      expect(downloadedUrls).toContain('https://cdn.shopify.com/s/files/1/good-2.png');
      expect(downloadedUrls).toContain('https://cdn.shopify.com/s/files/1/git-3.png');
      expect(downloadedUrls).toContain('https://press.creed-assets.example/smw-bottle.png');

      // Stale needs-cutout file removed when wrong-photo-slug flipped to native-alpha
      expect(fs.existsSync(path.join(needsCutoutDir, 'wrong-photo-slug.jpg'))).toBe(false);
      expect(fs.existsSync(path.join(readyDir, 'wrong-photo-slug.png'))).toBe(true);
      expect(fs.existsSync(path.join(readyDir, 'selected-candidate-slug.png'))).toBe(true);
      expect(fs.existsSync(path.join(needsCutoutDir, 'manual-url-slug.jpg'))).toBe(true);

      const updatedState = loadFetchState(path.join(rawDir, 'fetch-state.json'));
      expect(updatedState.entries['wrong-photo-slug']).toMatchObject({
        status: 'fetched',
        imageUrl: 'https://cdn.shopify.com/s/files/1/good-2.png',
        rejectedUrls: ['https://cdn.shopify.com/s/files/1/bad-1.jpg'],
        triageBucket: 'native-alpha',
      });
      expect(updatedState.entries['selected-candidate-slug']).toMatchObject({
        status: 'fetched',
        imageUrl: 'https://cdn.shopify.com/s/files/1/git-3.png',
        triageBucket: 'native-alpha',
      });
      expect(updatedState.entries['manual-url-slug']).toMatchObject({
        status: 'fetched',
        sourceUrl: 'https://press.creed-assets.example/smw-bottle.png',
        imageUrl: 'https://press.creed-assets.example/smw-bottle.png',
        license: 'official-storefront',
        triageBucket: 'needs-cutout',
      });
      expect(updatedState.entries['blocked-manual-slug']).toMatchObject({
        status: 'error',
        imageUrl: null,
      });
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
