import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { zipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import {
  parseBottleManifest,
  type BottleManifest,
} from '@/domain/bottle-manifest';
import { signR2PresignedPutUrl } from '@/lib/storage/r2';
import {
  BOTTLE_CANVAS_HEIGHT,
  BOTTLE_CANVAS_WIDTH,
  computeOpaquePixelRatio,
  evaluateCutoutQa,
  normalizeCoverToWebp,
  normalizeCutoutToWebp,
  parseProcessBottlesArgs,
  renderQaGridHtml,
  runProcessBottlesPipeline,
  type QaCardItem,
  type QaMissingItem,
} from '../../scripts/catalog/process-bottles';
import {
  CACHE_CONTROL_IMMUTABLE,
  mergeBottleManifest,
  parseQaDecisionsJson,
  parseUploadBottlesArgs,
  planBottleUploads,
  runUploadBottlesCli,
  runUploadBottlesPipeline,
  type FetchStateFile,
  type QaDecisionsFile,
} from '../../scripts/catalog/upload-bottles';

const REPO_ROOT = path.resolve(__dirname, '..', '..');

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

/**
 * Generates a synthetic RGBA PNG with a centered opaque rectangle covering
 * approximately `fillFraction` of the canvas area.
 */
async function createSyntheticCutoutPng(options: {
  width: number;
  height: number;
  opaqueWidth: number;
  opaqueHeight: number;
  color?: { r: number; g: number; b: number; alpha: number };
}): Promise<Buffer> {
  const { width, height, opaqueWidth, opaqueHeight } = options;
  const color = options.color ?? { r: 30, g: 30, b: 30, alpha: 255 };

  const base = sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  });

  if (opaqueWidth <= 0 || opaqueHeight <= 0) {
    return base.png().toBuffer();
  }

  const rect = await sharp({
    create: {
      width: opaqueWidth,
      height: opaqueHeight,
      channels: 4,
      background: color,
    },
  })
    .png()
    .toBuffer();

  return base
    .composite([{ input: rect, gravity: 'center' }])
    .png()
    .toBuffer();
}

describe('Colab RMBG-2.0 Cutout Notebook (scripts/catalog/colab-cutout.ipynb)', () => {
  it('parses as valid nbformat v4 Jupyter Notebook JSON with 4 GPU workflow cells', () => {
    const notebookPath = path.join(REPO_ROOT, 'scripts', 'catalog', 'colab-cutout.ipynb');
    expect(fs.existsSync(notebookPath)).toBe(true);

    const raw = fs.readFileSync(notebookPath, 'utf8');
    const nb = JSON.parse(raw) as {
      nbformat: number;
      nbformat_minor: number;
      metadata: Record<string, unknown>;
      cells: Array<{
        cell_type: string;
        source: string[] | string;
        metadata: Record<string, unknown>;
      }>;
    };

    expect(nb.nbformat).toBe(4);
    expect(nb.nbformat_minor).toBeGreaterThanOrEqual(0);
    expect(nb.metadata).toBeDefined();

    const codeCells = nb.cells.filter((c) => c.cell_type === 'code');
    expect(codeCells.length).toBe(4);

    const cellText = (idx: number) => {
      const src = codeCells[idx].source;
      return Array.isArray(src) ? src.join('') : src;
    };

    // Cell 1: installs dependencies and checks CUDA GPU
    expect(cellText(0)).toMatch(/torch/);
    expect(cellText(0)).toMatch(/transformers/);
    expect(cellText(0)).toMatch(/kornia/);
    expect(cellText(0)).toMatch(/timm/);
    expect(cellText(0)).toMatch(/cuda\.is_available/);

    // Cell 2: uploads needs-cutout.zip or mounts Google Drive
    expect(cellText(1)).toMatch(/needs-cutout\.zip/);
    expect(cellText(1)).toMatch(/drive/i);

    // Cell 3: RMBG-2.0 with ZhengPeng7/BiRefNet fallback at 1024x1024
    expect(cellText(2)).toMatch(/briaai\/RMBG-2\.0/);
    expect(cellText(2)).toMatch(/ZhengPeng7\/BiRefNet/);
    expect(cellText(2)).toMatch(/1024/);
    expect(cellText(2)).toMatch(/putalpha/);

    // Cell 4: zips outputs into cutouts-done.zip and downloads
    expect(cellText(3)).toMatch(/cutouts-done\.zip/);
  });
});

describe('Sharp normalization & opaque-ratio QA heuristics (process-bottles)', () => {
  it('normalizes a transparent cutout to an 800x1000 WebP with alpha channel', async () => {
    const input = await createSyntheticCutoutPng({
      width: 500,
      height: 500,
      opaqueWidth: 200,
      opaqueHeight: 350,
    });

    const result = await normalizeCutoutToWebp(input);
    const meta = await sharp(result.webpBuffer).metadata();

    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(BOTTLE_CANVAS_WIDTH);
    expect(meta.height).toBe(BOTTLE_CANVAS_HEIGHT);
    expect(meta.hasAlpha).toBe(true);
    expect(result.flagged).toBe(false);
    expect(result.warnings).toEqual([]);
    expect(result.opaqueRatio).toBeGreaterThan(0.05);
    expect(result.opaqueRatio).toBeLessThan(0.95);
  });

  it('auto-flags < 5% opaque cutouts (erased glass) and handles 0% transparent input without throwing', async () => {
    const erased = await createSyntheticCutoutPng({
      width: 400,
      height: 400,
      opaqueWidth: 20,
      opaqueHeight: 20, // 400 / 160000 = 0.25%
    });
    const erasedRatio = await computeOpaquePixelRatio(erased);
    expect(erasedRatio).toBeLessThan(0.05);

    const erasedQa = evaluateCutoutQa(erasedRatio);
    expect(erasedQa.flagged).toBe(true);
    expect(erasedQa.warnings.some((w) => w.includes('5%'))).toBe(true);

    const empty = await createSyntheticCutoutPng({
      width: 200,
      height: 200,
      opaqueWidth: 0,
      opaqueHeight: 0,
    });
    const emptyRes = await normalizeCutoutToWebp(empty);
    const emptyMeta = await sharp(emptyRes.webpBuffer).metadata();
    expect(emptyMeta.width).toBe(800);
    expect(emptyMeta.height).toBe(1000);
    expect(emptyMeta.format).toBe('webp');
    expect(emptyRes.flagged).toBe(true);
    expect(emptyRes.opaqueRatio).toBe(0);
  });

  it('auto-flags > 95% opaque cutouts (failed background removal)', async () => {
    const solidOpaque = await createSyntheticCutoutPng({
      width: 400,
      height: 400,
      opaqueWidth: 400,
      opaqueHeight: 400, // 100%
    });

    const result = await normalizeCutoutToWebp(solidOpaque);
    expect(result.opaqueRatio).toBeGreaterThan(0.95);
    expect(result.flagged).toBe(true);
    expect(result.warnings.some((w) => w.includes('95%'))).toBe(true);
  });

  it('produces an 800x1000 cover-cropped WebP from an original photo', async () => {
    const original = await sharp({
      create: {
        width: 1200,
        height: 900,
        channels: 3,
        background: { r: 220, g: 215, b: 205 },
      },
    })
      .jpeg()
      .toBuffer();

    const coverWebp = await normalizeCoverToWebp(original);
    const meta = await sharp(coverWebp).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(800);
    expect(meta.height).toBe(1000);
  });

  it('merges ready/, cutouts-done.zip, and originals/ and generates self-contained qa-grid.html', async () => {
    const rawDir = makeTempDir('fragaddict-raw-');
    fs.mkdirSync(path.join(rawDir, 'ready'), { recursive: true });
    fs.mkdirSync(path.join(rawDir, 'originals'), { recursive: true });

    const readyBottle = await createSyntheticCutoutPng({
      width: 400,
      height: 500,
      opaqueWidth: 160,
      opaqueHeight: 300,
    });
    fs.writeFileSync(path.join(rawDir, 'ready', 'wren-atelier-smoky-gourmand.png'), readyBottle);

    const zipCutout = await createSyntheticCutoutPng({
      width: 400,
      height: 500,
      opaqueWidth: 400,
      opaqueHeight: 500, // 100% opaque -> flagged
    });
    const zipBytes = zipSync({
      'lattafa-khamrah.png': new Uint8Array(zipCutout),
    });
    const zipPath = path.join(rawDir, 'cutouts-done.zip');
    fs.writeFileSync(zipPath, Buffer.from(zipBytes));

    const originalJpg = await sharp({
      create: {
        width: 600,
        height: 800,
        channels: 3,
        background: { r: 240, g: 238, b: 234 },
      },
    })
      .jpeg()
      .toBuffer();
    fs.writeFileSync(path.join(rawDir, 'originals', 'lattafa-khamrah.jpg'), originalJpg);

    const summary = await runProcessBottlesPipeline({
      rawDir,
      cutoutsZipPath: zipPath,
      catalogSeedPath: path.join(REPO_ROOT, 'data', 'catalog-seed.json'),
    });

    expect(summary.processedCount).toBe(2);
    expect(summary.coverCount).toBe(1);
    expect(summary.flaggedCount).toBe(1);

    expect(
      fs.existsSync(path.join(rawDir, 'processed', 'wren-atelier-smoky-gourmand.webp')),
    ).toBe(true);
    expect(fs.existsSync(path.join(rawDir, 'processed', 'lattafa-khamrah.webp'))).toBe(true);
    expect(fs.existsSync(path.join(rawDir, 'processed-cover', 'lattafa-khamrah.webp'))).toBe(
      true,
    );

    const qaGridPath = path.join(rawDir, 'qa-grid.html');
    expect(fs.existsSync(qaGridPath)).toBe(true);
    const html = fs.readFileSync(qaGridPath, 'utf8');
    expect(html).toContain('#f6f5f2');
    expect(html).toContain('qa-decisions.json');
    expect(html).toContain('wren-atelier-smoky-gourmand');
    expect(html).toContain('lattafa-khamrah');
  });

  it('parses CLI arguments cleanly and renders QA grid controls', () => {
    expect(parseProcessBottlesArgs([])).toEqual({
      ok: true,
      cutoutsZipPath: undefined,
      rawDir: undefined,
    });
    expect(parseProcessBottlesArgs(['--cutouts-zip', 'custom.zip'])).toEqual({
      ok: true,
      cutoutsZipPath: 'custom.zip',
      rawDir: undefined,
    });
    expect(parseProcessBottlesArgs(['--unknown']).ok).toBe(false);

    const cards: QaCardItem[] = [
      {
        slug: 'wren-atelier-smoky-gourmand',
        houseName: 'Wren Atelier',
        fragranceName: 'Smoky Gourmand',
        concentration: 'Extrait',
        originTier: 'Filipino Artisan',
        sourceUrl: 'https://wrenatelier.com.ph',
        license: 'brand-press-kit',
        opaqueRatio: 0.42,
        flagged: false,
        warnings: [],
        cutoutRelPath: './processed/wren-atelier-smoky-gourmand.webp',
        coverRelPath: './processed-cover/wren-atelier-smoky-gourmand.webp',
        initialStatus: 'approved',
        initialFraming: 'png',
      },
    ];
    const html = renderQaGridHtml(cards);
    expect(html).toContain('Export qa-decisions.json');
    expect(html).toContain('Reset QA state');
    expect(html).toContain('Filipino Artisan');
    expect(html).toContain('brand-press-kit');
  });

  it('hardens qa-grid.html against XSS, locks missing-cutout Cover toggle, and keys localStorage per run', () => {
    const cards: QaCardItem[] = [
      {
        slug: 'cover-only-bottle',
        houseName: 'Test House',
        fragranceName: 'Cover Only',
        concentration: 'EDP',
        originTier: 'Filipino Artisan',
        sourceUrl: 'javascript:alert(1)',
        license: 'official-storefront',
        opaqueRatio: 0,
        flagged: true,
        warnings: ['Missing cutout image'],
        cutoutRelPath: null,
        coverRelPath: './processed-cover/cover-only-bottle.webp',
        hasCutout: false,
        initialStatus: 'flagged',
        initialFraming: 'cover',
      },
    ];

    const htmlRun1 = renderQaGridHtml(cards, { generatedAt: '2027-01-02T00:00:00.000Z' });
    const htmlRun2 = renderQaGridHtml(cards, { generatedAt: '2027-01-02T01:00:00.000Z' });

    // Run-specific STORAGE_KEY prevents stale localStorage across re-runs
    const key1 = htmlRun1.match(/const RUN_KEY = '([a-f0-9]+)';/)?.[1];
    const key2 = htmlRun2.match(/const RUN_KEY = '([a-f0-9]+)';/)?.[1];
    expect(key1).toBeTruthy();
    expect(key2).toBeTruthy();
    expect(key1).not.toBe(key2);

    // XSS & allowlist hardening markers
    expect(htmlRun1).toContain('function isSafeHttpUrl(url)');
    expect(htmlRun1).toContain("const ALLOWED_STATUSES = new Set(['approved', 'rejected', 'flagged']);");
    expect(htmlRun1).toContain("const ALLOWED_FRAMINGS = new Set(['png', 'cover']);");
    expect(htmlRun1).toContain('escapeHtml(d.status)');
    expect(htmlRun1).toContain('id="resetBtn"');

    // Missing-cutout Cover toggle keeps framing locked to 'cover' and approves it
    expect(htmlRun1).toContain("if (!hasCutout) {\n          d.framing = 'cover';\n          d.status = 'approved';");
  });

  it('renders typed rejection buttons, candidate switcher pills with XSS safety, and the Missing tab with manualUrls', () => {
    const cards: QaCardItem[] = [
      {
        slug: 'lattafa-khamrah',
        houseName: 'Lattafa',
        fragranceName: 'Khamrah',
        concentration: 'EDP',
        originTier: 'Middle Eastern',
        sourceUrl: 'https://lattafa.example/khamrah',
        imageUrl: 'https://cdn.example/khamrah-1.jpg',
        candidateUrls: [
          'https://cdn.example/khamrah-1.jpg',
          'https://cdn.example/khamrah-2.jpg',
          'javascript:alert(1)',
          'data:text/html,<script>alert(1)</script>',
        ],
        license: 'official-storefront',
        opaqueRatio: 0.45,
        flagged: false,
        warnings: [],
        cutoutRelPath: './processed/lattafa-khamrah.webp',
        coverRelPath: './processed-cover/lattafa-khamrah.webp',
        hasCutout: true,
        initialStatus: 'approved',
        initialFraming: 'png',
      },
    ];
    const missingItems: QaMissingItem[] = [
      {
        slug: 'wren-atelier-smoky-gourmand',
        houseName: 'Wren Atelier',
        fragranceName: 'Smoky Gourmand',
        concentration: 'Extrait',
        originTier: 'Filipino Artisan',
        fetchStatus: 'not-found',
      },
    ];

    const html = renderQaGridHtml(cards, { missingItems });

    // Typed rejection buttons and filter controls
    expect(html).toContain('data-action="bad-cutout"');
    expect(html).toContain('data-action="wrong-photo"');
    expect(html).toContain('data-action="drop"');
    expect(html).toContain('data-filter="bad-cutout"');
    expect(html).toContain('data-filter="wrong-photo"');
    expect(html).toContain('data-filter="drop"');
    expect(html).toContain('data-filter="missing"');
    expect(html).toContain('Missing (1)');
    expect(html).toContain("const ALLOWED_REASONS = new Set(['bad-cutout', 'wrong-photo', 'drop']);");

    // Candidate switcher & XSS sanitization of unsafe candidateUrls
    expect(html).toContain('https://cdn.example/khamrah-1.jpg');
    expect(html).toContain('https://cdn.example/khamrah-2.jpg');
    expect(html).not.toContain('javascript:alert(1)');
    expect(html).not.toContain('data:text/html');
    expect(html).toContain('candidate-switcher');
    expect(html).toContain('data-candidate-index');
    expect(html).toContain('selectedCandidateUrl');

    // Missing tab & manualUrls export
    expect(html).toContain('wren-atelier-smoky-gourmand');
    expect(html).toContain('Paste official image URL (https://...)');
    expect(html).toContain('manualUrls');
    expect(html).toContain('generatedAt: new Date().toISOString()');
  });

  it('populates candidateUrls and Missing tab entries from fetch-state.json in runProcessBottlesPipeline', async () => {
    const rawDir = makeTempDir('fragaddict-raw-missing-');
    fs.mkdirSync(path.join(rawDir, 'ready'), { recursive: true });

    const readyBottle = await createSyntheticCutoutPng({
      width: 400,
      height: 500,
      opaqueWidth: 160,
      opaqueHeight: 300,
    });
    fs.writeFileSync(path.join(rawDir, 'ready', 'lattafa-khamrah.png'), readyBottle);

    fs.writeFileSync(
      path.join(rawDir, 'fetch-state.json'),
      JSON.stringify({
        version: 1,
        entries: {
          'lattafa-khamrah': {
            status: 'fetched',
            sourceUrl: 'https://lattafa.example/khamrah',
            imageUrl: 'https://cdn.example/khamrah-1.jpg',
            candidateUrls: [
              'https://cdn.example/khamrah-1.jpg',
              'https://cdn.example/khamrah-2.jpg',
              'javascript:alert(2)',
            ],
            license: 'official-storefront',
          },
          'wren-atelier-smoky-gourmand': {
            status: 'not-found',
            sourceUrl: null,
            license: null,
          },
          'missing-error-bottle': {
            status: 'error',
            sourceUrl: null,
            license: null,
          },
          'already-fetched-elsewhere': {
            status: 'fetched',
            sourceUrl: 'https://example.com',
            license: 'official-storefront',
          },
        },
      }),
      'utf8',
    );

    const summary = await runProcessBottlesPipeline({
      rawDir,
      cutoutsZipPath: path.join(rawDir, 'nonexistent.zip'),
      catalogSeedPath: path.join(REPO_ROOT, 'data', 'catalog-seed.json'),
    });

    expect(summary.processedCount).toBe(1);
    expect(summary.missingCount).toBe(2);

    const html = fs.readFileSync(summary.qaGridPath, 'utf8');
    expect(html).toContain('Missing (2)');
    expect(html).toContain('wren-atelier-smoky-gourmand');
    expect(html).toContain('missing-error-bottle');
    expect(html).not.toContain('already-fetched-elsewhere');
    expect(html).toContain('https://cdn.example/khamrah-2.jpg');
    expect(html).not.toContain('javascript:alert(2)');
  });
});

describe('QA decisions filtering, R2 signing, and idempotent manifest merge (upload-bottles)', () => {
  it('supports optional Cache-Control signing in signR2PresignedPutUrl without breaking default signature', () => {
    const withCache = signR2PresignedPutUrl({
      accountId: 'acc123',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'SECRETEXAMPLE',
      bucketName: 'fragaddict-media',
      objectKey: 'catalog/bottles/lattafa-khamrah.webp',
      contentType: 'image/webp',
      byteSize: 2048,
      cacheControl: CACHE_CONTROL_IMMUTABLE,
      expiresSeconds: 300,
      now: new Date('2027-01-02T12:00:00.000Z'),
    });

    const parsed = new URL(withCache);
    expect(parsed.pathname).toBe('/fragaddict-media/catalog/bottles/lattafa-khamrah.webp');
    expect(parsed.searchParams.get('X-Amz-SignedHeaders')).toBe(
      'cache-control;content-type;host',
    );
    expect(parsed.searchParams.get('X-Amz-Signature')).toMatch(/^[a-f0-9]{64}$/);
  });

  it('filters approved vs rejected vs flagged decisions and picks png vs cover WebP paths', () => {
    const rawDir = makeTempDir('fragaddict-upload-plan-');
    fs.mkdirSync(path.join(rawDir, 'processed'), { recursive: true });
    fs.mkdirSync(path.join(rawDir, 'processed-cover'), { recursive: true });

    const pngBytes = Buffer.from('fake-webp-png-cutout');
    const coverBytes = Buffer.from('fake-webp-cover-photo');
    fs.writeFileSync(path.join(rawDir, 'processed', 'bottle-a.webp'), pngBytes);
    fs.writeFileSync(path.join(rawDir, 'processed-cover', 'bottle-b.webp'), coverBytes);
    fs.writeFileSync(path.join(rawDir, 'processed', 'bottle-c.webp'), Buffer.from('rejected'));
    fs.writeFileSync(path.join(rawDir, 'processed', 'rasasi-hawas-for-him.webp'), Buffer.from('excluded'));

    const decisions: QaDecisionsFile = parseQaDecisionsJson(
      JSON.stringify({
        version: 1,
        decisions: {
          'bottle-a': { status: 'approved', framing: 'png' },
          'bottle-b': { status: 'approved', framing: 'cover' },
          'bottle-c': { status: 'rejected', framing: 'png' },
          'bottle-d': { status: 'flagged', framing: 'png' },
          'rasasi-hawas-for-him': { status: 'approved', framing: 'png' },
        },
      }),
    );

    const existingManifest: BottleManifest = {
      version: 1,
      excludedSlugs: ['rasasi-hawas-for-him'],
      bottles: {},
    };

    const fetchState: FetchStateFile = {
      version: 1,
      updatedAt: '2027-01-02T10:00:00.000Z',
      entries: {
        'bottle-a': {
          slug: 'bottle-a',
          status: 'fetched',
          sourceUrl: 'https://brand-a.example/bottle-a',
          license: 'brand-press-kit',
          triageBucket: 'ready',
          fetchedAt: '2027-01-02T10:00:00.000Z',
        },
      },
    };

    const plan = planBottleUploads({
      decisions,
      fetchState,
      existingManifest,
      rawDir,
      force: false,
    });

    expect(plan.toUpload.map((u) => u.slug)).toEqual(['bottle-a', 'bottle-b']);
    expect(plan.toUpload[0]).toMatchObject({
      slug: 'bottle-a',
      objectKey: 'catalog/bottles/bottle-a.webp',
      imageFraming: 'png',
      sourceUrl: 'https://brand-a.example/bottle-a',
      license: 'brand-press-kit',
    });
    // Missing from fetch-state.json falls back gracefully
    expect(plan.toUpload[1]).toMatchObject({
      slug: 'bottle-b',
      objectKey: 'catalog/bottles/bottle-b.webp',
      imageFraming: 'cover',
      sourceUrl: null,
      license: 'official-storefront',
    });
    expect(plan.skippedRejected).toBe(2); // bottle-c (rejected) + bottle-d (flagged)
    expect(plan.skippedExcluded).toBe(1); // rasasi-hawas-for-him
  });

  it('skips unchanged SHA-256 entries unless --force, preserves excludedSlugs & untouched entries, and sorts keys deterministically', async () => {
    const rawDir = makeTempDir('fragaddict-upload-idem-');
    fs.mkdirSync(path.join(rawDir, 'processed'), { recursive: true });

    const unchangedBytes = Buffer.from('unchanged-webp-payload');
    const unchangedSha = crypto.createHash('sha256').update(unchangedBytes).digest('hex');
    const newBytes = Buffer.from('new-webp-payload');
    const newSha = crypto.createHash('sha256').update(newBytes).digest('hex');

    fs.writeFileSync(path.join(rawDir, 'processed', 'beta-scent.webp'), unchangedBytes);
    fs.writeFileSync(path.join(rawDir, 'processed', 'alpha-scent.webp'), newBytes);

    const existingManifest: BottleManifest = {
      version: 1,
      excludedSlugs: ['rasasi-hawas-for-him'],
      bottles: {
        'zeta-existing': {
          objectKey: 'catalog/bottles/zeta-existing.webp',
          imageFraming: 'png',
          imageWidePad: false,
          imageSoftBg: false,
          sourceUrl: 'https://zeta.example',
          license: 'wikimedia-cc',
          sha256: 'c'.repeat(64),
          verifiedAt: '2026-12-01T00:00:00.000Z',
        },
        'beta-scent': {
          objectKey: 'catalog/bottles/beta-scent.webp',
          imageFraming: 'png',
          imageWidePad: false,
          imageSoftBg: false,
          sourceUrl: 'https://beta.example',
          license: 'official-storefront',
          sha256: unchangedSha,
          verifiedAt: '2026-12-15T00:00:00.000Z',
        },
      },
    };

    const decisions: QaDecisionsFile = {
      version: 1,
      decisions: {
        'beta-scent': { status: 'approved', framing: 'png' },
        'alpha-scent': { status: 'approved', framing: 'png' },
      },
    };

    // Without --force: beta-scent is skipped, only alpha-scent uploads
    const plan = planBottleUploads({
      decisions,
      fetchState: null,
      existingManifest,
      rawDir,
      force: false,
    });
    expect(plan.toUpload.map((u) => u.slug)).toEqual(['alpha-scent']);
    expect(plan.skippedUnchanged).toBe(1);

    // With --force: both upload
    const forcedPlan = planBottleUploads({
      decisions,
      fetchState: null,
      existingManifest,
      rawDir,
      force: true,
    });
    expect(forcedPlan.toUpload.map((u) => u.slug)).toEqual(['alpha-scent', 'beta-scent']);
    expect(forcedPlan.skippedUnchanged).toBe(0);

    // Deterministic manifest merge
    const merged = mergeBottleManifest(
      existingManifest,
      plan.toUpload,
      '2027-01-02T12:00:00.000Z',
    );
    const validated = parseBottleManifest(merged);
    expect(validated.excludedSlugs).toEqual(['rasasi-hawas-for-him']);
    expect(Object.keys(validated.bottles)).toEqual([
      'alpha-scent',
      'beta-scent',
      'zeta-existing',
    ]);
    expect(validated.bottles['alpha-scent'].sha256).toBe(newSha);
    expect(validated.bottles['beta-scent'].verifiedAt).toBe('2026-12-15T00:00:00.000Z');
    expect(validated.bottles['zeta-existing'].license).toBe('wikimedia-cc');
  });

  it('supports --dry-run without invoking uploader or modifying manifest file', async () => {
    const tmp = makeTempDir('fragaddict-upload-dry-');
    const rawDir = path.join(tmp, 'raw');
    fs.mkdirSync(path.join(rawDir, 'processed'), { recursive: true });
    fs.writeFileSync(path.join(rawDir, 'processed', 'alpha-scent.webp'), Buffer.from('webp-bytes'));

    const decisionsPath = path.join(rawDir, 'qa-decisions.json');
    fs.writeFileSync(
      decisionsPath,
      JSON.stringify({
        version: 1,
        decisions: {
          'alpha-scent': { status: 'approved', framing: 'png' },
        },
      }),
      'utf8',
    );

    const manifestPath = path.join(tmp, 'bottle-manifest.json');
    const initialManifestJson = JSON.stringify(
      { version: 1, excludedSlugs: ['rasasi-hawas-for-him'], bottles: {} },
      null,
      2,
    );
    fs.writeFileSync(manifestPath, initialManifestJson, 'utf8');

    const uploadedKeys: string[] = [];
    const summary = await runUploadBottlesPipeline({
      decisionsPath,
      fetchStatePath: path.join(rawDir, 'fetch-state.json'),
      rawDir,
      manifestPath,
      dryRun: true,
      force: false,
      r2Config: {
        accountId: 'acc',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
        bucketName: 'bucket',
      },
      uploadObject: async (item) => {
        uploadedKeys.push(item.objectKey);
      },
    });

    expect(summary.dryRun).toBe(true);
    expect(summary.plannedUploads).toBe(1);
    expect(summary.uploaded).toBe(0);
    expect(uploadedKeys).toEqual([]);
    expect(fs.readFileSync(manifestPath, 'utf8')).toBe(initialManifestJson);
  });

  it('parses upload CLI flags cleanly', () => {
    expect(parseUploadBottlesArgs(['--dry-run', '--force'])).toEqual({
      ok: true,
      dryRun: true,
      force: true,
      decisionsPath: undefined,
      fetchStatePath: undefined,
      rawDir: undefined,
      manifestPath: undefined,
    });
    expect(parseUploadBottlesArgs(['--bogus']).ok).toBe(false);
  });

  it('rejects path-traversal and invalid bottle slugs upfront in schema and planner', () => {
    const maliciousSlugs = ['../etc/passwd', 'foo/bar', 'Upper_Case', 'bad.slug'];
    for (const badSlug of maliciousSlugs) {
      expect(() =>
        parseQaDecisionsJson(
          JSON.stringify({
            version: 1,
            decisions: {
              [badSlug]: { status: 'approved', framing: 'png' },
            },
          }),
        ),
      ).toThrow();

      expect(() =>
        planBottleUploads({
          decisions: {
            version: 1,
            decisions: {
              [badSlug]: { status: 'approved', framing: 'png' },
            },
          },
          fetchState: null,
          existingManifest: { version: 1, excludedSlugs: [], bottles: {} },
          rawDir: makeTempDir('fragaddict-traversal-'),
          force: false,
        }),
      ).toThrow(/Invalid bottle slug/);
    }
  });

  it('allows --dry-run CLI execution without R2 credentials while still requiring them for real uploads', async () => {
    const tmp = makeTempDir('fragaddict-upload-dry-cli-');
    const rawDir = path.join(tmp, 'data', 'raw-bottles');
    fs.mkdirSync(path.join(rawDir, 'processed'), { recursive: true });
    fs.writeFileSync(path.join(rawDir, 'processed', 'alpha-scent.webp'), Buffer.from('webp'));

    fs.writeFileSync(
      path.join(rawDir, 'qa-decisions.json'),
      JSON.stringify({
        version: 1,
        decisions: {
          'alpha-scent': { status: 'approved', framing: 'png' },
        },
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmp, 'data', 'bottle-manifest.json'),
      JSON.stringify({ version: 1, excludedSlugs: [], bottles: {} }),
      'utf8',
    );

    // Dry-run succeeds with empty env (no R2 credentials)
    const dryRunCode = await runUploadBottlesCli(['--dry-run'], {}, tmp);
    expect(dryRunCode).toBe(0);

    // Non-dry-run fails when R2 credentials are missing
    const realRunCode = await runUploadBottlesCli([], {}, tmp);
    expect(realRunCode).toBe(1);
  });

  it('accepts qa-decisions.json with reason, selectedCandidateUrl, and manualUrls while uploading only approved entries and rejecting invalid slugs/URLs', () => {
    const rawDir = makeTempDir('fragaddict-upload-extended-qa-');
    fs.mkdirSync(path.join(rawDir, 'processed'), { recursive: true });
    fs.mkdirSync(path.join(rawDir, 'processed-cover'), { recursive: true });

    fs.writeFileSync(path.join(rawDir, 'processed', 'bottle-ok.webp'), Buffer.from('ok-webp'));
    fs.writeFileSync(
      path.join(rawDir, 'processed-cover', 'bottle-cover.webp'),
      Buffer.from('cover-webp'),
    );
    fs.writeFileSync(
      path.join(rawDir, 'processed', 'bottle-bad-cutout.webp'),
      Buffer.from('bad-cutout'),
    );
    fs.writeFileSync(
      path.join(rawDir, 'processed', 'bottle-wrong-photo.webp'),
      Buffer.from('wrong-photo'),
    );
    fs.writeFileSync(path.join(rawDir, 'processed', 'bottle-drop.webp'), Buffer.from('drop'));

    const parsed = parseQaDecisionsJson(
      JSON.stringify({
        version: 1,
        generatedAt: '2027-01-02T12:00:00.000Z',
        decisions: {
          'bottle-ok': {
            status: 'approved',
            framing: 'png',
            reason: null,
            selectedCandidateUrl: null,
          },
          'bottle-cover': {
            status: 'approved',
            framing: 'cover',
            reason: null,
          },
          'bottle-bad-cutout': {
            status: 'rejected',
            framing: 'png',
            reason: 'bad-cutout',
          },
          'bottle-wrong-photo': {
            status: 'rejected',
            framing: 'png',
            reason: 'wrong-photo',
            selectedCandidateUrl: 'https://cdn.example/bottle-alt.jpg',
          },
          'bottle-drop': {
            status: 'rejected',
            framing: 'png',
            reason: 'drop',
          },
        },
        manualUrls: {
          'missing-bottle-1': 'https://official.example/missing-1.png',
        },
      }),
    );

    expect(parsed.generatedAt).toBe('2027-01-02T12:00:00.000Z');
    expect(parsed.decisions['bottle-wrong-photo'].reason).toBe('wrong-photo');
    expect(parsed.decisions['bottle-wrong-photo'].selectedCandidateUrl).toBe(
      'https://cdn.example/bottle-alt.jpg',
    );
    expect(parsed.manualUrls).toEqual({
      'missing-bottle-1': 'https://official.example/missing-1.png',
    });

    const plan = planBottleUploads({
      decisions: parsed,
      fetchState: null,
      existingManifest: { version: 1, excludedSlugs: [], bottles: {} },
      rawDir,
      force: false,
    });

    expect(plan.toUpload.map((u) => u.slug)).toEqual(['bottle-cover', 'bottle-ok']);
    expect(plan.skippedRejected).toBe(3);

    // Rejects invalid slugs in manualUrls
    expect(() =>
      parseQaDecisionsJson(
        JSON.stringify({
          version: 1,
          decisions: {},
          manualUrls: {
            '../bad-slug': 'https://official.example/img.png',
          },
        }),
      ),
    ).toThrow();

    // Rejects unsafe URLs in selectedCandidateUrl and manualUrls
    expect(() =>
      parseQaDecisionsJson(
        JSON.stringify({
          version: 1,
          decisions: {
            'bottle-wrong-photo': {
              status: 'rejected',
              framing: 'png',
              reason: 'wrong-photo',
              selectedCandidateUrl: 'javascript:alert(1)',
            },
          },
        }),
      ),
    ).toThrow();

    expect(() =>
      parseQaDecisionsJson(
        JSON.stringify({
          version: 1,
          decisions: {},
          manualUrls: {
            'missing-bottle-1': 'javascript:alert(1)',
          },
        }),
      ),
    ).toThrow();

    // Rejects unknown reason enum values
    expect(() =>
      parseQaDecisionsJson(
        JSON.stringify({
          version: 1,
          decisions: {
            'bottle-bad': {
              status: 'rejected',
              framing: 'png',
              reason: 'not-a-valid-reason',
            },
          },
        }),
      ),
    ).toThrow();
  });
});
