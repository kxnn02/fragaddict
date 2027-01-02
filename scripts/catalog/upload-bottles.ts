import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';
import {
  BOTTLE_MANIFEST_FRAMINGS,
  BOTTLE_MANIFEST_LICENSES,
  BOTTLE_OBJECT_KEY_PATTERN,
  parseBottleManifest,
  parseBottleManifestJson,
  type BottleManifest,
  type BottleManifestEntry,
  type BottleManifestFraming,
  type BottleManifestLicense,
} from '@/domain/bottle-manifest';
import { signR2PresignedPutUrl } from '@/lib/storage/r2';

export const CACHE_CONTROL_IMMUTABLE = 'public, max-age=31536000, immutable';
const LICENSE_SET = new Set<string>(BOTTLE_MANIFEST_LICENSES);

export const BOTTLE_SLUG_PATTERN = /^[a-z0-9-]+$/;

export const BottleSlugSchema = z
  .string()
  .regex(BOTTLE_SLUG_PATTERN, 'Bottle slug must match /^[a-z0-9-]+$/');

export const SafeHttpUrlSchema = z
  .string()
  .url()
  .refine((value) => /^https?:\/\//i.test(value), {
    message: 'URL must start with http:// or https://',
  });

export const QaDecisionStatusSchema = z.enum(['approved', 'rejected', 'flagged']);

export const QaDecisionReasonSchema = z.enum(['bad-cutout', 'wrong-photo', 'drop']);

export const QaDecisionEntrySchema = z.object({
  status: QaDecisionStatusSchema,
  framing: z.enum(BOTTLE_MANIFEST_FRAMINGS).default('png'),
  reason: QaDecisionReasonSchema.nullable().optional(),
  selectedCandidateUrl: SafeHttpUrlSchema.nullable().optional(),
});

export const QaDecisionsFileSchema = z.object({
  version: z.literal(1),
  generatedAt: z.string().optional(),
  exportedAt: z.string().optional(),
  decisions: z.record(BottleSlugSchema, QaDecisionEntrySchema),
  manualUrls: z.record(BottleSlugSchema, SafeHttpUrlSchema).optional(),
});

export type QaDecisionReason = z.infer<typeof QaDecisionReasonSchema>;
export type QaDecisionEntry = z.infer<typeof QaDecisionEntrySchema>;
export type QaDecisionsFile = z.infer<typeof QaDecisionsFileSchema>;

export type FetchStateEntry = {
  slug: string;
  status: string;
  sourceUrl: string | null;
  imageUrl?: string | null;
  candidateUrls?: string[];
  license: BottleManifestLicense | null;
  triageBucket: string | null;
  attribution?: string | null;
  error?: string | null;
  fetchedAt: string;
};

export type FetchStateFile = {
  version: number;
  updatedAt?: string;
  entries: Record<string, Partial<FetchStateEntry>>;
};

export type R2UploadConfig = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
};

export type PlannedBottleUpload = {
  slug: string;
  objectKey: string;
  filePath: string;
  bytes: Buffer;
  sha256: string;
  imageFraming: BottleManifestFraming;
  sourceUrl: string | null;
  license: BottleManifestLicense;
};

export type BottleUploadPlan = {
  toUpload: PlannedBottleUpload[];
  skippedUnchanged: number;
  skippedRejected: number;
  skippedExcluded: number;
  missingFiles: string[];
};

export type UploadBottlesCliArgs =
  | {
      ok: true;
      dryRun: boolean;
      force: boolean;
      decisionsPath?: string;
      fetchStatePath?: string;
      rawDir?: string;
      manifestPath?: string;
    }
  | {
      ok: false;
      error: string;
    };

export type UploadBottlesSummary = {
  dryRun: boolean;
  plannedUploads: number;
  uploaded: number;
  skippedUnchanged: number;
  skippedRejected: number;
  skippedExcluded: number;
  missingFiles: string[];
};

export function parseQaDecisionsJson(rawJson: string): QaDecisionsFile {
  const parsed: unknown = JSON.parse(rawJson);
  return QaDecisionsFileSchema.parse(parsed);
}

export function readFetchStateFile(fetchStatePath: string): FetchStateFile | null {
  if (!fs.existsSync(fetchStatePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(fetchStatePath, 'utf8')) as Partial<FetchStateFile>;
    if (!parsed || typeof parsed.entries !== 'object' || parsed.entries === null) {
      return null;
    }
    return {
      version: typeof parsed.version === 'number' ? parsed.version : 1,
      updatedAt: parsed.updatedAt,
      entries: parsed.entries,
    };
  } catch {
    return null;
  }
}

export function readR2UploadConfig(
  env: Record<string, string | undefined> = process.env,
): R2UploadConfig | null {
  const accountId = env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  const bucketName = env.R2_BUCKET_NAME?.trim();

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
    return null;
  }

  return { accountId, accessKeyId, secretAccessKey, bucketName };
}

function resolveLicense(raw: string | null | undefined): BottleManifestLicense {
  if (raw && LICENSE_SET.has(raw)) {
    return raw as BottleManifestLicense;
  }
  return 'official-storefront';
}

export function planBottleUploads(params: {
  decisions: QaDecisionsFile;
  fetchState: FetchStateFile | null;
  existingManifest: BottleManifest;
  rawDir: string;
  force: boolean;
}): BottleUploadPlan {
  const { decisions, fetchState, existingManifest, rawDir, force } = params;
  const excludedSet = new Set(existingManifest.excludedSlugs);
  const fetchEntries = fetchState?.entries ?? {};

  const toUpload: PlannedBottleUpload[] = [];
  const missingFiles: string[] = [];
  let skippedUnchanged = 0;
  let skippedRejected = 0;
  let skippedExcluded = 0;

  const sortedSlugs = Object.keys(decisions.decisions).sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );

  // Upfront slug & objectKey validation before resolving any file paths or starting uploads.
  for (const slug of sortedSlugs) {
    if (!BOTTLE_SLUG_PATTERN.test(slug)) {
      throw new Error(
        `Invalid bottle slug "${slug}": must match ${BOTTLE_SLUG_PATTERN.toString()}`,
      );
    }
    const candidateKey = `catalog/bottles/${slug}.webp`;
    if (!BOTTLE_OBJECT_KEY_PATTERN.test(candidateKey)) {
      throw new Error(
        `Invalid bottle object key "${candidateKey}": must match ${BOTTLE_OBJECT_KEY_PATTERN.toString()}`,
      );
    }
  }

  for (const slug of sortedSlugs) {
    const decision = decisions.decisions[slug];
    if (decision.status !== 'approved') {
      skippedRejected += 1;
      continue;
    }

    if (excludedSet.has(slug)) {
      skippedExcluded += 1;
      continue;
    }

    const subdir = decision.framing === 'cover' ? 'processed-cover' : 'processed';
    const filePath = path.join(rawDir, subdir, `${slug}.webp`);
    if (!fs.existsSync(filePath)) {
      missingFiles.push(`${slug} (${filePath})`);
      continue;
    }

    const bytes = fs.readFileSync(filePath);
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    const objectKey = `catalog/bottles/${slug}.webp`;

    const existing = existingManifest.bottles[slug];
    if (
      !force &&
      existing &&
      existing.objectKey === objectKey &&
      existing.sha256 === sha256 &&
      existing.imageFraming === decision.framing
    ) {
      skippedUnchanged += 1;
      continue;
    }

    const fetchEntry = fetchEntries[slug];
    toUpload.push({
      slug,
      objectKey,
      filePath,
      bytes,
      sha256,
      imageFraming: decision.framing,
      sourceUrl: fetchEntry?.sourceUrl ?? null,
      license: resolveLicense(fetchEntry?.license),
    });
  }

  return {
    toUpload,
    skippedUnchanged,
    skippedRejected,
    skippedExcluded,
    missingFiles,
  };
}

/**
 * Merges uploaded bottle entries into an existing BottleManifest deterministically:
 * - Preserves excludedSlugs and all untouched existing bottle entries.
 * - Sorts `bottles` keys lexicographically.
 */
export function mergeBottleManifest(
  existingManifest: BottleManifest,
  uploadedItems: readonly PlannedBottleUpload[],
  verifiedAtIso: string = new Date().toISOString(),
): BottleManifest {
  const mergedEntries: Record<string, BottleManifestEntry> = {
    ...existingManifest.bottles,
  };

  for (const item of uploadedItems) {
    const prev = existingManifest.bottles[item.slug];
    mergedEntries[item.slug] = {
      objectKey: item.objectKey,
      imageFraming: item.imageFraming,
      imageWidePad: prev?.imageWidePad ?? false,
      imageSoftBg: prev?.imageSoftBg ?? false,
      sourceUrl: item.sourceUrl,
      license: item.license,
      sha256: item.sha256,
      verifiedAt: verifiedAtIso,
    };
  }

  const sortedBottles: Record<string, BottleManifestEntry> = {};
  const sortedSlugs = Object.keys(mergedEntries).sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  for (const slug of sortedSlugs) {
    sortedBottles[slug] = mergedEntries[slug];
  }

  return parseBottleManifest({
    version: existingManifest.version,
    excludedSlugs: [...existingManifest.excludedSlugs],
    bottles: sortedBottles,
  });
}

export async function uploadBottleToR2(
  item: PlannedBottleUpload,
  r2Config: R2UploadConfig,
): Promise<void> {
  const uploadUrl = signR2PresignedPutUrl({
    accountId: r2Config.accountId,
    accessKeyId: r2Config.accessKeyId,
    secretAccessKey: r2Config.secretAccessKey,
    bucketName: r2Config.bucketName,
    objectKey: item.objectKey,
    contentType: 'image/webp',
    byteSize: item.bytes.byteLength,
    cacheControl: CACHE_CONTROL_IMMUTABLE,
    expiresSeconds: 300,
  });

  const response = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': CACHE_CONTROL_IMMUTABLE,
    },
    body: new Uint8Array(item.bytes),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => '');
    throw new Error(
      `R2 PUT failed for ${item.objectKey} (HTTP ${response.status}): ${errorBody.slice(0, 200)}`,
    );
  }
}

export function parseUploadBottlesArgs(
  argv: readonly string[],
): UploadBottlesCliArgs {
  let dryRun = false;
  let force = false;
  let decisionsPath: string | undefined;
  let fetchStatePath: string | undefined;
  let rawDir: string | undefined;
  let manifestPath: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--force') {
      force = true;
    } else if (arg === '--decisions') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        return { ok: false, error: 'Missing value for --decisions.' };
      }
      decisionsPath = next;
      i += 1;
    } else if (arg === '--fetch-state') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        return { ok: false, error: 'Missing value for --fetch-state.' };
      }
      fetchStatePath = next;
      i += 1;
    } else if (arg === '--raw-dir') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        return { ok: false, error: 'Missing value for --raw-dir.' };
      }
      rawDir = next;
      i += 1;
    } else if (arg === '--manifest') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        return { ok: false, error: 'Missing value for --manifest.' };
      }
      manifestPath = next;
      i += 1;
    } else {
      return { ok: false, error: `Unknown argument: "${arg}".` };
    }
  }

  return {
    ok: true,
    dryRun,
    force,
    decisionsPath,
    fetchStatePath,
    rawDir,
    manifestPath,
  };
}

export async function runUploadBottlesPipeline(options: {
  decisionsPath: string;
  fetchStatePath: string;
  rawDir: string;
  manifestPath: string;
  dryRun: boolean;
  force: boolean;
  r2Config: R2UploadConfig | null;
  uploadObject?: (item: PlannedBottleUpload, r2Config: R2UploadConfig) => Promise<void>;
  nowIso?: string;
}): Promise<UploadBottlesSummary> {
  const {
    decisionsPath,
    fetchStatePath,
    rawDir,
    manifestPath,
    dryRun,
    force,
    r2Config,
  } = options;

  const decisions = parseQaDecisionsJson(fs.readFileSync(decisionsPath, 'utf8'));
  const fetchState = readFetchStateFile(fetchStatePath);
  const existingManifest = parseBottleManifestJson(
    fs.readFileSync(manifestPath, 'utf8'),
  );

  const plan = planBottleUploads({
    decisions,
    fetchState,
    existingManifest,
    rawDir,
    force,
  });

  if (dryRun) {
    return {
      dryRun: true,
      plannedUploads: plan.toUpload.length,
      uploaded: 0,
      skippedUnchanged: plan.skippedUnchanged,
      skippedRejected: plan.skippedRejected,
      skippedExcluded: plan.skippedExcluded,
      missingFiles: plan.missingFiles,
    };
  }

  if (!r2Config) {
    throw new Error(
      'Missing Cloudflare R2 credentials (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME).',
    );
  }

  const uploader = options.uploadObject ?? uploadBottleToR2;
  for (const item of plan.toUpload) {
    await uploader(item, r2Config);
  }

  if (plan.toUpload.length > 0) {
    const merged = mergeBottleManifest(
      existingManifest,
      plan.toUpload,
      options.nowIso ?? new Date().toISOString(),
    );
    fs.writeFileSync(manifestPath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  }

  return {
    dryRun: false,
    plannedUploads: plan.toUpload.length,
    uploaded: plan.toUpload.length,
    skippedUnchanged: plan.skippedUnchanged,
    skippedRejected: plan.skippedRejected,
    skippedExcluded: plan.skippedExcluded,
    missingFiles: plan.missingFiles,
  };
}

export async function runUploadBottlesCli(
  argv: readonly string[],
  env: Record<string, string | undefined> = process.env,
  repoRoot: string = process.cwd(),
): Promise<number> {
  const parsed = parseUploadBottlesArgs(argv);
  if (!parsed.ok) {
    console.error(`Error: ${parsed.error}`);
    console.error(
      'Usage: npm run catalog:upload-bottles -- [--dry-run] [--force] [--decisions <path>] [--fetch-state <path>] [--raw-dir <path>] [--manifest <path>]',
    );
    return 1;
  }

  const r2Config = readR2UploadConfig(env);
  if (!r2Config) {
    if (parsed.dryRun) {
      console.log(
        '[dry-run] Notice: Cloudflare R2 credentials are not set; printing local upload plan only.',
      );
    } else {
      console.error(
        'Error: Missing Cloudflare R2 credentials (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME).',
      );
      return 1;
    }
  }

  const rawDir = parsed.rawDir
    ? path.resolve(repoRoot, parsed.rawDir)
    : path.join(repoRoot, 'data', 'raw-bottles');
  const decisionsPath = parsed.decisionsPath
    ? path.resolve(repoRoot, parsed.decisionsPath)
    : path.join(rawDir, 'qa-decisions.json');
  const fetchStatePath = parsed.fetchStatePath
    ? path.resolve(repoRoot, parsed.fetchStatePath)
    : path.join(rawDir, 'fetch-state.json');
  const manifestPath = parsed.manifestPath
    ? path.resolve(repoRoot, parsed.manifestPath)
    : path.join(repoRoot, 'data', 'bottle-manifest.json');

  if (!fs.existsSync(decisionsPath)) {
    console.error(`Error: QA decisions file not found at ${decisionsPath}`);
    return 1;
  }
  if (!fs.existsSync(manifestPath)) {
    console.error(`Error: Manifest file not found at ${manifestPath}`);
    return 1;
  }

  const summary = await runUploadBottlesPipeline({
    decisionsPath,
    fetchStatePath,
    rawDir,
    manifestPath,
    dryRun: parsed.dryRun,
    force: parsed.force,
    r2Config,
  });

  const prefix = summary.dryRun ? '[dry-run] ' : '';
  console.log(
    `${prefix}Bottle upload summary: planned=${summary.plannedUploads}, uploaded=${summary.uploaded}, skipped-unchanged=${summary.skippedUnchanged}, skipped-rejected=${summary.skippedRejected}, skipped-excluded=${summary.skippedExcluded}, missing-files=${summary.missingFiles.length}`,
  );
  if (summary.missingFiles.length > 0) {
    for (const missing of summary.missingFiles) {
      console.warn(`  [missing] ${missing}`);
    }
  }
  return 0;
}

async function main() {
  if (!process.env.R2_ACCOUNT_ID || !process.env.R2_ACCESS_KEY_ID) {
    dotenv.config({ path: '.env.local' });
  }
  const code = await runUploadBottlesCli(process.argv.slice(2), process.env);
  process.exit(code);
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isDirectExecution =
  entryPath === path.resolve(process.cwd(), 'scripts', 'catalog', 'upload-bottles.ts');

if (isDirectExecution) {
  main().catch((err) => {
    console.error('Bottle upload failed:', err);
    process.exit(1);
  });
}
