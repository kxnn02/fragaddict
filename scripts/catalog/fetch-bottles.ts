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
  imageUrl: z.string().nullable().optional(),
  candidateUrls: z.array(z.string()).optional(),
  rejectedUrls: z.array(z.string()).optional(),
  license: z.enum(BOTTLE_MANIFEST_LICENSES).nullable(),
  triageBucket: z.enum(TRIAGE_BUCKETS).nullable(),
  attribution: z.string().nullable().optional(),
  error: z.string().nullable().optional(),
  fetchedAt: z.iso.datetime({ offset: true }),
});
export type FetchStateEntry = z.infer<typeof FetchStateEntrySchema>;

export const QaDecisionEntrySchema = z.object({
  status: z.string(),
  framing: z.string().optional(),
  reason: z.string().optional(),
  selectedCandidateUrl: z.string().nullable().optional(),
});
export type QaDecisionEntry = z.infer<typeof QaDecisionEntrySchema>;

export const QaDecisionsFileSchema = z.object({
  decisions: z.record(z.string().min(1), QaDecisionEntrySchema).default({}),
  manualUrls: z.record(z.string().min(1), z.string()).optional(),
});
export type QaDecisionsFile = z.infer<typeof QaDecisionsFileSchema>;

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
export const DEFAULT_QA_DECISIONS_PATH = 'data/raw-bottles/qa-decisions.json';
export const DEFAULT_CONCURRENCY = 4;
export const MAX_CONCURRENCY = 16;
export const MAX_CANDIDATE_URLS = 5;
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
 * Authorized PH luxury fragrance stockists permitted for rights-safe bottle sourcing.
 */
export const AUTHORIZED_STOCKIST_HOSTS: ReadonlySet<string> = new Set([
  'artofscent.com',
  'rustans.com',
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
  'wikidata.org',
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
    return (
      hostMatchesSet(host, OFFICIAL_STOREFRONT_HOSTS) ||
      hostMatchesSet(host, AUTHORIZED_STOCKIST_HOSTS)
    );
  } catch {
    return false;
  }
}

export function isValidManualBottleUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (isPrivateOrLoopbackHost(parsed.toString())) {
      return false;
    }
    if (isBlockedHost(parsed.toString())) {
      return false;
    }
    return true;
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
        hostMatchesSet(host, AUTHORIZED_STOCKIST_HOSTS) ||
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
      fromQa?: string;
      retryRejected: boolean;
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
  let fromQa: string | undefined;
  let retryRejected = false;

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
    } else if (arg === '--from-qa') {
      const maybePath = requireValue(arg, i);
      if (maybePath) {
        fromQa = maybePath;
        i += 1;
      } else {
        fromQa = DEFAULT_QA_DECISIONS_PATH;
      }
    } else if (arg === '--retry-rejected') {
      retryRejected = true;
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
    fromQa,
    retryRejected,
  };
}

export function loadQaDecisions(qaFilePath: string): QaDecisionsFile {
  const raw = fs.readFileSync(qaFilePath, 'utf8');
  const parsed: unknown = JSON.parse(raw);
  return QaDecisionsFileSchema.parse(parsed);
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
  vendor?: string;
  productUrl: string;
  imageUrl: string;
  imageUrls: string[];
};

export type StorefrontCache = Map<string, Promise<StorefrontProductRecord[]>>;

function collectUniqueUrls(
  urls: readonly (string | null | undefined)[],
  limit: number = MAX_CANDIDATE_URLS,
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const url of urls) {
    if (!url) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    result.push(url);
    if (result.length >= limit) break;
  }
  return result;
}

function firstUnrejectedUrl(
  urls: readonly string[],
  rejectedUrls?: ReadonlySet<string>,
): string | null {
  for (const url of urls) {
    if (!rejectedUrls || !rejectedUrls.has(url)) {
      return url;
    }
  }
  return null;
}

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
): Promise<{ imageUrl: string; imageUrls: string[] } | null> {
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
    const rawImages = [
      ...(payload.product?.images ?? []).map((img) => img.src),
      payload.product?.image?.src,
    ];
    const imageUrls = collectUniqueUrls(
      rawImages.map((src) => normalizeStorefrontImageUrl(src, parsed.origin)),
      MAX_CANDIDATE_URLS,
    );
    if (imageUrls.length === 0) return null;
    return { imageUrl: imageUrls[0], imageUrls };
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
          vendor?: string;
          images?: Array<{ src?: string }>;
        }>;
      };
      const list = data.products ?? [];
      if (list.length === 0) break;
      for (const p of list) {
        const imageUrls = collectUniqueUrls(
          (p.images ?? []).map((img) => normalizeStorefrontImageUrl(img.src, normalizedOrigin)),
          MAX_CANDIDATE_URLS,
        );
        if (imageUrls.length === 0 || !p.title) continue;
        records.push({
          title: p.title,
          handle: p.handle ?? '',
          vendor: p.vendor ?? '',
          productUrl: `${normalizedOrigin}/products/${p.handle ?? ''}`,
          imageUrl: imageUrls[0],
          imageUrls,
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
        const imageUrls = collectUniqueUrls(
          (p.images ?? []).map((img) => normalizeStorefrontImageUrl(img.src, normalizedOrigin)),
          MAX_CANDIDATE_URLS,
        );
        if (imageUrls.length === 0 || !p.name) continue;
        records.push({
          title: p.name,
          handle: p.slug ?? '',
          productUrl: p.permalink ?? `${normalizedOrigin}/product/${p.slug ?? ''}`,
          imageUrl: imageUrls[0],
          imageUrls,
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
  candidateUrls?: string[];
  localFilePath?: string;
  attribution?: string | null;
};

export async function findOfficialStorefrontCandidate(
  fragrance: CatalogSeedFragrance,
  house: CatalogSeedHouse | undefined,
  limiter: HostRateLimiter,
  cache: StorefrontCache,
  fetchImpl?: typeof fetch,
  rejectedUrls?: ReadonlySet<string>,
): Promise<AdapterCandidate | null> {
  // 1. Try direct allowlisted Shopify product URLs from fragrance.sources first.
  for (const src of fragrance.sources) {
    if (!isAllowedOfficialStorefrontUrl(src)) continue;
    const direct = await fetchShopifyProductDirectly(src, limiter, fetchImpl);
    if (direct) {
      const chosen = firstUnrejectedUrl(direct.imageUrls, rejectedUrls);
      if (chosen) {
        return {
          license: 'official-storefront',
          sourceUrl: src,
          imageUrl: chosen,
          candidateUrls: direct.imageUrls,
        };
      }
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
          const chosen = firstUnrejectedUrl(product.imageUrls, rejectedUrls);
          if (chosen) {
            return {
              license: 'official-storefront',
              sourceUrl: product.productUrl,
              imageUrl: chosen,
              candidateUrls: product.imageUrls,
            };
          }
        }
      }
    }

    // 2b. Fallback to token similarity matching.
    let best: { record: StorefrontProductRecord; chosenUrl: string; score: number } | null = null;
    for (const product of products) {
      const chosenUrl = firstUnrejectedUrl(product.imageUrls, rejectedUrls);
      if (!chosenUrl) continue;
      const score = Math.max(
        computeTokenSimilarity(fragrance.name, product.title),
        computeTokenSimilarity(`${house?.name ?? ''} ${fragrance.name}`, product.title),
        computeTokenSimilarity(fragrance.slug.replace(/-/g, ' '), product.handle.replace(/-/g, ' ')),
      );
      if (score >= 0.65 && (!best || score > best.score)) {
        best = { record: product, chosenUrl, score };
      }
    }

    if (best) {
      return {
        license: 'official-storefront',
        sourceUrl: best.record.productUrl,
        imageUrl: best.chosenUrl,
        candidateUrls: best.record.imageUrls,
      };
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Adapter 2b — Authorized PH Luxury Stockists (Art of Scent, Rustan's)
// ---------------------------------------------------------------------------

const ART_OF_SCENT_ORIGIN = 'https://artofscent.com';
const RUSTANS_ORIGIN = 'https://rustans.com';

function extractShopifyHandleFromUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  const match = /\/products\/([^/?#]+)/i.exec(rawUrl);
  return match ? match[1] : null;
}

export async function findAuthorizedStockistCandidate(
  fragrance: CatalogSeedFragrance,
  house: CatalogSeedHouse | undefined,
  limiter: HostRateLimiter,
  cache: StorefrontCache,
  fetchImpl?: typeof fetch,
  rejectedUrls?: ReadonlySet<string>,
): Promise<AdapterCandidate | null> {
  const houseName = house?.name ?? fragrance.houseSlug.replace(/-/g, ' ');

  // 1. Art of Scent (perfume-only Shopify store -> /products.json cached across fragrances)
  const aosProducts = await loadStorefrontProducts(
    ART_OF_SCENT_ORIGIN,
    'shopify',
    limiter,
    cache,
    fetchImpl,
  );
  let bestAos: { record: StorefrontProductRecord; chosenUrl: string; score: number } | null = null;
  for (const product of aosProducts) {
    if (!hasOpenBeautyFactsBrandMatch(houseName, product.vendor, product.title)) {
      continue;
    }
    const chosenUrl = firstUnrejectedUrl(product.imageUrls, rejectedUrls);
    if (!chosenUrl) continue;

    const nameScore = computeTokenSimilarity(fragrance.name, product.title);
    const fullScore = computeTokenSimilarity(
      `${houseName} ${fragrance.name}`,
      `${product.vendor ?? ''} ${product.title}`.trim(),
    );
    const score = Math.max(nameScore, fullScore);
    if (nameScore > 0 && score >= 0.65 && (!bestAos || score > bestAos.score)) {
      bestAos = { record: product, chosenUrl, score };
    }
  }

  if (bestAos) {
    return {
      license: 'official-storefront',
      sourceUrl: bestAos.record.productUrl,
      imageUrl: bestAos.chosenUrl,
      candidateUrls: bestAos.record.imageUrls,
    };
  }

  // 2. Rustan's (full department store -> Shopify predictive search + /products/<handle>.json gallery)
  const suggestQuery = encodeURIComponent(`${houseName} ${fragrance.name}`);
  const suggestUrl = `${RUSTANS_ORIGIN}/search/suggest.json?q=${suggestQuery}&resources[type]=product&resources[limit]=8`;
  const suggestRes = await politeFetch(suggestUrl, limiter, {
    accept: 'application/json',
    maxBytes: MAX_JSON_RESPONSE_BYTES,
    fetchImpl,
  });
  if (!suggestRes) return null;

  try {
    const payload = (await suggestRes.json()) as {
      resources?: {
        results?: {
          products?: Array<{
            title?: string;
            handle?: string;
            url?: string;
            vendor?: string;
            image?: string;
            featured_image?: { url?: string };
          }>;
        };
      };
    };

    const candidates = payload.resources?.results?.products ?? [];
    const ranked: Array<{
      product: (typeof candidates)[number];
      handle: string | null;
      productUrl: string;
      score: number;
    }> = [];

    for (const p of candidates) {
      if (!p.title) continue;
      if (!hasOpenBeautyFactsBrandMatch(houseName, p.vendor, p.title)) {
        continue;
      }
      const nameScore = computeTokenSimilarity(fragrance.name, p.title);
      const fullScore = computeTokenSimilarity(
        `${houseName} ${fragrance.name}`,
        `${p.vendor ?? ''} ${p.title}`.trim(),
      );
      const score = Math.max(nameScore, fullScore);
      if (nameScore > 0 && score >= 0.65) {
        const handle = p.handle ?? extractShopifyHandleFromUrl(p.url);
        const productUrl = handle
          ? `${RUSTANS_ORIGIN}/products/${handle}`
          : p.url
            ? new URL(p.url, RUSTANS_ORIGIN).toString()
            : RUSTANS_ORIGIN;
        ranked.push({ product: p, handle, productUrl, score });
      }
    }

    ranked.sort((a, b) => b.score - a.score);

    for (const match of ranked) {
      let galleryUrls: string[] = [];
      if (match.handle) {
        const direct = await fetchShopifyProductDirectly(
          `${RUSTANS_ORIGIN}/products/${match.handle}`,
          limiter,
          fetchImpl,
        );
        if (direct) {
          galleryUrls = direct.imageUrls;
        }
      }

      if (galleryUrls.length === 0) {
        const fallbackImg = normalizeStorefrontImageUrl(
          match.product.featured_image?.url ?? match.product.image,
          RUSTANS_ORIGIN,
        );
        if (fallbackImg) {
          galleryUrls = [fallbackImg];
        }
      }

      const chosenUrl = firstUnrejectedUrl(galleryUrls, rejectedUrls);
      if (chosenUrl) {
        return {
          license: 'official-storefront',
          sourceUrl: match.productUrl,
          imageUrl: chosenUrl,
          candidateUrls: galleryUrls,
        };
      }
    }
  } catch {
    return null;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Adapter 3 — Open Beauty Facts
// ---------------------------------------------------------------------------

const CONCENTRATION_SUFFIX_RE =
  /(?:[\s,-]+(?:\((?:eau\s+de\s+parfum|eau\s+de\s+toilette|extrait\s+de\s+parfum|eau\s+de\s+cologne|eau\s+fra[iî]che|parfum|edp|edt|extrait|cologne)\)|(?:eau\s+de\s+parfum|eau\s+de\s+toilette|extrait\s+de\s+parfum|eau\s+de\s+cologne|eau\s+fra[iî]che|parfum|edp|edt|extrait|cologne)))+\s*$/i;

export function stripConcentrationSuffix(name: string): string {
  const trimmed = name.trim();
  const stripped = trimmed.replace(CONCENTRATION_SUFFIX_RE, '').trim();
  return stripped.length > 0 ? stripped : trimmed;
}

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

async function searchOpenBeautyFactsOnce(
  houseName: string,
  fragranceName: string,
  limiter: HostRateLimiter,
  fetchImpl?: typeof fetch,
  rejectedUrls?: ReadonlySet<string>,
): Promise<AdapterCandidate | null> {
  const query = encodeURIComponent(`${houseName} ${fragranceName}`);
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

    const matched: Array<{ imageUrl: string; sourceUrl: string; score: number }> = [];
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
      const nameScore = computeTokenSimilarity(fragranceName, product.product_name ?? '');
      const fullScore = computeTokenSimilarity(`${houseName} ${fragranceName}`, candidateLabel);
      const combined = Math.max(nameScore, fullScore);

      if (combined >= 0.7) {
        matched.push({
          imageUrl: fullResUrl,
          sourceUrl: product.code
            ? `https://world.openbeautyfacts.org/product/${product.code}`
            : searchUrl,
          score: combined,
        });
      }
    }

    if (matched.length === 0) return null;
    matched.sort((a, b) => b.score - a.score);

    const candidateUrls = collectUniqueUrls(
      matched.map((m) => m.imageUrl),
      MAX_CANDIDATE_URLS,
    );
    const best = matched.find((m) => !rejectedUrls || !rejectedUrls.has(m.imageUrl));
    if (!best) return null;

    return {
      license: 'open-beauty-facts',
      sourceUrl: best.sourceUrl,
      imageUrl: best.imageUrl,
      candidateUrls,
    };
  } catch {
    return null;
  }
}

export async function findOpenBeautyFactsCandidate(
  fragrance: CatalogSeedFragrance,
  house: CatalogSeedHouse | undefined,
  limiter: HostRateLimiter,
  fetchImpl?: typeof fetch,
  rejectedUrls?: ReadonlySet<string>,
): Promise<AdapterCandidate | null> {
  const houseName = house?.name ?? fragrance.houseSlug.replace(/-/g, ' ');
  const fullMatch = await searchOpenBeautyFactsOnce(
    houseName,
    fragrance.name,
    limiter,
    fetchImpl,
    rejectedUrls,
  );
  if (fullMatch) return fullMatch;

  const shortName = stripConcentrationSuffix(fragrance.name);
  if (shortName.toLowerCase() !== fragrance.name.trim().toLowerCase()) {
    return searchOpenBeautyFactsOnce(houseName, shortName, limiter, fetchImpl, rejectedUrls);
  }

  return null;
}

// ---------------------------------------------------------------------------
// Adapter 4 — Wikimedia Commons & Wikidata P18 (strictly CC0 / CC-BY / CC-BY-SA / PD)
// ---------------------------------------------------------------------------

type WikimediaCommonsPagesResponse = {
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

export async function findWikidataP18Candidate(
  fragrance: CatalogSeedFragrance,
  house: CatalogSeedHouse | undefined,
  limiter: HostRateLimiter,
  fetchImpl?: typeof fetch,
  rejectedUrls?: ReadonlySet<string>,
): Promise<AdapterCandidate | null> {
  const houseName = house?.name ?? fragrance.houseSlug.replace(/-/g, ' ');
  const searchQuery = encodeURIComponent(`${houseName} ${fragrance.name}`);
  const searchUrl =
    `https://www.wikidata.org/w/api.php?action=wbsearchentities` +
    `&search=${searchQuery}&language=en&limit=5&format=json`;

  const searchRes = await politeFetch(searchUrl, limiter, {
    accept: 'application/json',
    maxBytes: MAX_JSON_RESPONSE_BYTES,
    fetchImpl,
  });
  if (!searchRes) return null;

  const entityIds: string[] = [];
  try {
    const searchData = (await searchRes.json()) as {
      search?: Array<{ id?: string; label?: string; description?: string }>;
    };
    const items = searchData.search ?? [];
    for (const item of items) {
      if (!item.id) continue;
      const label = item.label ?? '';
      const description = item.description ?? '';
      const combined = `${label} ${description}`.trim();
      if (!hasOpenBeautyFactsBrandMatch(houseName, description, label)) {
        continue;
      }
      const nameScore = computeTokenSimilarity(fragrance.name, label);
      const fullScore = computeTokenSimilarity(`${houseName} ${fragrance.name}`, combined);
      if (nameScore >= 0.5 || fullScore >= 0.45) {
        entityIds.push(item.id);
      }
      if (entityIds.length >= 3) break;
    }
  } catch {
    return null;
  }

  if (entityIds.length === 0) return null;

  const entitiesUrl =
    `https://www.wikidata.org/w/api.php?action=wbgetentities` +
    `&ids=${encodeURIComponent(entityIds.join('|'))}&props=claims&format=json`;
  const entitiesRes = await politeFetch(entitiesUrl, limiter, {
    accept: 'application/json',
    maxBytes: MAX_JSON_RESPONSE_BYTES,
    fetchImpl,
  });
  if (!entitiesRes) return null;

  const p18FileNames: string[] = [];
  try {
    const entitiesData = (await entitiesRes.json()) as {
      entities?: Record<
        string,
        {
          claims?: {
            P18?: Array<{
              mainsnak?: {
                datavalue?: {
                  value?: unknown;
                };
              };
            }>;
          };
        }
      >;
    };
    for (const id of entityIds) {
      const claims = entitiesData.entities?.[id]?.claims?.P18 ?? [];
      for (const claim of claims) {
        const val = claim.mainsnak?.datavalue?.value;
        if (typeof val === 'string' && val.trim().length > 0) {
          const normalizedTitle = val.trim().startsWith('File:')
            ? val.trim()
            : `File:${val.trim()}`;
          if (!p18FileNames.includes(normalizedTitle)) {
            p18FileNames.push(normalizedTitle);
          }
        }
      }
    }
  } catch {
    return null;
  }

  if (p18FileNames.length === 0) return null;

  const commonsUrl =
    `https://commons.wikimedia.org/w/api.php?action=query` +
    `&titles=${encodeURIComponent(p18FileNames.slice(0, MAX_CANDIDATE_URLS).join('|'))}` +
    `&prop=imageinfo&iiprop=url|extmetadata|mime|size&format=json`;
  const commonsRes = await politeFetch(commonsUrl, limiter, {
    accept: 'application/json',
    maxBytes: MAX_JSON_RESPONSE_BYTES,
    fetchImpl,
  });
  if (!commonsRes) return null;

  try {
    const data = (await commonsRes.json()) as WikimediaCommonsPagesResponse;
    const pages = Object.values(data.query?.pages ?? {});
    const valid: Array<{ imageUrl: string; sourceUrl: string; attribution: string }> = [];

    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info?.url) continue;
      if (!info.mime || !/^image\/(png|jpeg|webp)$/i.test(info.mime)) continue;
      if (!isAllowedDownloadImageUrl(info.url, 'wikimedia-cc')) continue;

      const licenseShort = info.extmetadata?.LicenseShortName?.value ?? '';
      if (!isAllowedWikimediaLicense(licenseShort)) continue;

      const artist = stripSimpleHtml(info.extmetadata?.Artist?.value ?? 'Wikimedia Commons');
      valid.push({
        imageUrl: info.url,
        sourceUrl: info.descriptionurl ?? info.url,
        attribution: `${licenseShort.trim()} — ${artist}`,
      });
    }

    if (valid.length === 0) return null;
    const candidateUrls = collectUniqueUrls(
      valid.map((v) => v.imageUrl),
      MAX_CANDIDATE_URLS,
    );
    const chosen = valid.find((v) => !rejectedUrls || !rejectedUrls.has(v.imageUrl));
    if (!chosen) return null;

    return {
      license: 'wikimedia-cc',
      sourceUrl: chosen.sourceUrl,
      imageUrl: chosen.imageUrl,
      candidateUrls,
      attribution: chosen.attribution,
    };
  } catch {
    return null;
  }
}

export async function findWikimediaCommonsCandidate(
  fragrance: CatalogSeedFragrance,
  house: CatalogSeedHouse | undefined,
  limiter: HostRateLimiter,
  fetchImpl?: typeof fetch,
  rejectedUrls?: ReadonlySet<string>,
): Promise<AdapterCandidate | null> {
  const houseName = house?.name ?? fragrance.houseSlug.replace(/-/g, ' ');
  const searchQuery = encodeURIComponent(`${houseName} ${fragrance.name} perfume bottle`);
  const apiUrl =
    `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=8` +
    `&gsrsearch=${searchQuery}&prop=imageinfo&iiprop=url|extmetadata|mime|size&format=json`;

  const res = await politeFetch(apiUrl, limiter, {
    accept: 'application/json',
    maxBytes: MAX_JSON_RESPONSE_BYTES,
    fetchImpl,
  });

  if (res) {
    try {
      const data = (await res.json()) as WikimediaCommonsPagesResponse;
      const pages = Object.values(data.query?.pages ?? {});
      const matched: Array<{
        imageUrl: string;
        sourceUrl: string;
        attribution: string;
        score: number;
      }> = [];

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
        matched.push({
          imageUrl: info.url,
          sourceUrl: info.descriptionurl ?? info.url,
          attribution: `${licenseShort.trim()} — ${artist}`,
          score,
        });
      }

      if (matched.length > 0) {
        matched.sort((a, b) => b.score - a.score);
        const candidateUrls = collectUniqueUrls(
          matched.map((m) => m.imageUrl),
          MAX_CANDIDATE_URLS,
        );
        const best = matched.find((m) => !rejectedUrls || !rejectedUrls.has(m.imageUrl));
        if (best) {
          return {
            license: 'wikimedia-cc',
            sourceUrl: best.sourceUrl,
            imageUrl: best.imageUrl,
            candidateUrls,
            attribution: best.attribution,
          };
        }
      }
    } catch {
      // fall through to Wikidata P18
    }
  }

  return findWikidataP18Candidate(fragrance, house, limiter, fetchImpl, rejectedUrls);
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
  fetchImpl?: typeof fetch,
  allowValidatedPublicUrl = false,
): Promise<Buffer | null> {
  if (candidate.localFilePath) {
    return fs.readFileSync(candidate.localFilePath);
  }
  if (!candidate.imageUrl) return null;
  if (allowValidatedPublicUrl) {
    if (!isValidManualBottleUrl(candidate.imageUrl)) {
      return null;
    }
  } else if (!isAllowedDownloadImageUrl(candidate.imageUrl, candidate.license)) {
    return null;
  }

  const res = await politeFetch(candidate.imageUrl, limiter, {
    accept: 'image/*',
    maxBytes: MAX_IMAGE_RESPONSE_BYTES,
    fetchImpl,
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
  fetchImpl?: typeof fetch,
): Promise<number> {
  const args = parseFetchBottlesArgs(argv);
  if (!args.ok) {
    console.error(`Error: ${args.error}`);
    console.error(
      'Usage: npm run catalog:fetch-bottles -- [--wave 1] [--tier <originTier>] [--top <N>] [--slug <slug>] [--dropin <dir>] [--concurrency <N>] [--force] [--from-qa [path]] [--retry-rejected]',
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

  const isQaMode = Boolean(args.fromQa || args.retryRejected);
  let qaDecisions: QaDecisionsFile | null = null;
  let targets: CatalogSeedFragrance[];

  if (isQaMode) {
    const qaPath = path.resolve(repoRoot, args.fromQa ?? DEFAULT_QA_DECISIONS_PATH);
    if (!fs.existsSync(qaPath)) {
      console.error(`Error: QA decisions file not found at ${qaPath}`);
      return 1;
    }
    qaDecisions = loadQaDecisions(qaPath);

    // Pre-pass: record previous imageUrl into rejectedUrls for all wrong-photo decisions.
    let stateMutated = false;
    for (const [slug, decision] of Object.entries(qaDecisions.decisions)) {
      if (decision.reason === 'wrong-photo') {
        const existing = fetchState.entries[slug];
        if (existing?.imageUrl) {
          const prevRejected = existing.rejectedUrls ?? [];
          if (!prevRejected.includes(existing.imageUrl)) {
            existing.rejectedUrls = [...prevRejected, existing.imageUrl];
            stateMutated = true;
          }
        }
      }
    }
    if (stateMutated) {
      fetchState.updatedAt = new Date().toISOString();
      saveFetchState(statePath, fetchState);
    }

    const qaTargetSlugs = new Set<string>();
    for (const [slug, manualUrl] of Object.entries(qaDecisions.manualUrls ?? {})) {
      if (manualUrl.trim().length > 0) {
        qaTargetSlugs.add(slug);
      }
    }
    for (const [slug, decision] of Object.entries(qaDecisions.decisions)) {
      const currentImageUrl = fetchState.entries[slug]?.imageUrl ?? null;
      const selectedCandidateUrl = decision.selectedCandidateUrl?.trim() ?? '';
      if (selectedCandidateUrl && selectedCandidateUrl !== currentImageUrl) {
        qaTargetSlugs.add(slug);
      } else if (decision.reason === 'wrong-photo') {
        qaTargetSlugs.add(slug);
      } else if (args.retryRejected && decision.status === 'rejected') {
        qaTargetSlugs.add(slug);
      }
    }

    const requestedSlugs = args.slugs.length > 0 ? new Set(args.slugs) : null;
    const excludedSet = new Set(manifest.excludedSlugs);
    const filteredQa = seed.fragrances.filter((f) => {
      if (!qaTargetSlugs.has(f.slug)) return false;
      if (requestedSlugs && !requestedSlugs.has(f.slug)) return false;
      if (excludedSet.has(f.slug)) return false;
      if (args.tier && f.originTier !== args.tier) return false;
      return true;
    });

    targets = args.top !== undefined ? filteredQa.slice(0, args.top) : filteredQa;
  } else {
    targets = selectTargetFragrances(seed.fragrances, manifest, fetchState, {
      wave: args.wave,
      tier: args.tier,
      top: args.top,
      slugs: args.slugs,
      force: args.force,
    });
  }

  const houseBySlug = new Map<string, CatalogSeedHouse>(
    seed.houses.map((h) => [h.slug, h]),
  );

  console.log(
    `Bottle fetcher: targeting ${targets.length} fragrance(s) (concurrency=${args.concurrency}, force=${args.force || isQaMode}${isQaMode ? ', mode=from-qa' : ''})`,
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

  const routeAndSaveBuffer = async (
    slug: string,
    buffer: Buffer,
    meta: {
      license: BottleManifestLicense;
      sourceUrl: string | null;
      imageUrl: string | null;
      candidateUrls?: string[];
      rejectedUrls?: string[];
      attribution?: string | null;
    },
    nowIso: string,
  ): Promise<
    | { ok: true }
    | { ok: false; message: string }
  > => {
    const triage = await triageBottleImageBuffer(buffer);
    if (!triage.ok) {
      return { ok: false, message: triage.message };
    }

    const candidateUrls =
      meta.candidateUrls && meta.candidateUrls.length > 0
        ? collectUniqueUrls(meta.candidateUrls, MAX_CANDIDATE_URLS)
        : meta.imageUrl
          ? [meta.imageUrl]
          : undefined;
    const rejectedUrls =
      meta.rejectedUrls && meta.rejectedUrls.length > 0
        ? Array.from(new Set(meta.rejectedUrls))
        : undefined;

    if (triage.triageBucket === 'native-alpha') {
      const pngOut =
        triage.format === 'png'
          ? buffer
          : await sharp(buffer).png().toBuffer();
      removeSlugFiles(needsCutoutDir, slug);
      removeSlugFiles(originalsDir, slug);
      removeSlugFiles(readyDir, slug);
      fs.writeFileSync(path.join(readyDir, `${slug}.png`), pngOut);

      const bucket: TriageBucket =
        meta.license === 'brand-press-kit' ? 'press-kit' : 'native-alpha';
      if (bucket === 'press-kit') {
        stats.pressKit += 1;
      } else {
        stats.nativeAlpha += 1;
      }

      await recordEntry({
        slug,
        status: 'fetched',
        sourceUrl: meta.sourceUrl,
        imageUrl: meta.imageUrl,
        ...(candidateUrls ? { candidateUrls } : {}),
        ...(rejectedUrls ? { rejectedUrls } : {}),
        license: meta.license,
        triageBucket: bucket,
        attribution: meta.attribution ?? null,
        error: null,
        fetchedAt: nowIso,
      });
      return { ok: true };
    }

    // Opaque image -> transcode non-jpeg/png/webp (e.g. avif/tiff/gif) to PNG,
    // remove any stale files for this slug, then write to needs-cutout + originals.
    const opaqueOut = await prepareOpaqueImageOutput(buffer, triage.format);
    removeSlugFiles(readyDir, slug);
    removeSlugFiles(needsCutoutDir, slug);
    removeSlugFiles(originalsDir, slug);
    fs.writeFileSync(
      path.join(needsCutoutDir, `${slug}.${opaqueOut.ext}`),
      opaqueOut.buffer,
    );
    fs.writeFileSync(
      path.join(originalsDir, `${slug}.${opaqueOut.ext}`),
      opaqueOut.buffer,
    );
    stats.needsCutout += 1;

    await recordEntry({
      slug,
      status: 'fetched',
      sourceUrl: meta.sourceUrl,
      imageUrl: meta.imageUrl,
      ...(candidateUrls ? { candidateUrls } : {}),
      ...(rejectedUrls ? { rejectedUrls } : {}),
      license: meta.license,
      triageBucket: 'needs-cutout',
      attribution: meta.attribution ?? null,
      error: null,
      fetchedAt: nowIso,
    });
    return { ok: true };
  };

  const processFragrance = async (fragrance: CatalogSeedFragrance) => {
    const house = houseBySlug.get(fragrance.houseSlug);
    const nowIso = new Date().toISOString();
    const existingEntry = fetchState.entries[fragrance.slug];
    const rejectedList = Array.from(new Set(existingEntry?.rejectedUrls ?? []));
    const rejectedSet = new Set<string>(rejectedList);
    const existingCandidates = existingEntry?.candidateUrls ?? [];

    try {
      // QA Recovery fast-paths: (a) manualUrls, (b) selectedCandidateUrl, (c) remaining candidateUrls
      if (isQaMode && qaDecisions) {
        const manualUrl = qaDecisions.manualUrls?.[fragrance.slug]?.trim();
        if (manualUrl) {
          if (!isValidManualBottleUrl(manualUrl)) {
            removeSlugFiles(readyDir, fragrance.slug);
            removeSlugFiles(needsCutoutDir, fragrance.slug);
            removeSlugFiles(originalsDir, fragrance.slug);
            stats.errors += 1;
            await recordEntry({
              slug: fragrance.slug,
              status: 'error',
              sourceUrl: manualUrl,
              imageUrl: null,
              ...(existingCandidates.length > 0 ? { candidateUrls: existingCandidates } : {}),
              ...(rejectedList.length > 0 ? { rejectedUrls: rejectedList } : {}),
              license: 'official-storefront',
              triageBucket: null,
              attribution: null,
              error: `Invalid or blocked manual URL: ${manualUrl}`,
              fetchedAt: nowIso,
            });
            return;
          }

          const buffer = await fetchCandidateBuffer(
            {
              license: 'official-storefront',
              sourceUrl: manualUrl,
              imageUrl: manualUrl,
            },
            limiter,
            fetchImpl,
            true,
          );
          if (!buffer) {
            removeSlugFiles(readyDir, fragrance.slug);
            removeSlugFiles(needsCutoutDir, fragrance.slug);
            removeSlugFiles(originalsDir, fragrance.slug);
            stats.errors += 1;
            await recordEntry({
              slug: fragrance.slug,
              status: 'error',
              sourceUrl: manualUrl,
              imageUrl: null,
              ...(existingCandidates.length > 0 ? { candidateUrls: existingCandidates } : {}),
              ...(rejectedList.length > 0 ? { rejectedUrls: rejectedList } : {}),
              license: 'official-storefront',
              triageBucket: null,
              attribution: null,
              error: `Failed to download manual URL: ${manualUrl}`,
              fetchedAt: nowIso,
            });
            return;
          }

          const saved = await routeAndSaveBuffer(
            fragrance.slug,
            buffer,
            {
              license: 'official-storefront',
              sourceUrl: manualUrl,
              imageUrl: manualUrl,
              candidateUrls: collectUniqueUrls([manualUrl, ...existingCandidates], MAX_CANDIDATE_URLS),
              rejectedUrls: rejectedList,
            },
            nowIso,
          );
          if (!saved.ok) {
            removeSlugFiles(readyDir, fragrance.slug);
            removeSlugFiles(needsCutoutDir, fragrance.slug);
            removeSlugFiles(originalsDir, fragrance.slug);
            stats.rejectedHeuristics += 1;
            await recordEntry({
              slug: fragrance.slug,
              status: 'rejected-heuristics',
              sourceUrl: manualUrl,
              imageUrl: null,
              ...(existingCandidates.length > 0 ? { candidateUrls: existingCandidates } : {}),
              ...(rejectedList.length > 0 ? { rejectedUrls: rejectedList } : {}),
              license: 'official-storefront',
              triageBucket: null,
              attribution: null,
              error: saved.message,
              fetchedAt: nowIso,
            });
          }
          return;
        }

        const decision = qaDecisions.decisions[fragrance.slug];
        const selectedCandidateUrl = decision?.selectedCandidateUrl?.trim();
        if (selectedCandidateUrl && selectedCandidateUrl !== existingEntry?.imageUrl) {
          if (!isValidManualBottleUrl(selectedCandidateUrl) || rejectedSet.has(selectedCandidateUrl)) {
            stats.errors += 1;
            await recordEntry({
              slug: fragrance.slug,
              status: 'error',
              sourceUrl: existingEntry?.sourceUrl ?? selectedCandidateUrl,
              imageUrl: null,
              ...(existingCandidates.length > 0 ? { candidateUrls: existingCandidates } : {}),
              ...(rejectedList.length > 0 ? { rejectedUrls: rejectedList } : {}),
              license: existingEntry?.license ?? 'official-storefront',
              triageBucket: null,
              attribution: existingEntry?.attribution ?? null,
              error: `Invalid, blocked, or rejected selectedCandidateUrl: ${selectedCandidateUrl}`,
              fetchedAt: nowIso,
            });
            return;
          }

          const effectiveLicense: BottleManifestLicense =
            existingEntry?.license ?? 'official-storefront';
          const buffer = await fetchCandidateBuffer(
            {
              license: effectiveLicense,
              sourceUrl: existingEntry?.sourceUrl ?? selectedCandidateUrl,
              imageUrl: selectedCandidateUrl,
            },
            limiter,
            fetchImpl,
            true,
          );
          if (!buffer) {
            stats.errors += 1;
            await recordEntry({
              slug: fragrance.slug,
              status: 'error',
              sourceUrl: existingEntry?.sourceUrl ?? selectedCandidateUrl,
              imageUrl: null,
              ...(existingCandidates.length > 0 ? { candidateUrls: existingCandidates } : {}),
              ...(rejectedList.length > 0 ? { rejectedUrls: rejectedList } : {}),
              license: effectiveLicense,
              triageBucket: null,
              attribution: existingEntry?.attribution ?? null,
              error: `Failed to download selectedCandidateUrl: ${selectedCandidateUrl}`,
              fetchedAt: nowIso,
            });
            return;
          }

          const saved = await routeAndSaveBuffer(
            fragrance.slug,
            buffer,
            {
              license: effectiveLicense,
              sourceUrl: existingEntry?.sourceUrl ?? selectedCandidateUrl,
              imageUrl: selectedCandidateUrl,
              candidateUrls: collectUniqueUrls(
                [...existingCandidates, selectedCandidateUrl],
                MAX_CANDIDATE_URLS,
              ),
              rejectedUrls: rejectedList,
              attribution: existingEntry?.attribution ?? null,
            },
            nowIso,
          );
          if (!saved.ok) {
            stats.rejectedHeuristics += 1;
            await recordEntry({
              slug: fragrance.slug,
              status: 'rejected-heuristics',
              sourceUrl: existingEntry?.sourceUrl ?? selectedCandidateUrl,
              imageUrl: null,
              ...(existingCandidates.length > 0 ? { candidateUrls: existingCandidates } : {}),
              ...(rejectedList.length > 0 ? { rejectedUrls: rejectedList } : {}),
              license: effectiveLicense,
              triageBucket: null,
              attribution: existingEntry?.attribution ?? null,
              error: saved.message,
              fetchedAt: nowIso,
            });
          }
          return;
        }

        // Case (c): wrong-photo or --retry-rejected -> try next unrejected URL in candidateUrls first
        const remainingCandidates = existingCandidates.filter((url) => !rejectedSet.has(url));
        const effectiveLicense: BottleManifestLicense =
          existingEntry?.license ?? 'official-storefront';
        for (const candidateUrl of remainingCandidates) {
          const buffer = await fetchCandidateBuffer(
            {
              license: effectiveLicense,
              sourceUrl: existingEntry?.sourceUrl ?? candidateUrl,
              imageUrl: candidateUrl,
            },
            limiter,
            fetchImpl,
          );
          if (!buffer) continue;

          const saved = await routeAndSaveBuffer(
            fragrance.slug,
            buffer,
            {
              license: effectiveLicense,
              sourceUrl: existingEntry?.sourceUrl ?? candidateUrl,
              imageUrl: candidateUrl,
              candidateUrls: existingCandidates,
              rejectedUrls: rejectedList,
              attribution: existingEntry?.attribution ?? null,
            },
            nowIso,
          );
          if (saved.ok) {
            return;
          }
        }
      }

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
        () =>
          findOfficialStorefrontCandidate(
            fragrance,
            house,
            limiter,
            storefrontCache,
            fetchImpl,
            rejectedSet,
          ),
        () =>
          findAuthorizedStockistCandidate(
            fragrance,
            house,
            limiter,
            storefrontCache,
            fetchImpl,
            rejectedSet,
          ),
        () => findOpenBeautyFactsCandidate(fragrance, house, limiter, fetchImpl, rejectedSet),
        () => findWikimediaCommonsCandidate(fragrance, house, limiter, fetchImpl, rejectedSet),
      ];

      let lastHeuristicRejection: string | null = null;
      let lastRejectedSourceUrl: string | null = null;
      let lastRejectedLicense: BottleManifestLicense | null = null;
      let discoveredCandidates: string[] = [...existingCandidates];

      for (const runAdapter of adapterSteps) {
        const candidate = await runAdapter();
        if (!candidate) continue;

        if (candidate.candidateUrls && candidate.candidateUrls.length > 0) {
          discoveredCandidates = collectUniqueUrls(
            [...candidate.candidateUrls, ...discoveredCandidates],
            MAX_CANDIDATE_URLS,
          );
        } else if (candidate.imageUrl) {
          discoveredCandidates = collectUniqueUrls(
            [candidate.imageUrl, ...discoveredCandidates],
            MAX_CANDIDATE_URLS,
          );
        }

        if (candidate.localFilePath) {
          const buffer = await fetchCandidateBuffer(candidate, limiter, fetchImpl);
          if (!buffer) continue;
          const saved = await routeAndSaveBuffer(
            fragrance.slug,
            buffer,
            {
              license: candidate.license,
              sourceUrl: candidate.sourceUrl,
              imageUrl: null,
              candidateUrls: discoveredCandidates,
              rejectedUrls: rejectedList,
              attribution: candidate.attribution ?? null,
            },
            nowIso,
          );
          if (saved.ok) return;
          lastHeuristicRejection = saved.message;
          lastRejectedSourceUrl = candidate.sourceUrl;
          lastRejectedLicense = candidate.license;
          continue;
        }

        const urlsToTry = collectUniqueUrls(
          [candidate.imageUrl, ...(candidate.candidateUrls ?? [])],
          MAX_CANDIDATE_URLS,
        ).filter((url) => !rejectedSet.has(url));

        for (const imageUrl of urlsToTry) {
          const buffer = await fetchCandidateBuffer(
            { ...candidate, imageUrl },
            limiter,
            fetchImpl,
          );
          if (!buffer) continue;

          const saved = await routeAndSaveBuffer(
            fragrance.slug,
            buffer,
            {
              license: candidate.license,
              sourceUrl: candidate.sourceUrl,
              imageUrl,
              candidateUrls: discoveredCandidates,
              rejectedUrls: rejectedList,
              attribution: candidate.attribution ?? null,
            },
            nowIso,
          );
          if (saved.ok) return;

          lastHeuristicRejection = saved.message;
          lastRejectedSourceUrl = candidate.sourceUrl;
          lastRejectedLicense = candidate.license;
        }
      }

      if (isQaMode) {
        removeSlugFiles(readyDir, fragrance.slug);
        removeSlugFiles(needsCutoutDir, fragrance.slug);
        removeSlugFiles(originalsDir, fragrance.slug);
      }

      if (lastHeuristicRejection) {
        stats.rejectedHeuristics += 1;
        await recordEntry({
          slug: fragrance.slug,
          status: 'rejected-heuristics',
          sourceUrl: lastRejectedSourceUrl,
          imageUrl: null,
          ...(discoveredCandidates.length > 0 ? { candidateUrls: discoveredCandidates } : {}),
          ...(rejectedList.length > 0 ? { rejectedUrls: rejectedList } : {}),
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
        imageUrl: null,
        ...(discoveredCandidates.length > 0 ? { candidateUrls: discoveredCandidates } : {}),
        ...(rejectedList.length > 0 ? { rejectedUrls: rejectedList } : {}),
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
        imageUrl: null,
        ...(existingCandidates.length > 0 ? { candidateUrls: existingCandidates } : {}),
        ...(rejectedList.length > 0 ? { rejectedUrls: rejectedList } : {}),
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
