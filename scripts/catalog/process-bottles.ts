import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync } from 'fflate';
import sharp from 'sharp';
import {
  BOTTLE_MANIFEST_LICENSES,
  type BottleManifestLicense,
} from '@/domain/bottle-manifest';

export const BOTTLE_CANVAS_WIDTH = 800;
export const BOTTLE_CANVAS_HEIGHT = 1000;
export const BOTTLE_FIT_WIDTH = 680;
export const BOTTLE_FIT_HEIGHT = 860;
export const WEBP_QUALITY = 85;
export const WEBP_ALPHA_QUALITY = 95;
export const OPAQUE_ALPHA_THRESHOLD = 16;
export const OPAQUE_RATIO_MIN = 0.05;
export const OPAQUE_RATIO_MAX = 0.95;

const SUPPORTED_IMAGE_EXTS = new Set(['.png', '.webp', '.jpg', '.jpeg', '.avif']);
const LICENSE_SET = new Set<string>(BOTTLE_MANIFEST_LICENSES);

export type CutoutQaEvaluation = {
  flagged: boolean;
  warnings: string[];
};

export type NormalizedCutoutResult = {
  webpBuffer: Buffer;
  opaqueRatio: number;
  flagged: boolean;
  warnings: string[];
};

export type QaCardItem = {
  slug: string;
  houseName: string;
  fragranceName: string;
  concentration: string;
  originTier: string;
  sourceUrl: string | null;
  imageUrl?: string | null;
  candidateUrls?: string[];
  license: BottleManifestLicense;
  opaqueRatio: number;
  flagged: boolean;
  warnings: string[];
  cutoutRelPath: string | null;
  coverRelPath: string | null;
  hasCutout?: boolean;
  initialStatus: 'approved' | 'flagged';
  initialFraming: 'png' | 'cover';
};

export type QaMissingItem = {
  slug: string;
  houseName: string;
  fragranceName: string;
  concentration: string;
  originTier: string;
  fetchStatus: string;
};

export type ProcessBottlesCliArgs =
  | {
      ok: true;
      cutoutsZipPath?: string;
      rawDir?: string;
    }
  | {
      ok: false;
      error: string;
    };

export type ProcessBottlesSummary = {
  processedCount: number;
  coverCount: number;
  flaggedCount: number;
  missingCount: number;
  qaGridPath: string;
};

type CatalogFragranceMeta = {
  houseName: string;
  fragranceName: string;
  concentration: string;
  originTier: string;
};

type PartialFetchStateEntry = {
  status?: string | null;
  sourceUrl?: string | null;
  imageUrl?: string | null;
  candidateUrls?: string[] | null;
  license?: string | null;
};

/**
 * Computes the fraction of pixels in `inputBuffer` with alpha >= OPAQUE_ALPHA_THRESHOLD.
 * Measured on the input cutout BEFORE padding onto the 800x1000 canvas so that
 * failed background removal (>95% opaque) and erased glass (<5% opaque) are detected accurately.
 */
export async function computeOpaquePixelRatio(inputBuffer: Buffer): Promise<number> {
  const { data, info } = await sharp(inputBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const totalPixels = info.width * info.height;
  if (totalPixels === 0) return 0;

  let opaquePixels = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] >= OPAQUE_ALPHA_THRESHOLD) {
      opaquePixels += 1;
    }
  }

  return opaquePixels / totalPixels;
}

export function evaluateCutoutQa(opaqueRatio: number): CutoutQaEvaluation {
  const warnings: string[] = [];
  if (opaqueRatio < OPAQUE_RATIO_MIN) {
    warnings.push(
      `Opaque ratio ${(opaqueRatio * 100).toFixed(1)}% (< 5%): possible erased glass`,
    );
  }
  if (opaqueRatio > OPAQUE_RATIO_MAX) {
    warnings.push(
      `Opaque ratio ${(opaqueRatio * 100).toFixed(1)}% (> 95%): possible failed background removal`,
    );
  }
  return {
    flagged: warnings.length > 0,
    warnings,
  };
}

/**
 * Normalizes a bottle cutout onto an 800x1000 transparent canvas as WebP with alpha:
 * .trim() -> resize fit inside 680x860 -> center composite on 800x1000 transparent canvas.
 */
export async function normalizeCutoutToWebp(
  inputBuffer: Buffer,
): Promise<NormalizedCutoutResult> {
  const opaqueRatio = await computeOpaquePixelRatio(inputBuffer);
  const { flagged, warnings } = evaluateCutoutQa(opaqueRatio);

  const blankCanvas = sharp({
    create: {
      width: BOTTLE_CANVAS_WIDTH,
      height: BOTTLE_CANVAS_HEIGHT,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  });

  if (opaqueRatio === 0) {
    const webpBuffer = await blankCanvas
      .webp({ quality: WEBP_QUALITY, alphaQuality: WEBP_ALPHA_QUALITY })
      .toBuffer();
    return { webpBuffer, opaqueRatio, flagged, warnings };
  }

  let trimmedBuffer: Buffer;
  try {
    trimmedBuffer = await sharp(inputBuffer)
      .ensureAlpha()
      .trim()
      .toBuffer();
  } catch {
    // Fallback if image is uniform/untrimmable
    trimmedBuffer = await sharp(inputBuffer).ensureAlpha().toBuffer();
  }

  const resizedBottle = await sharp(trimmedBuffer)
    .ensureAlpha()
    .resize({
      width: BOTTLE_FIT_WIDTH,
      height: BOTTLE_FIT_HEIGHT,
      fit: 'inside',
      withoutEnlargement: false,
    })
    .png()
    .toBuffer();

  const webpBuffer = await blankCanvas
    .composite([{ input: resizedBottle, gravity: 'center' }])
    .webp({ quality: WEBP_QUALITY, alphaQuality: WEBP_ALPHA_QUALITY })
    .toBuffer();

  return { webpBuffer, opaqueRatio, flagged, warnings };
}

/**
 * Produces an 800x1000 cover-cropped WebP for live `cover` mode preview/upload.
 */
export async function normalizeCoverToWebp(inputBuffer: Buffer): Promise<Buffer> {
  return sharp(inputBuffer)
    .resize({
      width: BOTTLE_CANVAS_WIDTH,
      height: BOTTLE_CANVAS_HEIGHT,
      fit: 'cover',
      position: 'centre',
    })
    .webp({ quality: WEBP_QUALITY, alphaQuality: WEBP_ALPHA_QUALITY })
    .toBuffer();
}

export function parseProcessBottlesArgs(
  argv: readonly string[],
): ProcessBottlesCliArgs {
  let cutoutsZipPath: string | undefined;
  let rawDir: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--cutouts-zip') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        return { ok: false, error: 'Missing value for --cutouts-zip.' };
      }
      cutoutsZipPath = next;
      i += 1;
    } else if (arg === '--raw-dir') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        return { ok: false, error: 'Missing value for --raw-dir.' };
      }
      rawDir = next;
      i += 1;
    } else {
      return { ok: false, error: `Unknown argument: "${arg}".` };
    }
  }

  return { ok: true, cutoutsZipPath, rawDir };
}

function listImagesBySlug(dirPath: string): Map<string, Buffer> {
  const map = new Map<string, Buffer>();
  if (!fs.existsSync(dirPath)) return map;

  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name.startsWith('.')) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!SUPPORTED_IMAGE_EXTS.has(ext)) continue;
    const slug = path.basename(entry.name, ext).trim().toLowerCase();
    if (!slug) continue;
    map.set(slug, fs.readFileSync(path.join(dirPath, entry.name)));
  }

  return map;
}

function readCutoutsZip(zipPath: string): Map<string, Buffer> {
  const map = new Map<string, Buffer>();
  if (!fs.existsSync(zipPath)) return map;

  const zipBytes = fs.readFileSync(zipPath);
  const extracted = unzipSync(new Uint8Array(zipBytes));

  for (const [entryName, data] of Object.entries(extracted)) {
    if (!data || data.byteLength === 0) continue;
    if (entryName.startsWith('__MACOSX/') || entryName.endsWith('/')) continue;
    const base = path.posix.basename(entryName.replace(/\\/g, '/'));
    if (!base || base.startsWith('.')) continue;
    const ext = path.extname(base).toLowerCase();
    if (!SUPPORTED_IMAGE_EXTS.has(ext)) continue;
    const slug = path.basename(base, ext).trim().toLowerCase();
    if (!slug) continue;
    map.set(slug, Buffer.from(data));
  }

  return map;
}

function loadCatalogMetadata(
  catalogSeedPath: string,
): Map<string, CatalogFragranceMeta> {
  const metaMap = new Map<string, CatalogFragranceMeta>();
  if (!fs.existsSync(catalogSeedPath)) return metaMap;

  try {
    const parsed = JSON.parse(fs.readFileSync(catalogSeedPath, 'utf8')) as {
      houses?: Array<{ slug: string; name: string; originTier?: string }>;
      fragrances?: Array<{
        slug: string;
        houseSlug: string;
        name: string;
        concentration?: string;
        originTier?: string;
      }>;
    };

    const houseBySlug = new Map<string, { name: string; originTier: string }>();
    for (const house of parsed.houses ?? []) {
      houseBySlug.set(house.slug, {
        name: house.name,
        originTier: house.originTier ?? 'Unknown',
      });
    }

    for (const frag of parsed.fragrances ?? []) {
      const house = houseBySlug.get(frag.houseSlug);
      metaMap.set(frag.slug, {
        houseName: house?.name ?? frag.houseSlug,
        fragranceName: frag.name,
        concentration: frag.concentration ?? 'EDP',
        originTier: frag.originTier ?? house?.originTier ?? 'Unknown',
      });
    }
  } catch {
    // Gracefully fall back to slug-derived labels if catalog-seed.json is unreadable
  }

  return metaMap;
}

function loadPartialFetchState(
  fetchStatePath: string,
): Record<string, PartialFetchStateEntry> {
  if (!fs.existsSync(fetchStatePath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(fetchStatePath, 'utf8')) as {
      entries?: Record<string, PartialFetchStateEntry>;
    };
    return parsed && typeof parsed.entries === 'object' && parsed.entries !== null
      ? parsed.entries
      : {};
  } catch {
    return {};
  }
}

function normalizeLicense(raw: string | null | undefined): BottleManifestLicense {
  if (raw && LICENSE_SET.has(raw)) {
    return raw as BottleManifestLicense;
  }
  return 'official-storefront';
}

function isSafeHttpUrl(url: unknown): url is string {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

function sanitizeCandidateUrls(urls: readonly string[] | null | undefined): string[] {
  if (!Array.isArray(urls)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const candidate of urls) {
    if (!isSafeHttpUrl(candidate)) continue;
    const trimmed = candidate.trim();
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function renderQaGridHtml(
  items: readonly QaCardItem[],
  options?: {
    generatedAt?: string;
    missingItems?: readonly QaMissingItem[];
  },
): string {
  const normalizedItems = items.map((item) => ({
    ...item,
    imageUrl: isSafeHttpUrl(item.imageUrl) ? item.imageUrl.trim() : null,
    candidateUrls: sanitizeCandidateUrls(item.candidateUrls),
    hasCutout: item.hasCutout !== undefined ? Boolean(item.hasCutout) : Boolean(item.cutoutRelPath),
  }));
  const normalizedMissingItems = (options?.missingItems ?? []).map((item) => ({
    slug: item.slug,
    houseName: item.houseName,
    fragranceName: item.fragranceName,
    concentration: item.concentration,
    originTier: item.originTier,
    fetchStatus: item.fetchStatus,
  }));
  const generatedAt = options?.generatedAt ?? new Date().toISOString();
  const runFingerprint = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        generatedAt,
        items: normalizedItems,
        missingItems: normalizedMissingItems,
      }),
    )
    .digest('hex')
    .slice(0, 12);
  const safeJson = JSON.stringify(normalizedItems).replace(/</g, '\\u003c');
  const safeMissingJson = JSON.stringify(normalizedMissingItems).replace(/</g, '\\u003c');
  const originTiers = Array.from(
    new Set([
      ...normalizedItems.map((item) => item.originTier),
      ...normalizedMissingItems.map((item) => item.originTier),
    ]),
  ).sort((a, b) => a.localeCompare(b));
  const tierOptionsHtml = originTiers
    .map(
      (tier) =>
        `<option value="${tier.replace(/"/g, '&quot;')}">${tier.replace(/</g, '&lt;')}</option>`,
    )
    .join('\n          ');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>FragAddict — Bottle Cutout Visual QA Grid</title>
  <style>
    :root {
      --bg: #ffffff;
      --plinth: #f6f5f2;
      --ink: #111111;
      --muted: #6b6a67;
      --border: #e6e4df;
      --approve: #166534;
      --approve-bg: #dcfce7;
      --reject: #991b1b;
      --reject-bg: #fee2e2;
      --flag: #92400e;
      --flag-bg: #fef3c7;
      --cover: #1e3a8a;
      --cover-bg: #dbeafe;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      background: var(--bg);
      color: var(--ink);
      line-height: 1.4;
    }
    header {
      position: sticky;
      top: 0;
      z-index: 20;
      background: rgba(255, 255, 255, 0.96);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid var(--border);
      padding: 14px 20px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .header-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    h1 {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      letter-spacing: -0.01em;
    }
    .stats {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 12px;
      color: var(--muted);
    }
    .stat-pill {
      padding: 3px 8px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--plinth);
      color: var(--ink);
      font-variant-numeric: tabular-nums;
    }
    .controls-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .filter-btn {
      padding: 6px 12px;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: #fff;
      color: var(--ink);
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }
    .filter-btn.active {
      background: var(--ink);
      color: #fff;
      border-color: var(--ink);
    }
    select, input[type="search"], input[type="url"] {
      padding: 6px 10px;
      border: 1px solid var(--border);
      border-radius: 6px;
      font-size: 12px;
      background: #fff;
      color: var(--ink);
    }
    .export-btn {
      margin-left: auto;
      padding: 7px 14px;
      border: 1px solid var(--ink);
      border-radius: 6px;
      background: var(--ink);
      color: #fff;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .export-btn:hover { opacity: 0.88; }
    .shortcuts-hint {
      font-size: 11px;
      color: var(--muted);
    }
    main {
      padding: 20px;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(245px, 1fr));
      gap: 18px;
    }
    .card {
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      background: #fff;
      transition: box-shadow 0.12s ease, border-color 0.12s ease;
    }
    .card.focused {
      outline: 2px solid var(--ink);
      outline-offset: 2px;
    }
    .card[data-status="rejected"] { opacity: 0.72; }
    .card[data-status="flagged"] { border-color: #d97706; }
    .plinth {
      position: relative;
      width: 100%;
      aspect-ratio: 4 / 5;
      background: var(--plinth);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    .plinth img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
    }
    .plinth.mode-cover img {
      object-fit: cover;
    }
    .candidate-switcher {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
      padding: 6px 12px 0;
    }
    .cand-label {
      font-size: 10px;
      color: var(--muted);
      margin-right: 2px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .cand-pill {
      min-width: 22px;
      height: 22px;
      padding: 0 6px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--plinth);
      color: var(--ink);
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }
    .cand-pill.is-current {
      border-color: var(--ink);
    }
    .cand-pill.active {
      background: var(--ink);
      color: #fff;
      border-color: var(--ink);
    }
    .typographic-fallback {
      padding: 20px;
      text-align: center;
      display: flex;
      flex-direction: column;
      gap: 6px;
      color: var(--ink);
    }
    .typographic-fallback .tf-house {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--muted);
    }
    .typographic-fallback .tf-name {
      font-size: 16px;
      font-weight: 600;
    }
    .status-badge {
      position: absolute;
      top: 8px;
      left: 8px;
      font-size: 10px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      padding: 3px 7px;
      border-radius: 4px;
    }
    .status-approved { background: var(--approve-bg); color: var(--approve); }
    .status-rejected { background: var(--reject-bg); color: var(--reject); }
    .status-flagged { background: var(--flag-bg); color: var(--flag); }
    .framing-badge {
      position: absolute;
      top: 8px;
      right: 8px;
      font-size: 10px;
      font-weight: 600;
      text-transform: uppercase;
      padding: 3px 7px;
      border-radius: 4px;
      background: rgba(17, 17, 17, 0.78);
      color: #fff;
    }
    .framing-badge.is-cover {
      background: var(--cover-bg);
      color: var(--cover);
    }
    .meta {
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      flex: 1;
    }
    .house {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
    }
    .name {
      font-size: 14px;
      font-weight: 600;
      color: var(--ink);
    }
    .submeta {
      font-size: 11px;
      color: var(--muted);
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .license-pill {
      display: inline-block;
      font-size: 10px;
      padding: 2px 6px;
      border-radius: 4px;
      background: var(--plinth);
      border: 1px solid var(--border);
      color: var(--ink);
      width: fit-content;
      margin-top: 2px;
    }
    .warning-box {
      margin-top: 6px;
      padding: 6px 8px;
      border-radius: 4px;
      background: var(--flag-bg);
      color: var(--flag);
      font-size: 11px;
    }
    .actions {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 0 12px 12px;
    }
    .actions-row-primary {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
    }
    .actions-row-reject {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 6px;
    }
    .act-btn {
      padding: 6px 4px;
      border: 1px solid var(--border);
      border-radius: 5px;
      background: #fff;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }
    .act-btn:disabled { opacity: 0.4; cursor: not-allowed; }
    .act-btn.active-approve { background: var(--approve-bg); color: var(--approve); border-color: var(--approve); }
    .act-btn.active-reject { background: var(--reject-bg); color: var(--reject); border-color: var(--reject); }
    .act-btn.active-cover { background: var(--cover-bg); color: var(--cover); border-color: var(--cover); }
    .missing-card {
      padding: 14px;
      gap: 8px;
    }
    .manual-url-input {
      width: 100%;
      margin-top: 4px;
    }
    .manual-url-input.is-valid {
      border-color: var(--approve);
      background: #f0fdf4;
    }
    .empty-state {
      grid-column: 1 / -1;
      padding: 40px 20px;
      text-align: center;
      color: var(--muted);
      font-size: 13px;
      border: 1px dashed var(--border);
      border-radius: 8px;
    }
  </style>
</head>
<body>
  <header>
    <div class="header-top">
      <h1>FragAddict — Bottle Cutout Visual QA Grid</h1>
      <div class="stats" id="stats"></div>
    </div>
    <div class="controls-row">
      <button class="filter-btn active" data-filter="all">All</button>
      <button class="filter-btn" data-filter="flagged">Flagged</button>
      <button class="filter-btn" data-filter="approved">Approved</button>
      <button class="filter-btn" data-filter="bad-cutout">Bad Cutout</button>
      <button class="filter-btn" data-filter="wrong-photo">Wrong Photo</button>
      <button class="filter-btn" data-filter="drop">Dropped</button>
      <button class="filter-btn" data-filter="cover">Cover</button>
      <button class="filter-btn" data-filter="missing" id="missingFilterBtn">Missing (${normalizedMissingItems.length})</button>
      <select id="tierFilter" aria-label="Filter by Origin Tier">
        <option value="">All Origin Tiers</option>
        ${tierOptionsHtml}
      </select>
      <input id="searchInput" type="search" placeholder="Filter by house, name, slug..." />
      <button class="filter-btn" id="resetBtn" type="button">Reset QA state</button>
      <button class="export-btn" id="exportBtn">Export qa-decisions.json</button>
    </div>
    <div class="shortcuts-hint">
      Shortcuts: <strong>j / →</strong> Next · <strong>k / ←</strong> Prev · <strong>a</strong> Approve · <strong>c</strong> Cover · <strong>b</strong> Bad Cutout · <strong>w</strong> Wrong Photo · <strong>d</strong> Drop · <strong>f</strong> Filter Flagged
    </div>
  </header>
  <main id="grid"></main>

  <script>
    const ITEMS = ${safeJson};
    const MISSING_ITEMS = ${safeMissingJson};
    const RUN_KEY = '${runFingerprint}';
    const STORAGE_KEY = 'fragaddict-qa-decisions:' + window.location.pathname + ':' + RUN_KEY;
    const ALLOWED_STATUSES = new Set(['approved', 'rejected', 'flagged']);
    const ALLOWED_FRAMINGS = new Set(['png', 'cover']);
    const ALLOWED_REASONS = new Set(['bad-cutout', 'wrong-photo', 'drop']);

    function isSafeHttpUrl(url) {
      return typeof url === 'string' && /^https?:\\/\\//i.test(url.trim());
    }

    function itemHasCutout(item) {
      return item.hasCutout !== undefined ? Boolean(item.hasCutout) : Boolean(item.cutoutRelPath);
    }

    function getSafeCandidates(item) {
      if (!Array.isArray(item.candidateUrls)) return [];
      return item.candidateUrls.filter(isSafeHttpUrl).map((u) => u.trim());
    }

    const state = {};
    const manualUrls = {};
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
    } catch {}

    function initStateFromSaved(savedPayload) {
      const savedDecisions =
        savedPayload && typeof savedPayload === 'object' && savedPayload.decisions && typeof savedPayload.decisions === 'object'
          ? savedPayload.decisions
          : savedPayload && typeof savedPayload === 'object'
            ? savedPayload
            : {};

      for (const item of ITEMS) {
        const prev = savedDecisions[item.slug] || null;
        const safeStatus =
          prev && typeof prev.status === 'string' && ALLOWED_STATUSES.has(prev.status)
            ? prev.status
            : item.initialStatus;
        let safeFraming =
          prev && typeof prev.framing === 'string' && ALLOWED_FRAMINGS.has(prev.framing)
            ? prev.framing
            : item.initialFraming;
        const safeReason =
          prev && typeof prev.reason === 'string' && ALLOWED_REASONS.has(prev.reason)
            ? prev.reason
            : null;
        const safeCandidate =
          prev && isSafeHttpUrl(prev.selectedCandidateUrl)
            ? prev.selectedCandidateUrl.trim()
            : null;
        if (!itemHasCutout(item) && item.coverRelPath) {
          safeFraming = 'cover';
        }
        state[item.slug] = {
          status: safeStatus,
          framing: safeFraming,
          reason: safeStatus === 'rejected' ? safeReason : null,
          selectedCandidateUrl: safeCandidate,
        };
      }

      for (const key of Object.keys(manualUrls)) {
        delete manualUrls[key];
      }
      const savedManual =
        savedPayload && typeof savedPayload === 'object' && savedPayload.manualUrls && typeof savedPayload.manualUrls === 'object'
          ? savedPayload.manualUrls
          : {};
      for (const missing of MISSING_ITEMS) {
        const raw = savedManual[missing.slug];
        if (typeof raw === 'string' && raw.trim().length > 0) {
          manualUrls[missing.slug] = raw.trim();
        }
      }
    }

    initStateFromSaved(saved);

    let activeFilter = 'all';
    let activeTier = '';
    let searchQuery = '';
    let focusedSlug = ITEMS.length > 0 ? ITEMS[0].slug : null;

    function persist() {
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ decisions: state, manualUrls }),
        );
      } catch {}
    }

    function getFilteredItems() {
      const q = searchQuery.trim().toLowerCase();
      return ITEMS.filter((item) => {
        const d = state[item.slug];
        if (activeFilter === 'flagged' && d.status !== 'flagged') return false;
        if (activeFilter === 'approved' && d.status !== 'approved') return false;
        if (activeFilter === 'bad-cutout' && !(d.status === 'rejected' && d.reason === 'bad-cutout')) return false;
        if (activeFilter === 'wrong-photo' && !(d.status === 'rejected' && d.reason === 'wrong-photo')) return false;
        if (activeFilter === 'drop' && !(d.status === 'rejected' && d.reason === 'drop')) return false;
        if (activeFilter === 'cover' && d.framing !== 'cover') return false;
        if (activeTier && item.originTier !== activeTier) return false;
        if (q) {
          const hay = (item.slug + ' ' + item.houseName + ' ' + item.fragranceName).toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }

    function getFilteredMissingItems() {
      const q = searchQuery.trim().toLowerCase();
      return MISSING_ITEMS.filter((item) => {
        if (activeTier && item.originTier !== activeTier) return false;
        if (q) {
          const hay = (item.slug + ' ' + item.houseName + ' ' + item.fragranceName).toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }

    function escapeHtml(str) {
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function renderStats() {
      let approved = 0, flagged = 0, badCutout = 0, wrongPhoto = 0, dropped = 0, cover = 0;
      for (const item of ITEMS) {
        const d = state[item.slug];
        if (d.status === 'approved') approved++;
        else if (d.status === 'flagged') flagged++;
        else if (d.status === 'rejected') {
          if (d.reason === 'bad-cutout') badCutout++;
          else if (d.reason === 'wrong-photo') wrongPhoto++;
          else dropped++;
        }
        if (d.framing === 'cover') cover++;
      }
      let manualCount = 0;
      for (const slug of Object.keys(manualUrls)) {
        if (isSafeHttpUrl(manualUrls[slug])) manualCount++;
      }
      document.getElementById('stats').innerHTML =
        '<span class="stat-pill">Total: ' + ITEMS.length + '</span>' +
        '<span class="stat-pill">Approved: ' + approved + '</span>' +
        '<span class="stat-pill">Flagged: ' + flagged + '</span>' +
        '<span class="stat-pill">Bad Cutout: ' + badCutout + '</span>' +
        '<span class="stat-pill">Wrong Photo: ' + wrongPhoto + '</span>' +
        '<span class="stat-pill">Dropped: ' + dropped + '</span>' +
        '<span class="stat-pill">Cover: ' + cover + '</span>' +
        '<span class="stat-pill">Missing: ' + MISSING_ITEMS.length + (manualCount > 0 ? ' (' + manualCount + ' URLs)' : '') + '</span>';
    }

    function renderGrid() {
      renderStats();
      const grid = document.getElementById('grid');

      if (activeFilter === 'missing') {
        const filteredMissing = getFilteredMissingItems();
        if (filteredMissing.length === 0) {
          grid.innerHTML = '<div class="empty-state">No missing fragrances match the current filter.</div>';
          return;
        }
        grid.innerHTML = filteredMissing.map((item) => {
          const val = manualUrls[item.slug] || '';
          const validClass = isSafeHttpUrl(val) ? ' is-valid' : '';
          return (
            '<article class="card missing-card" data-missing-slug="' + escapeHtml(item.slug) + '">' +
              '<div class="house">' + escapeHtml(item.houseName) + '</div>' +
              '<div class="name">' + escapeHtml(item.fragranceName) + '</div>' +
              '<div class="submeta"><span>' + escapeHtml(item.concentration) + '</span> · <span>' + escapeHtml(item.originTier) + '</span> · <span>' + escapeHtml(item.fetchStatus) + '</span></div>' +
              '<input type="url" class="manual-url-input' + validClass + '" data-missing-slug="' + escapeHtml(item.slug) + '" value="' + escapeHtml(val) + '" placeholder="Paste official image URL (https://...)" />' +
            '</article>'
          );
        }).join('');
        return;
      }

      const filtered = getFilteredItems();

      if (filtered.length > 0 && !filtered.some((i) => i.slug === focusedSlug)) {
        focusedSlug = filtered[0].slug;
      }

      if (filtered.length === 0) {
        grid.innerHTML = '<div class="empty-state">No bottles match the current filter.</div>';
        return;
      }

      grid.innerHTML = filtered.map((item) => {
        const d = state[item.slug];
        const hasCutout = itemHasCutout(item);
        const isCover = (d.framing === 'cover' || !hasCutout) && Boolean(item.coverRelPath);
        const safeSelectedCandidate = isSafeHttpUrl(d.selectedCandidateUrl) ? d.selectedCandidateUrl.trim() : null;
        const imgSrc = safeSelectedCandidate || (isCover ? item.coverRelPath : item.cutoutRelPath);
        const statusClass =
          d.status === 'approved' ? 'status-approved' :
          d.status === 'rejected' ? 'status-rejected' : 'status-flagged';
        const statusLabel = d.status === 'rejected' && d.reason
          ? escapeHtml(d.status) + ' · ' + escapeHtml(d.reason)
          : escapeHtml(d.status);
        const plinthBody = (d.status === 'rejected' && !safeSelectedCandidate) || !imgSrc
          ? '<div class="typographic-fallback"><span class="tf-house">' + escapeHtml(item.houseName) + '</span><span class="tf-name">' + escapeHtml(item.fragranceName) + '</span><span class="tf-house">' + escapeHtml(item.concentration) + '</span></div>'
          : '<img src="' + escapeHtml(imgSrc) + '" alt="' + escapeHtml(item.houseName + ' ' + item.fragranceName) + '" loading="lazy" />';

        const safeCandidates = getSafeCandidates(item);
        const candidateSwitcherHtml = safeCandidates.length > 1
          ? '<div class="candidate-switcher">' +
              '<span class="cand-label">Photos</span>' +
              safeCandidates.map((candUrl, idx) => {
                const isSelected = safeSelectedCandidate === candUrl;
                const isCurrent = !safeSelectedCandidate && item.imageUrl === candUrl;
                return '<button type="button" class="cand-pill' + (isSelected ? ' active' : '') + (isCurrent ? ' is-current' : '') + '" data-candidate-index="' + idx + '" aria-label="Preview candidate ' + (idx + 1) + '">' + (idx + 1) + '</button>';
              }).join('') +
            '</div>'
          : '';

        const warningsHtml = item.warnings.length > 0
          ? '<div class="warning-box">' + item.warnings.map(escapeHtml).join('<br/>') + '</div>'
          : '';

        const safeSourceUrl = isSafeHttpUrl(item.sourceUrl) ? item.sourceUrl.trim() : null;
        const sourceHtml = safeSourceUrl
          ? '<a href="' + escapeHtml(safeSourceUrl) + '" target="_blank" rel="noreferrer" class="license-pill">' + escapeHtml(item.license) + ' ↗</a>'
          : '<span class="license-pill">' + escapeHtml(item.license) + '</span>';

        const coverDisabled = !item.coverRelPath || (!hasCutout && d.status === 'approved');

        return (
          '<article class="card' + (item.slug === focusedSlug ? ' focused' : '') + '" data-slug="' + escapeHtml(item.slug) + '" data-status="' + escapeHtml(d.status) + '">' +
            '<div class="plinth' + (isCover && !safeSelectedCandidate ? ' mode-cover' : '') + '">' +
              plinthBody +
              '<span class="status-badge ' + statusClass + '">' + statusLabel + '</span>' +
              '<span class="framing-badge' + (isCover ? ' is-cover' : '') + '">' + (safeSelectedCandidate ? 'alt' : (isCover ? 'cover' : 'png')) + '</span>' +
            '</div>' +
            candidateSwitcherHtml +
            '<div class="meta">' +
              '<div class="house">' + escapeHtml(item.houseName) + '</div>' +
              '<div class="name">' + escapeHtml(item.fragranceName) + '</div>' +
              '<div class="submeta"><span>' + escapeHtml(item.concentration) + '</span> · <span>' + escapeHtml(item.originTier) + '</span> · <span>Opaque ' + (item.opaqueRatio * 100).toFixed(1) + '%</span></div>' +
              sourceHtml +
              warningsHtml +
            '</div>' +
            '<div class="actions">' +
              '<div class="actions-row-primary">' +
                '<button class="act-btn' + (d.status === 'approved' ? ' active-approve' : '') + '" data-action="approve">Approve</button>' +
                '<button class="act-btn' + (isCover ? ' active-cover' : '') + '" data-action="cover"' + (coverDisabled ? ' disabled' : '') + '>Cover</button>' +
              '</div>' +
              '<div class="actions-row-reject">' +
                '<button class="act-btn' + (d.status === 'rejected' && d.reason === 'bad-cutout' ? ' active-reject' : '') + '" data-action="bad-cutout">Bad Cutout</button>' +
                '<button class="act-btn' + (d.status === 'rejected' && d.reason === 'wrong-photo' ? ' active-reject' : '') + '" data-action="wrong-photo">Wrong Photo</button>' +
                '<button class="act-btn' + (d.status === 'rejected' && d.reason === 'drop' ? ' active-reject' : '') + '" data-action="drop">Drop</button>' +
              '</div>' +
            '</div>' +
          '</article>'
        );
      }).join('');
    }

    function applyAction(slug, action) {
      const item = ITEMS.find((i) => i.slug === slug);
      if (!item) return;
      const d = state[slug];
      const hasCutout = itemHasCutout(item);
      if (action === 'approve') {
        d.status = 'approved';
        d.reason = null;
        if (!hasCutout && item.coverRelPath) {
          d.framing = 'cover';
        }
      } else if (action === 'bad-cutout' || action === 'wrong-photo' || action === 'drop') {
        d.status = 'rejected';
        d.reason = action;
      } else if (action === 'cover' && item.coverRelPath) {
        if (!hasCutout) {
          d.framing = 'cover';
          d.status = 'approved';
          d.reason = null;
        } else {
          d.framing = d.framing === 'cover' ? 'png' : 'cover';
          if (d.framing === 'cover') {
            d.status = 'approved';
            d.reason = null;
          }
        }
      }
      persist();
      renderGrid();
    }

    function selectCandidate(slug, index) {
      const item = ITEMS.find((i) => i.slug === slug);
      if (!item) return;
      const safeCandidates = getSafeCandidates(item);
      const url = safeCandidates[index];
      if (!isSafeHttpUrl(url)) return;
      const d = state[slug];
      d.selectedCandidateUrl = d.selectedCandidateUrl === url ? null : url;
      persist();
      renderGrid();
    }

    document.getElementById('grid').addEventListener('click', (e) => {
      const card = e.target.closest('.card');
      if (!card || card.classList.contains('missing-card')) return;
      const slug = card.getAttribute('data-slug');
      focusedSlug = slug;
      const candBtn = e.target.closest('.cand-pill');
      if (candBtn) {
        const idx = Number(candBtn.getAttribute('data-candidate-index'));
        if (Number.isInteger(idx) && idx >= 0) {
          selectCandidate(slug, idx);
        }
        return;
      }
      const btn = e.target.closest('.act-btn');
      if (btn && !btn.disabled) {
        applyAction(slug, btn.getAttribute('data-action'));
      } else {
        renderGrid();
      }
    });

    document.getElementById('grid').addEventListener('input', (e) => {
      const input = e.target.closest('.manual-url-input');
      if (!input) return;
      const slug = input.getAttribute('data-missing-slug');
      if (!slug) return;
      const val = input.value.trim();
      if (val.length > 0) {
        manualUrls[slug] = val;
      } else {
        delete manualUrls[slug];
      }
      input.classList.toggle('is-valid', isSafeHttpUrl(val));
      persist();
      renderStats();
    });

    document.querySelectorAll('.filter-btn[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-btn[data-filter]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        activeFilter = btn.getAttribute('data-filter');
        renderGrid();
      });
    });

    document.getElementById('tierFilter').addEventListener('change', (e) => {
      activeTier = e.target.value;
      renderGrid();
    });

    document.getElementById('searchInput').addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderGrid();
    });

    document.getElementById('resetBtn').addEventListener('click', () => {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {}
      initStateFromSaved({});
      renderGrid();
    });

    document.getElementById('exportBtn').addEventListener('click', () => {
      const sortedSlugs = Object.keys(state).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      const decisions = {};
      for (const slug of sortedSlugs) {
        const entry = {
          status: state[slug].status,
          framing: state[slug].framing,
          reason: state[slug].reason || null,
        };
        if (isSafeHttpUrl(state[slug].selectedCandidateUrl)) {
          entry.selectedCandidateUrl = state[slug].selectedCandidateUrl.trim();
        }
        decisions[slug] = entry;
      }
      const exportedManualUrls = {};
      const sortedManualSlugs = Object.keys(manualUrls).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      for (const slug of sortedManualSlugs) {
        const val = typeof manualUrls[slug] === 'string' ? manualUrls[slug].trim() : '';
        if (isSafeHttpUrl(val)) {
          exportedManualUrls[slug] = val;
        }
      }
      const payload = {
        version: 1,
        generatedAt: new Date().toISOString(),
        decisions,
      };
      if (Object.keys(exportedManualUrls).length > 0) {
        payload.manualUrls = exportedManualUrls;
      }
      const blob = new Blob([JSON.stringify(payload, null, 2) + '\\n'], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'qa-decisions.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });

    document.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
      if (activeFilter === 'missing') return;
      const filtered = getFilteredItems();
      if (filtered.length === 0) return;
      const idx = Math.max(0, filtered.findIndex((i) => i.slug === focusedSlug));

      if (e.key === 'j' || e.key === 'ArrowRight') {
        e.preventDefault();
        focusedSlug = filtered[Math.min(filtered.length - 1, idx + 1)].slug;
        renderGrid();
        document.querySelector('.card.focused')?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'k' || e.key === 'ArrowLeft') {
        e.preventDefault();
        focusedSlug = filtered[Math.max(0, idx - 1)].slug;
        renderGrid();
        document.querySelector('.card.focused')?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'a' && focusedSlug) {
        applyAction(focusedSlug, 'approve');
      } else if (e.key === 'b' && focusedSlug) {
        applyAction(focusedSlug, 'bad-cutout');
      } else if (e.key === 'w' && focusedSlug) {
        applyAction(focusedSlug, 'wrong-photo');
      } else if (e.key === 'd' && focusedSlug) {
        applyAction(focusedSlug, 'drop');
      } else if (e.key === 'c' && focusedSlug) {
        applyAction(focusedSlug, 'cover');
      } else if (e.key === 'f') {
        activeFilter = activeFilter === 'flagged' ? 'all' : 'flagged';
        document.querySelectorAll('.filter-btn[data-filter]').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-filter') === activeFilter);
        });
        renderGrid();
      }
    });

    renderGrid();
  </script>
</body>
</html>
`;
}

export async function runProcessBottlesPipeline(options: {
  rawDir: string;
  cutoutsZipPath: string;
  catalogSeedPath: string;
}): Promise<ProcessBottlesSummary> {
  const { rawDir, cutoutsZipPath, catalogSeedPath } = options;

  const readyDir = path.join(rawDir, 'ready');
  const originalsDir = path.join(rawDir, 'originals');
  const processedDir = path.join(rawDir, 'processed');
  const processedCoverDir = path.join(rawDir, 'processed-cover');
  const fetchStatePath = path.join(rawDir, 'fetch-state.json');

  fs.mkdirSync(processedDir, { recursive: true });
  fs.mkdirSync(processedCoverDir, { recursive: true });

  const readyMap = listImagesBySlug(readyDir);
  const zipMap = readCutoutsZip(cutoutsZipPath);
  const originalsMap = listImagesBySlug(originalsDir);
  const catalogMeta = loadCatalogMetadata(catalogSeedPath);
  const fetchEntries = loadPartialFetchState(fetchStatePath);

  // Merge cutouts: native transparent PNGs in ready/ + extracted Colab cutouts from zip
  const cutoutMap = new Map<string, Buffer>(zipMap);
  for (const [slug, buf] of readyMap.entries()) {
    cutoutMap.set(slug, buf);
  }

  const allSlugs = Array.from(
    new Set([...cutoutMap.keys(), ...originalsMap.keys()]),
  ).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const cards: QaCardItem[] = [];
  let processedCount = 0;
  let coverCount = 0;
  let flaggedCount = 0;

  for (const slug of allSlugs) {
    const cutoutInput = cutoutMap.get(slug);
    const originalInput = originalsMap.get(slug);

    let opaqueRatio = 0;
    let flagged = false;
    let warnings: string[] = [];
    let cutoutRelPath: string | null = null;
    let coverRelPath: string | null = null;

    if (cutoutInput) {
      const normalized = await normalizeCutoutToWebp(cutoutInput);
      fs.writeFileSync(path.join(processedDir, `${slug}.webp`), normalized.webpBuffer);
      opaqueRatio = normalized.opaqueRatio;
      flagged = normalized.flagged;
      warnings = normalized.warnings;
      cutoutRelPath = `./processed/${slug}.webp`;
      processedCount += 1;
    } else {
      flagged = true;
      warnings = ['Missing cutout image (only original photo present; toggle Cover to use)'];
    }

    if (originalInput) {
      const coverWebp = await normalizeCoverToWebp(originalInput);
      fs.writeFileSync(path.join(processedCoverDir, `${slug}.webp`), coverWebp);
      coverRelPath = `./processed-cover/${slug}.webp`;
      coverCount += 1;
    }

    if (flagged) {
      flaggedCount += 1;
    }

    const meta = catalogMeta.get(slug);
    const fetchEntry = fetchEntries[slug];

    cards.push({
      slug,
      houseName: meta?.houseName ?? 'Unknown House',
      fragranceName: meta?.fragranceName ?? slug,
      concentration: meta?.concentration ?? 'EDP',
      originTier: meta?.originTier ?? 'Unknown',
      sourceUrl: fetchEntry?.sourceUrl ?? null,
      imageUrl: isSafeHttpUrl(fetchEntry?.imageUrl) ? fetchEntry.imageUrl.trim() : null,
      candidateUrls: sanitizeCandidateUrls(fetchEntry?.candidateUrls),
      license: normalizeLicense(fetchEntry?.license),
      opaqueRatio,
      flagged,
      warnings,
      cutoutRelPath,
      coverRelPath,
      hasCutout: Boolean(cutoutRelPath),
      initialStatus: flagged ? 'flagged' : 'approved',
      initialFraming: cutoutRelPath ? 'png' : 'cover',
    });
  }

  const processedSlugSet = new Set(allSlugs);
  const missingItems: QaMissingItem[] = [];
  const sortedFetchSlugs = Object.keys(fetchEntries).sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  for (const slug of sortedFetchSlugs) {
    if (processedSlugSet.has(slug)) continue;
    const entry = fetchEntries[slug];
    if (!entry || entry.status === 'fetched') continue;
    const meta = catalogMeta.get(slug);
    missingItems.push({
      slug,
      houseName: meta?.houseName ?? 'Unknown House',
      fragranceName: meta?.fragranceName ?? slug,
      concentration: meta?.concentration ?? 'EDP',
      originTier: meta?.originTier ?? 'Unknown',
      fetchStatus: typeof entry.status === 'string' && entry.status ? entry.status : 'not-found',
    });
  }

  const qaGridPath = path.join(rawDir, 'qa-grid.html');
  fs.writeFileSync(qaGridPath, renderQaGridHtml(cards, { missingItems }), 'utf8');

  return {
    processedCount,
    coverCount,
    flaggedCount,
    missingCount: missingItems.length,
    qaGridPath,
  };
}

export async function runProcessBottlesCli(
  argv: readonly string[],
  repoRoot: string = process.cwd(),
): Promise<number> {
  const parsed = parseProcessBottlesArgs(argv);
  if (!parsed.ok) {
    console.error(`Error: ${parsed.error}`);
    console.error(
      'Usage: npm run catalog:process-bottles -- [--cutouts-zip <path>] [--raw-dir <path>]',
    );
    return 1;
  }

  const rawDir = parsed.rawDir
    ? path.resolve(repoRoot, parsed.rawDir)
    : path.join(repoRoot, 'data', 'raw-bottles');
  const cutoutsZipPath = parsed.cutoutsZipPath
    ? path.resolve(repoRoot, parsed.cutoutsZipPath)
    : path.join(rawDir, 'cutouts-done.zip');
  const catalogSeedPath = path.join(repoRoot, 'data', 'catalog-seed.json');

  const summary = await runProcessBottlesPipeline({
    rawDir,
    cutoutsZipPath,
    catalogSeedPath,
  });

  console.log(
    `Processed ${summary.processedCount} cutout(s), ${summary.coverCount} cover preview(s), ${summary.flaggedCount} flagged.`,
  );
  console.log(`Interactive QA grid written to: ${summary.qaGridPath}`);
  return 0;
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isDirectExecution =
  entryPath === path.resolve(process.cwd(), 'scripts', 'catalog', 'process-bottles.ts');

if (isDirectExecution) {
  runProcessBottlesCli(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error('Bottle processing failed:', err);
      process.exit(1);
    });
}
