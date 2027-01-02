import fs from 'node:fs';
import path from 'node:path';
import { zipSync } from 'fflate';
import sharp, { type Metadata } from 'sharp';
import { z } from 'zod';
import {
  BOTTLE_MANIFEST_LICENSES,
  parseBottleManifestJson,
  type BottleManifest,
  type BottleManifestLicense,
} from '@/domain/bottle-manifest';
import {
  DISCOVER_FEATURED_ORDER,
  HOUSE_ORIGIN_TIERS,
  type HouseOriginTier,
} from '@/domain/catalog';

// ---------------------------------------------------------------------------
// Constants & Schemas (shared fetch-state.json contract consumed by #79)
// ---------------------------------------------------------------------------

export const FETCH_STATE_VERSION = 1 as const;

export const FETCH_ENTRY_STATUSES = [
  'fetched',
  'not-found',
  'rejected-heuristics',
  'error',
] as const;
export type FetchEntryStatus = (typeof FETCH_ENTRY_STATUSES)[number];

export const TRIAGE_BUCKETS = [
  'native-alpha',
  'needs-cutout',
  'press-kit',
] as const;
export type TriageBucket = (typeof TRIAGE_BUCKETS)[number];

export const FetchStateEntrySchema = z.object({
  slug: z.string().min(1),
  status: z.enum(FETCH_ENTRY_STATUSES),
  sourceUrl: z.string().nullable(),
  license: z.enum(BOTTLE_MANIFEST_LICENSES).nullable(),
  triageBucket: z.enum(TRIAGE_BUCKETS).nullable(),
  attribution: z.string().nullable().optional(),
  error: z.string().nullable().optional(),
  fetchedAt: z.iso.datetime({ offset: true }),
});
export type FetchStateEntry = z.infer<typeof FetchStateEntrySchema>;

export const FetchStateSchema = z.object({
  version: z.literal(FETCH_STATE_VERSION),
  updatedAt: z.iso.datetime({ offset: true }),
  entries: z.record(z.string().min(1), FetchStateEntrySchema),
});
export type FetchState = z.infer<typeof FetchStateSchema>;

export type CatalogSeedHouse = {
  slug: string;
  name: string;
  originTier: HouseOriginTier;
  sources: string[];
};

export type CatalogSeedFragrance = {
  slug: string;
  houseSlug: string;
  name: string;
  concentration: string;
  originTier: HouseOriginTier;
  imageMode: string;
  sources: string[];
  needsSpotCheck?: boolean;
};

type CatalogSeedFile = {
  houses: CatalogSeedHouse[];
  fragrances: CatalogSeedFragrance[];
};

export const DEFAULT_RAW_DIR = 'data/raw-bottles';
export const DEFAULT_DROPIN_DIR = 'data/raw-bottles/press-kits';
export const DEFAULT_CONCURRENCY = 4;
export const MAX_CONCURRENCY = 16;
export const WAVE_1_NON_PH_LIMIT = 250;

export const MIN_IMAGE_DIMENSION = 350;
export const MIN_ASPECT_RATIO = 0.3;
export const MAX_ASPECT_RATIO = 1.6;
export const MIN_TRANSPARENT_BORDER_RATIO = 0.6;
export const MIN_OPAQUE_RATIO = 0.05;
export const MAX_OPAQUE_RATIO = 0.92;

const REQUEST_USER_AGENT =
  'FragAddict-Catalog-Fetcher/1.0 (+https://fragaddict.com; rights-safe editorial catalog)';
const REQUEST_TIMEOUT_MS = 15_000;
const HOST_MIN_INTERVAL_MS = 350;
export const MAX_REDIRECTS = 5;
export const MAX_IMAGE_RESPONSE_BYTES = 15 * 1024 * 1024;
export const MAX_JSON_RESPONSE_BYTES = 10 * 1024 * 1024;

// ---------------------------------------------------------------------------
// Rights-Safe Host Allowlist & Explicit Blocklist
// ---------------------------------------------------------------------------

/**
 * Competitor encyclopedias and third-party reseller / stockist domains that
 * must NEVER be queried or downloaded from.
 */
export const BLOCKED_SOURCE_HOSTS: ReadonlySet<string> = new Set([
  // Competitor fragrance databases
  'fragrantica.com',
  'parfumo.com',
  'basenotes.com',
  'scento.com',
  // Third-party resellers, stockists, and marketplaces
  'dubaifragranceshop.ph',
  'perfumevaultmnl.com',
  'artofscent.com',
  'rustans.com',
  'sephora.ph',
  'sephora.com',
  'fragrancenet.com',
  'fragrancex.com',
  'jomashop.com',
  'shopee.ph',
  'lazada.com.ph',
  'amazon.com',
]);

/**
 * Strict allowlist of official brand storefront domains (PH, Middle Eastern, Global).
 */
export const OFFICIAL_STOREFRONT_HOSTS: ReadonlySet<string> = new Set([
  // Filipino Artisan & Inspired-By official brand storefronts
  'symmetrylabparfums.com',
  'scenttherapyperfumes.com',
  'fatherandson.ph',
  'tadhana.ph',
  'simoyngharaya.com',
  'abondance.ph',
  'wrenatelier.com.ph',
  'parfumsastraux.com',
  'shop.parfumsastraux.com',
  // Middle Eastern official brand storefronts
  'lattafa.com',
  'armaf.com',
  'afnan.com',
  'frenchavenue.com',
  'alharamainperfumes.com',
  'swissarabian.com',
  'rasasi.com',
  'alrehab.com',
  // Global Niche / Designer / Mass-Market official brand storefronts
  'creedboutique.com',
  'parfums-de-marly.com',
  'soldejaneiro.com',
  'byredo.com',
  'diptyqueparis.com',
  'lelabofragrances.com',
  'nishane.com',
  'xerjoff.com',
  'mancera.com',
  'montale.com',
  'initioparfums.com',
  'franciskurkdjian.com',
  'jomalone.com',
  'chanel.com',
  'versace.com',
]);

/**
 * Known official Shopify / WooCommerce storefront origins per canonical houseSlug.
 */
export const HOUSE_OFFICIAL_STOREFRONTS: Readonly<
  Record<string, { origin: string; platform: 'shopify' | 'woocommerce' | 'auto' }>
> = {
  'symmetry-lab': { origin: 'https://www.symmetrylabparfums.com', platform: 'shopify' },
  'scent-therapy-ph': { origin: 'https://scenttherapyperfumes.com', platform: 'woocommerce' },
  'father-and-son': { origin: 'https://fatherandson.ph', platform: 'shopify' },
  tadhana: { origin: 'https://tadhana.ph', platform: 'shopify' },
  'simoy-ng-haraya': { origin: 'https://www.simoyngharaya.com', platform: 'shopify' },
  labondance: { origin: 'https://www.abondance.ph', platform: 'shopify' },
  'wren-atelier': { origin: 'https://wrenatelier.com.ph', platform: 'woocommerce' },
  'parfums-astraux': { origin: 'https://shop.parfumsastraux.com', platform: 'auto' },
  lattafa: { origin: 'https://lattafa.com', platform: 'woocommerce' },
  armaf: { origin: 'https://armaf.com', platform: 'shopify' },
  afnan: { origin: 'https://afnan.com', platform: 'shopify' },
  'french-avenue': { origin: 'https://frenchavenue.com', platform: 'shopify' },
  'al-haramain': { origin: 'https://alharamainperfumes.com', platform: 'shopify' },
  'swiss-arabian': { origin: 'https://swissarabian.com', platform: 'shopify' },
  rasasi: { origin: 'https://rasasi.com', platform: 'auto' },
  'al-rehab': { origin: 'https://alrehab.com', platform: 'auto' },
  creed: { origin: 'https://creedboutique.com', platform: 'shopify' },
  'parfums-de-marly': { origin: 'https://parfums-de-marly.com', platform: 'shopify' },
  'sol-de-janeiro': { origin: 'https://soldejaneiro.com', platform: 'shopify' },
  byredo: { origin: 'https://byredo.com', platform: 'auto' },
  diptyque: { origin: 'https://diptyqueparis.com', platform: 'auto' },
  'le-labo': { origin: 'https://lelabofragrances.com', platform: 'auto' },
  nishane: { origin: 'https://nishane.com', platform: 'woocommerce' },
  xerjoff: { origin: 'https://xerjoff.com', platform: 'auto' },
  mancera: { origin: 'https://mancera.com', platform: 'auto' },
  montale: { origin: 'https://montale.com', platform: 'auto' },
  'initio-parfums-prives': { origin: 'https://initioparfums.com', platform: 'shopify' },
};

const STOREFRONT_MEDIA_CDN_HOSTS: ReadonlySet<string> = new Set([
  'cdn.shopify.com',
  'cdn.shopifycdn.net',
  'i0.wp.com',
  'i1.wp.com',
  'i2.wp.com',
]);

const OPEN_BEAUTY_FACTS_HOSTS: ReadonlySet<string> = new Set([
  'world.openbeautyfacts.org',
  'images.openbeautyfacts.org',
  'static.openbeautyfacts.org',
  'images.openfoodfacts.org',
  'static.openfoodfacts.org',
]);

const WIKIMEDIA_HOSTS: ReadonlySet<string> = new Set([
  'commons.wikimedia.org',
  'upload.wikimedia.org',
]);

export function normalizeHostname(rawUrlOrHost: string): string | null {
  const trimmed = rawUrlOrHost.trim();
  if (!trimmed) return null;

  try {
    const parsed = trimmed.includes('://')
      ? new URL(trimmed)
      : new URL(`https://${trimmed}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return host.length > 0 ? host : null;
  } catch {
    return null;
  }
}

function hostMatchesSet(host: string, set: ReadonlySet<string>): boolean {
  if (set.has(host)) return true;
  for (const domain of set) {
    if (host.endsWith(`.${domain}`)) return true;
  }
  return false;
}

function isPrivateIpv4Octets(a: number, b: number, c: number, d: number): boolean {
  if (
    [a, b, c, d].some(
      (octet) => !Number.isInteger(octet) || octet < 0 || octet > 255,
    )
  ) {
    return false;
  }
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
  if (a === 0) return true; // 0.0.0.0/8 current network
  return false;
}

export function isPrivateOrLoopbackHost(rawUrlOrHost: string): boolean {
  const trimmed = rawUrlOrHost.trim();
  if (!trimmed) return false;

  let hostname: string;
  try {
    const parsed = trimmed.includes('://')
      ? new URL(trimmed)
      : new URL(`https://${trimmed}`);
    hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  } catch {
    return false;
  }

  if (!hostname) return false;
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    return true;
  }

  // IPv4 dotted-quad
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (ipv4Match) {
    return isPrivateIpv4Octets(
      Number.parseInt(ipv4Match[1], 10),
      Number.parseInt(ipv4Match[2], 10),
      Number.parseInt(ipv4Match[3], 10),
      Number.parseInt(ipv4Match[4], 10),
    );
  }

  // IPv6 loopback / unspecified / link-local / ULA
  if (
    hostname === '::1' ||
    hostname === '::' ||
    hostname === '0:0:0:0:0:0:0:1' ||
    hostname === '0:0:0:0:0:0:0:0' ||
    /^fe[89ab][0-9a-f]:/i.test(hostname) ||
    /^f[cd][0-9a-f]{2}:/i.test(hostname)
  ) {
    return true;
  }

  // IPv4-mapped IPv6 in dotted form (::ffff:127.0.0.1)
  const v4MappedDotted = /^::ffff:(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/i.exec(
    hostname,
  );
  if (v4MappedDotted) {
    return isPrivateIpv4Octets(
      Number.parseInt(v4MappedDotted[1], 10),
      Number.parseInt(v4MappedDotted[2], 10),
      Number.parseInt(v4MappedDotted[3], 10),
      Number.parseInt(v4MappedDotted[4], 10),
    );
  }

  // IPv4-mapped IPv6 in normalized hex form (::ffff:7f00:1)
  const v4MappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(hostname);
  if (v4MappedHex) {
    const hi = Number.parseInt(v4MappedHex[1], 16);
    const lo = Number.parseInt(v4MappedHex[2], 16);
    return isPrivateIpv4Octets((hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff);
  }

  return false;
}

export function isBlockedHost(rawUrlOrHost: string): boolean {
  const host = normalizeHostname(rawUrlOrHost);
  if (!host) return false;
  return hostMatchesSet(host, BLOCKED_SOURCE_HOSTS);
}

export function isAllowedOfficialStorefrontUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (isPrivateOrLoopbackHost(parsed.toString())) {
      return false;
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (hostMatchesSet(host, BLOCKED_SOURCE_HOSTS)) {
      return false;
    }
    return hostMatchesSet(host, OFFICIAL_STOREFRONT_HOSTS);
  } catch {
    return false;
  }
}

export function isAllowedDownloadImageUrl(
  rawUrl: string,
  license: BottleManifestLicense,
): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (isPrivateOrLoopbackHost(parsed.toString())) {
      return false;
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (hostMatchesSet(host, BLOCKED_SOURCE_HOSTS)) {
      return false;
    }

    if (license === 'official-storefront') {
      return (
        hostMatchesSet(host, OFFICIAL_STOREFRONT_HOSTS) ||
        hostMatchesSet(host, STOREFRONT_MEDIA_CDN_HOSTS)
      );
    }

    if (license === 'open-beauty-facts') {
      return hostMatchesSet(host, OPEN_BEAUTY_FACTS_HOSTS);
    }

    if (license === 'wikimedia-cc') {
      return hostMatchesSet(host, WIKIMEDIA_HOSTS);
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Strictly allows CC0, CC BY, CC BY-SA, and Public Domain licenses from Wikimedia Commons.
 * Rejects NC (non-commercial), ND (no-derivatives), fair-use, and copyrighted assets.
 */
export function isAllowedWikimediaLicense(
  licenseShortName: string | null | undefined,
): boolean {
  if (!licenseShortName) return false;
  const normalized = licenseShortName.trim().toLowerCase();
  if (!normalized) return false;

  if (/\b(nc|nd|non-commercial|no-derivatives|fair\s*use|copyrighted|all\s+rights)\b/.test(normalized)) {
    return false;
  }

  return (
    /^cc0(\b|[\s-])/.test(normalized) ||
    /^cc[\s-]by([\s-]sa)?(\s+\d+(\.\d+)?)?(\s+ported|\s+unported|\s+international|\s+generic)?$/i.test(
      normalized,
    ) ||
    /^public\s*domain\b/.test(normalized) ||
    /^pd($|[\s-])/.test(normalized)
  );
}

// ---------------------------------------------------------------------------
// CLI Argument Parsing
// ---------------------------------------------------------------------------

export type FetchBottlesCliArgs =
  | {
      ok: true;
      wave?: 1;
      tier?: HouseOriginTier;
      top?: number;
      slugs: string[];
      dropinDir: string;
      concurrency: number;
      force: boolean;
    }
  | {
      ok: false;
      error: string;
    };

export function parseFetchBottlesArgs(
  argv: readonly string[],
): FetchBottlesCliArgs {
  let wave: 1 | undefined;
  let tier: HouseOriginTier | undefined;
  let top: number | undefined;
  const slugs: string[] = [];
  let dropinDir = DEFAULT_DROPIN_DIR;
  let concurrency = DEFAULT_CONCURRENCY;
  let force = false;

  const requireValue = (flag: string, idx: number): string | null => {
    const next = argv[idx + 1];
    if (!next || next.startsWith('--')) return null;
    return next;
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--wave') {
      const val = requireValue(arg, i);
      if (!val) return { ok: false, error: 'Missing value for --wave.' };
      if (val !== '1') {
        return { ok: false, error: `Unsupported --wave value "${val}". Supported: 1.` };
      }
      wave = 1;
      i += 1;
    } else if (arg === '--tier') {
      const val = requireValue(arg, i);
      if (!val) return { ok: false, error: 'Missing value for --tier.' };
      if (!(HOUSE_ORIGIN_TIERS as readonly string[]).includes(val)) {
        return {
          ok: false,
          error: `Invalid --tier "${val}". Allowed: ${HOUSE_ORIGIN_TIERS.join(', ')}.`,
        };
      }
      tier = val as HouseOriginTier;
      i += 1;
    } else if (arg === '--top') {
      const val = requireValue(arg, i);
      if (!val) return { ok: false, error: 'Missing value for --top.' };
      const parsed = Number.parseInt(val, 10);
      if (!Number.isInteger(parsed) || parsed <= 0 || String(parsed) !== val) {
        return { ok: false, error: `Invalid --top "${val}". Must be a positive integer.` };
      }
      top = parsed;
      i += 1;
    } else if (arg === '--slug') {
      const val = requireValue(arg, i);
      if (!val) return { ok: false, error: 'Missing value for --slug.' };
      for (const part of val.split(',')) {
        const cleaned = part.trim();
        if (cleaned && !slugs.includes(cleaned)) {
          slugs.push(cleaned);
        }
      }
      i += 1;
    } else if (arg === '--dropin') {
      const val = requireValue(arg, i);
      if (!val) return { ok: false, error: 'Missing value for --dropin.' };
      dropinDir = val;
      i += 1;
    } else if (arg === '--concurrency') {
      const val = requireValue(arg, i);
      if (!val) return { ok: false, error: 'Missing value for --concurrency.' };
      const parsed = Number.parseInt(val, 10);
      if (
        !Number.isInteger(parsed) ||
        parsed < 1 ||
        parsed > MAX_CONCURRENCY ||
        String(parsed) !== val
      ) {
        return {
          ok: false,
          error: `Invalid --concurrency "${val}". Must be an integer between 1 and ${MAX_CONCURRENCY}.`,
        };
      }
      concurrency = parsed;
      i += 1;
    } else if (arg === '--force') {
      force = true;
    } else {
      return { ok: false, error: `Unknown argument: "${arg}".` };
    }
  }

  return {
    ok: true,
    wave,
    tier,
    top,
    slugs,
    dropinDir,
    concurrency,
    force,
  };
}

// ---------------------------------------------------------------------------
// Fetch-State Persistence
// ---------------------------------------------------------------------------

export function createEmptyFetchState(
  nowIso: string = new Date().toISOString(),
): FetchState {
  return {
    version: FETCH_STATE_VERSION,
    updatedAt: nowIso,
    entries: {},
  };
}

export function loadFetchState(stateFilePath: string): FetchState {
  if (!fs.existsSync(stateFilePath)) {
    return createEmptyFetchState();
  }
  const raw = fs.readFileSync(stateFilePath, 'utf8');
  const parsed: unknown = JSON.parse(raw);
  return FetchStateSchema.parse(parsed);
}

export function saveFetchState(stateFilePath: string, state: FetchState): void {
  const validated = FetchStateSchema.parse(state);
  const dir = path.dirname(stateFilePath);
  fs.mkdirSync(dir, { recursive: true });
  const serialized = `${JSON.stringify(validated, null, 2)}\n`;
  const tmpPath = `${stateFilePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, serialized, 'utf8');

  let renamed = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      fs.renameSync(tmpPath, stateFilePath);
      renamed = true;
      break;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES') {
        try {
          fs.unlinkSync(tmpPath);
        } catch {
          // ignore cleanup failure
        }
        throw error;
      }
      // Brief synchronous backoff for transient Windows AV/indexer file locks
      const waitUntil = Date.now() + 25 * (attempt + 1);
      while (Date.now() < waitUntil) {
        // spin briefly
      }
    }
  }

  if (!renamed) {
    fs.writeFileSync(stateFilePath, serialized, 'utf8');
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup failure
    }
  }
}

// ---------------------------------------------------------------------------
// Wave 1 Prioritization & Target Selection
// ---------------------------------------------------------------------------

const FEATURED_RANK_MAP = new Map<string, number>(
  DISCOVER_FEATURED_ORDER.map((slug, index) => [slug, index]),
);

export function isFilipinoOriginTier(tier: HouseOriginTier): boolean {
  return tier === 'Filipino Artisan' || tier === 'Filipino Inspired-By';
}

function getDemandPriorityTuple(
  fragrance: CatalogSeedFragrance,
  indexInSeed: number,
): [number, number] {
  const featuredIndex = FEATURED_RANK_MAP.get(fragrance.slug);
  if (featuredIndex !== undefined) {
    return [0, featuredIndex];
  }
  if (fragrance.imageMode === 'verified-reference') {
    return [1, indexInSeed];
  }
  if (fragrance.sources.some((src) => isAllowedOfficialStorefrontUrl(src))) {
    return [2, indexInSeed];
  }
  return [3, indexInSeed];
}

function compareByPhDemand(
  a: { fragrance: CatalogSeedFragrance; index: number },
  b: { fragrance: CatalogSeedFragrance; index: number },
): number {
  const [bucketA, rankA] = getDemandPriorityTuple(a.fragrance, a.index);
  const [bucketB, rankB] = getDemandPriorityTuple(b.fragrance, b.index);
  if (bucketA !== bucketB) return bucketA - bucketB;
  return rankA - rankB;
}

export type TargetSelectionOptions = {
  wave?: 1;
  tier?: HouseOriginTier;
  top?: number;
  slugs?: readonly string[];
  force?: boolean;
};

/**
 * Pure, deterministic batch slicer & prioritizer:
 * - `--slug`: selects the requested slugs in requested order.
 * - `--wave 1`: selects all Filipino fragrances + top 250 PH-demand non-Filipino fragrances.
 * - Always skips `manifest.excludedSlugs`.
 * - Unless `--force`, skips slugs already in `manifest.bottles` or marked `status: 'fetched'` in `fetchState`.
 * - Applies optional `--tier` and `--top N` filters.
 */
export function selectTargetFragrances(
  allFragrances: readonly CatalogSeedFragrance[],
  manifest: BottleManifest,
  fetchState: FetchState,
  options: TargetSelectionOptions,
): CatalogSeedFragrance[] {
  const excludedSet = new Set(manifest.excludedSlugs);
  const manifestBottleSet = new Set(Object.keys(manifest.bottles));
  const force = Boolean(options.force);

  let pool: CatalogSeedFragrance[];

  if (options.slugs && options.slugs.length > 0) {
    const bySlug = new Map<string, CatalogSeedFragrance>();
    for (const f of allFragrances) {
      bySlug.set(f.slug, f);
    }
    pool = [];
    for (const slug of options.slugs) {
      const match = bySlug.get(slug);
      if (match) pool.push(match);
    }
  } else if (options.wave === 1) {
    const indexed = allFragrances.map((fragrance, index) => ({ fragrance, index }));
    const phEntries = indexed
      .filter((item) => isFilipinoOriginTier(item.fragrance.originTier))
      .sort(compareByPhDemand)
      .map((item) => item.fragrance);

    const nonPhEntries = indexed
      .filter((item) => !isFilipinoOriginTier(item.fragrance.originTier))
      .sort(compareByPhDemand)
      .slice(0, WAVE_1_NON_PH_LIMIT)
      .map((item) => item.fragrance);

    pool = [...phEntries, ...nonPhEntries];
  } else {
    pool = allFragrances
      .map((fragrance, index) => ({ fragrance, index }))
      .sort((a, b) => {
        const aPh = isFilipinoOriginTier(a.fragrance.originTier) ? 0 : 1;
        const bPh = isFilipinoOriginTier(b.fragrance.originTier) ? 0 : 1;
        if (aPh !== bPh) return aPh - bPh;
        return compareByPhDemand(a, b);
      })
      .map((item) => item.fragrance);
  }

  const filtered = pool.filter((fragrance) => {
    if (excludedSet.has(fragrance.slug)) return false;
    if (options.tier && fragrance.originTier !== options.tier) return false;
    if (!force) {
      if (manifestBottleSet.has(fragrance.slug)) return false;
      if (fetchState.entries[fragrance.slug]?.status === 'fetched') return false;
    }
    return true;
  });

  if (options.top !== undefined) {
    return filtered.slice(0, options.top);
  }

  return filtered;
}

// ---------------------------------------------------------------------------
// Smart Hybrid Native-Alpha Triage (`sharp`)
// ---------------------------------------------------------------------------

export type ImageTriageResult =
  | {
      ok: true;
      triageBucket: 'native-alpha' | 'needs-cutout';
      width: number;
      height: number;
      format: string;
      hasAlpha: boolean;
      aspectRatio: number;
      transparentBorderRatio: number;
      opaqueRatio: number;
    }
  | {
      ok: false;
      reason: 'invalid-image' | 'too-small' | 'invalid-aspect-ratio';
      message: string;
      width?: number;
      height?: number;
      aspectRatio?: number;
    };

const SUPPORTED_INPUT_FORMATS = new Set(['png', 'jpeg', 'webp', 'tiff', 'avif', 'gif']);

export async function triageBottleImageBuffer(
  buffer: Buffer,
): Promise<ImageTriageResult> {
  if (!buffer || buffer.length === 0) {
    return {
      ok: false,
      reason: 'invalid-image',
      message: 'Empty image buffer.',
    };
  }

  let metadata: Metadata;
  try {
    metadata = await sharp(buffer).metadata();
  } catch (err) {
    return {
      ok: false,
      reason: 'invalid-image',
      message: `Image decode failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const format = metadata.format ?? '';
  const width = metadata.width ?? 0;
  const height = metadata.height ?? 0;

  if (!SUPPORTED_INPUT_FORMATS.has(format) || width <= 0 || height <= 0) {
    return {
      ok: false,
      reason: 'invalid-image',
      message: `Unsupported or corrupt image format "${format}" (${width}x${height}).`,
    };
  }

  if (Math.min(width, height) < MIN_IMAGE_DIMENSION) {
    return {
      ok: false,
      reason: 'too-small',
      message: `Image ${width}x${height} is smaller than minimum ${MIN_IMAGE_DIMENSION}px shortest side.`,
      width,
      height,
    };
  }

  const aspectRatio = width / height;
  if (aspectRatio < MIN_ASPECT_RATIO || aspectRatio > MAX_ASPECT_RATIO) {
    return {
      ok: false,
      reason: 'invalid-aspect-ratio',
      message: `Image aspect ratio ${aspectRatio.toFixed(2)} is outside ${MIN_ASPECT_RATIO}..${MAX_ASPECT_RATIO}.`,
      width,
      height,
      aspectRatio,
    };
  }

  const hasAlpha = Boolean(metadata.hasAlpha);
  if (!hasAlpha) {
    return {
      ok: true,
      triageBucket: 'needs-cutout',
      width,
      height,
      format,
      hasAlpha: false,
      aspectRatio,
      transparentBorderRatio: 0,
      opaqueRatio: 1,
    };
  }

  // Inspect alpha channel on RGBA pixels.
  const { data, info } = await sharp(buffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  const totalPixels = w * h;
  let opaquePixels = 0;
  let borderPixels = 0;
  let transparentBorderPixels = 0;

  for (let y = 0; y < h; y += 1) {
    const isRowBorder = y === 0 || y === h - 1;
    for (let x = 0; x < w; x += 1) {
      const alpha = data[(y * w + x) * 4 + 3];
      if (alpha >= 200) {
        opaquePixels += 1;
      }
      if (isRowBorder || x === 0 || x === w - 1) {
        borderPixels += 1;
        if (alpha <= 20) {
          transparentBorderPixels += 1;
        }
      }
    }
  }

  const transparentBorderRatio =
    borderPixels > 0 ? transparentBorderPixels / borderPixels : 0;
  const opaqueRatio = totalPixels > 0 ? opaquePixels / totalPixels : 0;

  const isNativeAlpha =
    transparentBorderRatio >= MIN_TRANSPARENT_BORDER_RATIO &&
    opaqueRatio >= MIN_OPAQUE_RATIO &&
    opaqueRatio <= MAX_OPAQUE_RATIO;

  return {
    ok: true,
    triageBucket: isNativeAlpha ? 'native-alpha' : 'needs-cutout',
    width,
    height,
    format,
    hasAlpha: true,
    aspectRatio,
    transparentBorderRatio,
    opaqueRatio,
  };
}

// ---------------------------------------------------------------------------
// Local Press-Kit Drop-In & Zip Bundler
// ---------------------------------------------------------------------------

const PRESS_KIT_EXTENSIONS = ['.png', '.webp', '.jpg', '.jpeg'] as const;

export function findPressKitFile(dropinDir: string, slug: string): string | null {
  if (!fs.existsSync(dropinDir)) return null;
  for (const ext of PRESS_KIT_EXTENSIONS) {
    const candidate = path.join(dropinDir, `${slug}${ext}`);
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

export function bundleNeedsCutoutZip(
  needsCutoutDir: string,
  outputZipPath: string,
): { fileCount: number; bytes: number } {
  if (!fs.existsSync(needsCutoutDir)) {
    return { fileCount: 0, bytes: 0 };
  }

  const entries = fs
    .readdirSync(needsCutoutDir)
    .filter((name) => /\.(png|jpe?g|webp)$/i.test(name))
    .sort((a, b) => a.localeCompare(b));

  if (entries.length === 0) {
    return { fileCount: 0, bytes: 0 };
  }

  const archiveMap: Record<string, Uint8Array> = {};
  for (const fileName of entries) {
    const fullPath = path.join(needsCutoutDir, fileName);
    archiveMap[fileName] = new Uint8Array(fs.readFileSync(fullPath));
  }

  // Store-mode (level 0) because PNG/JPEG/WebP are already compressed.
  const zipped = zipSync(archiveMap, { level: 0 });
  fs.mkdirSync(path.dirname(outputZipPath), { recursive: true });
  fs.writeFileSync(outputZipPath, zipped);

  return { fileCount: entries.length, bytes: zipped.byteLength };
}

// ---------------------------------------------------------------------------
// Text Normalization & Similarity Matching for Storefront / OBF / Wikimedia
// ---------------------------------------------------------------------------

function normalizeMatchTokens(value: string): string[] {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(
      (tok) =>
        tok.length > 0 &&
        !/^(edp|edt|extrait|parfum|eau|de|ml|oz|\d+ml|spray|vaporisateur|for|him|her|men|women|perfume|fragrance|bottle|the)$/.test(
          tok,
        ),
    );
}

function computeTokenSimilarity(queryText: string, candidateText: string): number {
  const queryTokens = normalizeMatchTokens(queryText);
  const candidateTokens = new Set(normalizeMatchTokens(candidateText));
  if (queryTokens.length === 0 || candidateTokens.size === 0) return 0;

  let hits = 0;
  for (const token of queryTokens) {
    if (candidateTokens.has(token)) hits += 1;
  }

  const recall = hits / queryTokens.length;
  const precision = hits / candidateTokens.size;
  if (recall === 0) return 0;
  return (2 * recall * precision) / (recall + precision);
}

function stripSimpleHtml(input: string): string {
  return input
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------------------------------------------------------------------------
// Polite Per-Host Rate-Limited HTTP Client
// ---------------------------------------------------------------------------

export class HostRateLimiter {
  private readonly nextAvailableByHost = new Map<string, number>();

  async waitForHost(url: string): Promise<void> {
    const host = normalizeHostname(url) ?? 'default';
    const now = Date.now();
    const nextAllowed = this.nextAvailableByHost.get(host) ?? 0;
    const waitMs = Math.max(0, nextAllowed - now);
    this.nextAvailableByHost.set(host, Math.max(now, nextAllowed) + HOST_MIN_INTERVAL_MS);
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
}

export type PoliteFetchOptions = {
  accept?: string;
  maxBytes?: number;
  fetchImpl?: typeof fetch;
};

async function readResponseBytesWithLimit(
  response: Response,
  maxBytes: number,
): Promise<Uint8Array | null> {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredBytes = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
      await response.body?.cancel().catch(() => {});
      return null;
    }
  }

  if (!response.body) {
    const arr = new Uint8Array(await response.arrayBuffer());
    return arr.byteLength <= maxBytes ? arr : null;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export async function politeFetch(
  url: string,
  limiter: HostRateLimiter,
  acceptOrOptions: string | PoliteFetchOptions = '*/*',
): Promise<Response | null> {
  const options: PoliteFetchOptions =
    typeof acceptOrOptions === 'string'
      ? { accept: acceptOrOptions }
      : acceptOrOptions;
  const accept = options.accept ?? '*/*';
  const maxBytes =
    options.maxBytes ??
    (accept.includes('image') ? MAX_IMAGE_RESPONSE_BYTES : MAX_JSON_RESPONSE_BYTES);
  const fetchFn = options.fetchImpl ?? fetch;

  let currentUrl = url;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      let parsed: URL;
      try {
        parsed = new URL(currentUrl);
      } catch {
        return null;
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return null;
      }
      if (isBlockedHost(currentUrl) || isPrivateOrLoopbackHost(currentUrl)) {
        return null;
      }

      await limiter.waitForHost(currentUrl);

      const response = await fetchFn(currentUrl, {
        headers: {
          'User-Agent': REQUEST_USER_AGENT,
          Accept: accept,
        },
        redirect: 'manual',
        signal: controller.signal,
      });

      if (
        response.status === 301 ||
        response.status === 302 ||
        response.status === 303 ||
        response.status === 307 ||
        response.status === 308
      ) {
        const location = response.headers.get('location');
        await response.body?.cancel().catch(() => {});
        if (!location || hop >= MAX_REDIRECTS) {
          return null;
        }
        try {
          currentUrl = new URL(location, currentUrl).toString();
        } catch {
          return null;
        }
        continue;
      }

      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        return null;
      }
      if (
        response.url &&
        (isBlockedHost(response.url) || isPrivateOrLoopbackHost(response.url))
      ) {
        await response.body?.cancel().catch(() => {});
        return null;
      }

      const bytes = await readResponseBytesWithLimit(response, maxBytes);
      if (!bytes) {
        return null;
      }

      const headers = new Headers(response.headers);
      headers.delete('content-encoding');
      headers.delete('content-length');
      return new Response(new Uint8Array(bytes), {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }

    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Adapter 2 — Official Brand Shopify & WooCommerce Storefronts
// ---------------------------------------------------------------------------

export type StorefrontProductRecord = {
  title: string;
  handle: string;
  productUrl: string;
  imageUrl: string;
};

export type StorefrontCache = Map<string, Promise<StorefrontProductRecord[]>>;

export function inferStorefrontPlatformFromUrl(
  rawUrl: string,
): 'shopify' | 'woocommerce' | 'auto' {
  try {
    const parsed = new URL(rawUrl.trim());
    if (/\/product\/[^/]+/i.test(parsed.pathname)) {
      return 'woocommerce';
    }
    if (/\/products\/[^/]+/i.test(parsed.pathname)) {
      return 'shopify';
    }
    return 'auto';
  } catch {
    return 'auto';
  }
}

export function normalizeProductUrlKey(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const port = parsed.port ? `:${parsed.port}` : '';
    const pathname = parsed.pathname.replace(/\/+$/, '').toLowerCase() || '/';
    return `${host}${port}${pathname}`;
  } catch {
    return null;
  }
}

function normalizeStorefrontImageUrl(raw: string | null | undefined, origin: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const resolved = trimmed.startsWith('//')
      ? `https:${trimmed}`
      : new URL(trimmed, origin).toString();
    if (isBlockedHost(resolved) || isPrivateOrLoopbackHost(resolved)) {
      return null;
    }
    return isAllowedDownloadImageUrl(resolved, 'official-storefront') ? resolved : null;
  } catch {
    return null;
  }
}

async function fetchShopifyProductDirectly(
  productUrl: string,
  limiter: HostRateLimiter,
  fetchImpl?: typeof fetch,
): Promise<string | null> {
  if (!isAllowedOfficialStorefrontUrl(productUrl)) return null;
  const parsed = new URL(productUrl);
  if (!/\/products\/[^/]+/i.test(parsed.pathname)) return null;

  const jsonUrl = `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}.json`;
  const res = await politeFetch(jsonUrl, limiter, {
    accept: 'application/json',
    maxBytes: MAX_JSON_RESPONSE_BYTES,
    fetchImpl,
  });
  if (!res) return null;

  try {
    const payload = (await res.json()) as {
      product?: { images?: Array<{ src?: string }>; image?: { src?: string } };
    };
    const rawImg = payload.product?.images?.[0]?.src ?? payload.product?.image?.src;
    return normalizeStorefrontImageUrl(rawImg, parsed.origin);
  } catch {
    return null;
  }
}

async function fetchShopifyStorefrontProducts(
  normalizedOrigin: string,
  limiter: HostRateLimiter,
  fetchImpl?: typeof fetch,
): Promise<StorefrontProductRecord[]> {
  const records: StorefrontProductRecord[] = [];
  for (let page = 1; page <= 4; page += 1) {
    const res = await politeFetch(
      `${normalizedOrigin}/products.json?limit=250&page=${page}`,
      limiter,
      {
        accept: 'application/json',
        maxBytes: MAX_JSON_RESPONSE_BYTES,
        fetchImpl,
      },
    );
    if (!res) break;
    try {
      const data = (await res.json()) as {
        products?: Array<{
          title?: string;
          handle?: string;
          images?: Array<{ src?: string }>;
        }>;
      };
      const list = data.products ?? [];
      if (list.length === 0) break;
      for (const p of list) {
        const img = normalizeStorefrontImageUrl(p.images?.[0]?.src, normalizedOrigin);
        if (!img || !p.title) continue;
        records.push({
          title: p.title,
          handle: p.handle ?? '',
          productUrl: `${normalizedOrigin}/products/${p.handle ?? ''}`,
          imageUrl: img,
        });
      }
      if (list.length < 250) break;
    } catch {
      break;
    }
  }
  return records;
}

async function fetchWooCommerceStorefrontProducts(
  normalizedOrigin: string,
  limiter: HostRateLimiter,
  fetchImpl?: typeof fetch,
): Promise<StorefrontProductRecord[]> {
  const records: StorefrontProductRecord[] = [];
  for (let page = 1; page <= 4; page += 1) {
    const res = await politeFetch(
      `${normalizedOrigin}/wp-json/wc/store/v1/products?per_page=100&page=${page}`,
      limiter,
      {
        accept: 'application/json',
        maxBytes: MAX_JSON_RESPONSE_BYTES,
        fetchImpl,
      },
    );
    if (!res) break;
    try {
      const list = (await res.json()) as Array<{
        name?: string;
        slug?: string;
        permalink?: string;
        images?: Array<{ src?: string }>;
      }>;
      if (!Array.isArray(list) || list.length === 0) break;
      for (const p of list) {
        const img = normalizeStorefrontImageUrl(p.images?.[0]?.src, normalizedOrigin);
        if (!img || !p.name) continue;
        records.push({
          title: p.name,
          handle: p.slug ?? '',
          productUrl: p.permalink ?? `${normalizedOrigin}/product/${p.slug ?? ''}`,
          imageUrl: img,
        });
      }
      if (list.length < 100) break;
    } catch {
      break;
    }
  }
  return records;
}

async function loadStorefrontProducts(
  origin: string,
  platform: 'shopify' | 'woocommerce' | 'auto',
  limiter: HostRateLimiter,
  cache: StorefrontCache,
  fetchImpl?: typeof fetch,
): Promise<StorefrontProductRecord[]> {
  if (!isAllowedOfficialStorefrontUrl(origin)) return [];
  const normalizedOrigin = new URL(origin).origin;
  const existing = cache.get(normalizedOrigin);
  if (existing) return existing;

  const loader = (async (): Promise<StorefrontProductRecord[]> => {
    if (platform === 'woocommerce') {
      const wooRecords = await fetchWooCommerceStorefrontProducts(
        normalizedOrigin,
        limiter,
        fetchImpl,
      );
      if (wooRecords.length > 0) return wooRecords;
      return fetchShopifyStorefrontProducts(normalizedOrigin, limiter, fetchImpl);
    }

    // For 'shopify' and 'auto': try Shopify first, then fall back to WooCommerce
    const shopifyRecords = await fetchShopifyStorefrontProducts(
      normalizedOrigin,
      limiter,
      fetchImpl,
    );
    if (shopifyRecords.length > 0) return shopifyRecords;

    return fetchWooCommerceStorefrontProducts(normalizedOrigin, limiter, fetchImpl);
  })();

  cache.set(normalizedOrigin, loader);
  return loader;
}

export type AdapterCandidate = {
  license: BottleManifestLicense;
  sourceUrl: string | null;
  imageUrl?: string;
  localFilePath?: string;
  attribution?: string | null;
};

export async function findOfficialStorefrontCandidate(
  fragrance: CatalogSeedFragrance,
  house: CatalogSeedHouse | undefined,
  limiter: HostRateLimiter,
  cache: StorefrontCache,
  fetchImpl?: typeof fetch,
): Promise<AdapterCandidate | null> {
  // 1. Try direct allowlisted Shopify product URLs from fragrance.sources first.
  for (const src of fragrance.sources) {
    if (!isAllowedOfficialStorefrontUrl(src)) continue;
    const directImg = await fetchShopifyProductDirectly(src, limiter, fetchImpl);
    if (directImg) {
      return {
        license: 'official-storefront',
        sourceUrl: src,
        imageUrl: directImg,
      };
    }
  }

  // 2. Collect candidate official storefront origins from curated map + allowlisted sources,
  // preserving platform inferred from fragrance.sources URLs (e.g. /product/ -> woocommerce).
  const origins: Array<{ origin: string; platform: 'shopify' | 'woocommerce' | 'auto' }> = [];
  const originIndexByKey = new Map<string, number>();

  const addOrigin = (
    rawUrl: string,
    platform: 'shopify' | 'woocommerce' | 'auto' = 'auto',
    preferExplicitPlatform = false,
  ) => {
    if (!isAllowedOfficialStorefrontUrl(rawUrl)) return;
    const origin = new URL(rawUrl).origin;
    const hostKey = normalizeHostname(origin) ?? origin;
    const existingIdx = originIndexByKey.get(hostKey);
    if (existingIdx !== undefined) {
      if (
        preferExplicitPlatform &&
        platform !== 'auto' &&
        origins[existingIdx].platform !== platform
      ) {
        origins[existingIdx] = { origin, platform };
      }
      return;
    }
    originIndexByKey.set(hostKey, origins.length);
    origins.push({ origin, platform });
  };

  const mapped = HOUSE_OFFICIAL_STOREFRONTS[fragrance.houseSlug];
  if (mapped) {
    addOrigin(mapped.origin, mapped.platform);
  }
  for (const src of fragrance.sources) {
    const inferred = inferStorefrontPlatformFromUrl(src);
    addOrigin(src, inferred, inferred !== 'auto');
  }
  for (const src of house?.sources ?? []) {
    addOrigin(src, inferStorefrontPlatformFromUrl(src));
  }

  const normalizedSourceUrlKeys = new Set<string>();
  for (const src of fragrance.sources) {
    if (!isAllowedOfficialStorefrontUrl(src)) continue;
    const key = normalizeProductUrlKey(src);
    if (key) normalizedSourceUrlKeys.add(key);
  }

  for (const store of origins) {
    const products = await loadStorefrontProducts(
      store.origin,
      store.platform,
      limiter,
      cache,
      fetchImpl,
    );
    if (products.length === 0) continue;

    // 2a. Direct productUrl match against fragrance.sources before fuzzy token matching.
    if (normalizedSourceUrlKeys.size > 0) {
      for (const product of products) {
        const productKey = normalizeProductUrlKey(product.productUrl);
        if (productKey && normalizedSourceUrlKeys.has(productKey)) {
          return {
            license: 'official-storefront',
            sourceUrl: product.productUrl,
            imageUrl: product.imageUrl,
          };
        }
      }
    }

    // 2b. Fallback to token similarity matching.
    let best: { record: StorefrontProductRecord; score: number } | null = null;
    for (const product of products) {
      const score = Math.max(
        computeTokenSimilarity(fragrance.name, product.title),
        computeTokenSimilarity(`${house?.name ?? ''} ${fragrance.name}`, product.title),
        computeTokenSimilarity(fragrance.slug.replace(/-/g, ' '), product.handle.replace(/-/g, ' ')),
      );
      if (score >= 0.65 && (!best || score > best.score)) {
        best = { record: product, score };
      }
    }

    if (best) {
      return {
        license: 'official-storefront',
        sourceUrl: best.record.productUrl,
        imageUrl: best.record.imageUrl,
      };
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Adapter 3 — Open Beauty Facts
// ---------------------------------------------------------------------------

export function hasOpenBeautyFactsBrandMatch(
  houseName: string,
  brands: string | undefined,
  productName: string | undefined,
): boolean {
  const houseTokens = normalizeMatchTokens(houseName);
  if (houseTokens.length === 0) return false;

  const candidateTokens = new Set([
    ...normalizeMatchTokens(brands ?? ''),
    ...normalizeMatchTokens(productName ?? ''),
  ]);
  if (candidateTokens.size === 0) return false;

  let hits = 0;
  for (const token of houseTokens) {
    if (candidateTokens.has(token)) hits += 1;
  }
  return hits > 0 && hits / houseTokens.length >= 0.5;
}

export function toOpenBeautyFactsFullResUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.hostname.endsWith('openbeautyfacts.org') &&
      /\.(\d+)\.(jpe?g|png|webp)$/i.test(parsed.pathname)
    ) {
      parsed.pathname = parsed.pathname.replace(/\.(\d+)\.(jpe?g|png|webp)$/i, '.full.$2');
      return parsed.toString();
    }
  } catch {
    // ignore malformed URL
  }
  return rawUrl;
}

export async function findOpenBeautyFactsCandidate(
  fragrance: CatalogSeedFragrance,
  house: CatalogSeedHouse | undefined,
  limiter: HostRateLimiter,
  fetchImpl?: typeof fetch,
): Promise<AdapterCandidate | null> {
  const houseName = house?.name ?? fragrance.houseSlug.replace(/-/g, ' ');
  const query = encodeURIComponent(`${houseName} ${fragrance.name}`);
  const searchUrl = `https://world.openbeautyfacts.org/cgi/search.pl?search_terms=${query}&search_simple=1&action=process&json=1&page_size=10`;
  const res = await politeFetch(searchUrl, limiter, {
    accept: 'application/json',
    maxBytes: MAX_JSON_RESPONSE_BYTES,
    fetchImpl,
  });
  if (!res) return null;

  try {
    const data = (await res.json()) as {
      products?: Array<{
        code?: string;
        product_name?: string;
        brands?: string;
        image_front_url?: string;
        image_url?: string;
      }>;
    };

    let best: { imageUrl: string; sourceUrl: string; score: number } | null = null;
    for (const product of data.products ?? []) {
      const rawImageUrl = product.image_front_url ?? product.image_url;
      if (!rawImageUrl) continue;
      const fullResUrl = toOpenBeautyFactsFullResUrl(rawImageUrl);
      if (!isAllowedDownloadImageUrl(fullResUrl, 'open-beauty-facts')) {
        continue;
      }

      if (!hasOpenBeautyFactsBrandMatch(houseName, product.brands, product.product_name)) {
        continue;
      }

      const candidateLabel = `${product.brands ?? ''} ${product.product_name ?? ''}`.trim();
      const nameScore = computeTokenSimilarity(fragrance.name, product.product_name ?? '');
      const fullScore = computeTokenSimilarity(`${houseName} ${fragrance.name}`, candidateLabel);
      const combined = Math.max(nameScore, fullScore);

      if (combined >= 0.7 && (!best || combined > best.score)) {
        best = {
          imageUrl: fullResUrl,
          sourceUrl: product.code
            ? `https://world.openbeautyfacts.org/product/${product.code}`
            : searchUrl,
          score: combined,
        };
      }
    }

    if (!best) return null;
    return {
      license: 'open-beauty-facts',
      sourceUrl: best.sourceUrl,
      imageUrl: best.imageUrl,
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Adapter 4 — Wikimedia Commons (strictly CC0 / CC-BY / CC-BY-SA / PD)
// ---------------------------------------------------------------------------

async function findWikimediaCommonsCandidate(
  fragrance: CatalogSeedFragrance,
  house: CatalogSeedHouse | undefined,
  limiter: HostRateLimiter,
): Promise<AdapterCandidate | null> {
  const houseName = house?.name ?? fragrance.houseSlug.replace(/-/g, ' ');
  const searchQuery = encodeURIComponent(`${houseName} ${fragrance.name} perfume bottle`);
  const apiUrl =
    `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=8` +
    `&gsrsearch=${searchQuery}&prop=imageinfo&iiprop=url|extmetadata|mime|size&format=json`;

  const res = await politeFetch(apiUrl, limiter, 'application/json');
  if (!res) return null;

  try {
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{
              url?: string;
              descriptionurl?: string;
              mime?: string;
              width?: number;
              height?: number;
              extmetadata?: {
                LicenseShortName?: { value?: string };
                Artist?: { value?: string };
              };
            }>;
          }
        >;
      };
    };

    const pages = Object.values(data.query?.pages ?? {});
    let best: {
      imageUrl: string;
      sourceUrl: string;
      attribution: string;
      score: number;
    } | null = null;

    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info?.url) continue;
      if (!info.mime || !/^image\/(png|jpeg|webp)$/i.test(info.mime)) continue;
      if (!isAllowedDownloadImageUrl(info.url, 'wikimedia-cc')) continue;

      const licenseShort = info.extmetadata?.LicenseShortName?.value ?? '';
      if (!isAllowedWikimediaLicense(licenseShort)) continue;

      const cleanTitle = (page.title ?? '').replace(/^File:/i, '').replace(/\.[^.]+$/, '');
      const score = computeTokenSimilarity(`${houseName} ${fragrance.name}`, cleanTitle);
      if (score < 0.55) continue;

      const artist = stripSimpleHtml(info.extmetadata?.Artist?.value ?? 'Wikimedia Commons');
      const attribution = `${licenseShort.trim()} — ${artist}`;

      if (!best || score > best.score) {
        best = {
          imageUrl: info.url,
          sourceUrl: info.descriptionurl ?? info.url,
          attribution,
          score,
        };
      }
    }

    if (!best) return null;
    return {
      license: 'wikimedia-cc',
      sourceUrl: best.sourceUrl,
      imageUrl: best.imageUrl,
      attribution: best.attribution,
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Image Extension Helper & File Routing
// ---------------------------------------------------------------------------

const STALE_IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.avif', '.tiff', '.gif'] as const;

export function removeSlugFiles(dir: string, slug: string): void {
  if (!fs.existsSync(dir)) return;
  for (const ext of STALE_IMAGE_EXTENSIONS) {
    const candidate = path.join(dir, `${slug}${ext}`);
    if (fs.existsSync(candidate)) {
      fs.rmSync(candidate, { force: true });
    }
  }
}

export async function prepareOpaqueImageOutput(
  buffer: Buffer,
  format: string,
): Promise<{ ext: 'jpg' | 'png' | 'webp'; buffer: Buffer }> {
  if (format === 'jpeg') return { ext: 'jpg', buffer };
  if (format === 'png') return { ext: 'png', buffer };
  if (format === 'webp') return { ext: 'webp', buffer };
  const pngBuffer = await sharp(buffer).png().toBuffer();
  return { ext: 'png', buffer: pngBuffer };
}

async function fetchCandidateBuffer(
  candidate: AdapterCandidate,
  limiter: HostRateLimiter,
): Promise<Buffer | null> {
  if (candidate.localFilePath) {
    return fs.readFileSync(candidate.localFilePath);
  }
  if (!candidate.imageUrl) return null;
  if (!isAllowedDownloadImageUrl(candidate.imageUrl, candidate.license)) {
    return null;
  }

  const res = await politeFetch(candidate.imageUrl, limiter, {
    accept: 'image/*',
    maxBytes: MAX_IMAGE_RESPONSE_BYTES,
  });
  if (!res) return null;
  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

// ---------------------------------------------------------------------------
// Main Resumable Runner
// ---------------------------------------------------------------------------

export async function runFetchBottlesCli(
  argv: readonly string[],
  repoRoot: string = process.cwd(),
): Promise<number> {
  const args = parseFetchBottlesArgs(argv);
  if (!args.ok) {
    console.error(`Error: ${args.error}`);
    console.error(
      'Usage: npm run catalog:fetch-bottles -- [--wave 1] [--tier <originTier>] [--top <N>] [--slug <slug>] [--dropin <dir>] [--concurrency <N>] [--force]',
    );
    return 1;
  }

  const seedPath = path.join(repoRoot, 'data', 'catalog-seed.json');
  const manifestPath = path.join(repoRoot, 'data', 'bottle-manifest.json');
  if (!fs.existsSync(seedPath)) {
    console.error(`Error: Catalog seed not found at ${seedPath}`);
    return 1;
  }
  if (!fs.existsSync(manifestPath)) {
    console.error(`Error: Bottle manifest not found at ${manifestPath}`);
    return 1;
  }

  const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8')) as CatalogSeedFile;
  const manifest = parseBottleManifestJson(fs.readFileSync(manifestPath, 'utf8'));

  const rawDir = path.join(repoRoot, DEFAULT_RAW_DIR);
  const readyDir = path.join(rawDir, 'ready');
  const needsCutoutDir = path.join(rawDir, 'needs-cutout');
  const originalsDir = path.join(rawDir, 'originals');
  const dropinDir = path.resolve(repoRoot, args.dropinDir);
  const statePath = path.join(rawDir, 'fetch-state.json');
  const zipPath = path.join(rawDir, 'needs-cutout.zip');

  fs.mkdirSync(readyDir, { recursive: true });
  fs.mkdirSync(needsCutoutDir, { recursive: true });
  fs.mkdirSync(originalsDir, { recursive: true });
  fs.mkdirSync(dropinDir, { recursive: true });

  const fetchState = loadFetchState(statePath);
  const targets = selectTargetFragrances(seed.fragrances, manifest, fetchState, {
    wave: args.wave,
    tier: args.tier,
    top: args.top,
    slugs: args.slugs,
    force: args.force,
  });

  const houseBySlug = new Map<string, CatalogSeedHouse>(
    seed.houses.map((h) => [h.slug, h]),
  );

  console.log(
    `Bottle fetcher: targeting ${targets.length} fragrance(s) (concurrency=${args.concurrency}, force=${args.force})`,
  );

  const limiter = new HostRateLimiter();
  const storefrontCache: StorefrontCache = new Map();

  const stats = {
    nativeAlpha: 0,
    pressKit: 0,
    needsCutout: 0,
    notFound: 0,
    rejectedHeuristics: 0,
    errors: 0,
  };

  let nextIdx = 0;
  let persistChain = Promise.resolve();

  const recordEntry = async (entry: FetchStateEntry) => {
    persistChain = persistChain.then(() => {
      fetchState.entries[entry.slug] = entry;
      fetchState.updatedAt = entry.fetchedAt;
      saveFetchState(statePath, fetchState);
    });
    await persistChain;
  };

  const processFragrance = async (fragrance: CatalogSeedFragrance) => {
    const house = houseBySlug.get(fragrance.houseSlug);
    const nowIso = new Date().toISOString();

    try {
      const adapterSteps: Array<() => Promise<AdapterCandidate | null>> = [
        async () => {
          const localFile = findPressKitFile(dropinDir, fragrance.slug);
          if (!localFile) return null;
          return {
            license: 'brand-press-kit',
            sourceUrl: null,
            localFilePath: localFile,
          };
        },
        () => findOfficialStorefrontCandidate(fragrance, house, limiter, storefrontCache),
        () => findOpenBeautyFactsCandidate(fragrance, house, limiter),
        () => findWikimediaCommonsCandidate(fragrance, house, limiter),
      ];

      let lastHeuristicRejection: string | null = null;
      let lastRejectedSourceUrl: string | null = null;
      let lastRejectedLicense: BottleManifestLicense | null = null;

      for (const runAdapter of adapterSteps) {
        const candidate = await runAdapter();
        if (!candidate) continue;

        const buffer = await fetchCandidateBuffer(candidate, limiter);
        if (!buffer) continue;

        const triage = await triageBottleImageBuffer(buffer);
        if (!triage.ok) {
          lastHeuristicRejection = triage.message;
          lastRejectedSourceUrl = candidate.sourceUrl;
          lastRejectedLicense = candidate.license;
          continue;
        }

        if (triage.triageBucket === 'native-alpha') {
          const pngOut =
            triage.format === 'png'
              ? buffer
              : await sharp(buffer).png().toBuffer();
          removeSlugFiles(needsCutoutDir, fragrance.slug);
          removeSlugFiles(readyDir, fragrance.slug);
          fs.writeFileSync(path.join(readyDir, `${fragrance.slug}.png`), pngOut);

          const bucket: TriageBucket =
            candidate.license === 'brand-press-kit' ? 'press-kit' : 'native-alpha';
          if (bucket === 'press-kit') {
            stats.pressKit += 1;
          } else {
            stats.nativeAlpha += 1;
          }

          await recordEntry({
            slug: fragrance.slug,
            status: 'fetched',
            sourceUrl: candidate.sourceUrl,
            license: candidate.license,
            triageBucket: bucket,
            attribution: candidate.attribution ?? null,
            error: null,
            fetchedAt: nowIso,
          });
          return;
        }

        // Opaque image -> transcode non-jpeg/png/webp (e.g. avif/tiff/gif) to PNG,
        // remove any stale files for this slug, then write to needs-cutout + originals.
        const opaqueOut = await prepareOpaqueImageOutput(buffer, triage.format);
        removeSlugFiles(readyDir, fragrance.slug);
        removeSlugFiles(needsCutoutDir, fragrance.slug);
        removeSlugFiles(originalsDir, fragrance.slug);
        fs.writeFileSync(
          path.join(needsCutoutDir, `${fragrance.slug}.${opaqueOut.ext}`),
          opaqueOut.buffer,
        );
        fs.writeFileSync(
          path.join(originalsDir, `${fragrance.slug}.${opaqueOut.ext}`),
          opaqueOut.buffer,
        );
        stats.needsCutout += 1;

        await recordEntry({
          slug: fragrance.slug,
          status: 'fetched',
          sourceUrl: candidate.sourceUrl,
          license: candidate.license,
          triageBucket: 'needs-cutout',
          attribution: candidate.attribution ?? null,
          error: null,
          fetchedAt: nowIso,
        });
        return;
      }

      if (lastHeuristicRejection) {
        stats.rejectedHeuristics += 1;
        await recordEntry({
          slug: fragrance.slug,
          status: 'rejected-heuristics',
          sourceUrl: lastRejectedSourceUrl,
          license: lastRejectedLicense,
          triageBucket: null,
          attribution: null,
          error: lastHeuristicRejection,
          fetchedAt: nowIso,
        });
        return;
      }

      stats.notFound += 1;
      await recordEntry({
        slug: fragrance.slug,
        status: 'not-found',
        sourceUrl: null,
        license: null,
        triageBucket: null,
        attribution: null,
        error: null,
        fetchedAt: nowIso,
      });
    } catch (err) {
      stats.errors += 1;
      await recordEntry({
        slug: fragrance.slug,
        status: 'error',
        sourceUrl: null,
        license: null,
        triageBucket: null,
        attribution: null,
        error: err instanceof Error ? err.message : String(err),
        fetchedAt: nowIso,
      });
    }
  };

  const workerCount = Math.min(args.concurrency, Math.max(1, targets.length));
  const workers = Array.from({ length: workerCount }, async () => {
    while (nextIdx < targets.length) {
      const idx = nextIdx;
      nextIdx += 1;
      await processFragrance(targets[idx]);
    }
  });

  await Promise.all(workers);
  await persistChain;

  const zipSummary = bundleNeedsCutoutZip(needsCutoutDir, zipPath);
  const fetchedTotal = stats.pressKit + stats.nativeAlpha + stats.needsCutout;

  console.log(
    `Bottle fetch summary: targeted=${targets.length}, fetched=${fetchedTotal} ` +
      `(press-kit=${stats.pressKit}, native-alpha=${stats.nativeAlpha}, needs-cutout=${stats.needsCutout}), ` +
      `not-found=${stats.notFound}, rejected-heuristics=${stats.rejectedHeuristics}, errors=${stats.errors}`,
  );
  console.log(
    `Cutout bundle: ${zipSummary.fileCount} file(s) in ${DEFAULT_RAW_DIR}/needs-cutout.zip (${(zipSummary.bytes / (1024 * 1024)).toFixed(2)} MB)`,
  );

  return 0;
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isDirectExecution =
  entryPath === path.resolve(process.cwd(), 'scripts', 'catalog', 'fetch-bottles.ts');

if (isDirectExecution) {
  runFetchBottlesCli(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      console.error('Bottle fetcher failed:', err);
      process.exit(1);
    },
  );
}
