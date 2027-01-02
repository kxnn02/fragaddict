import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { zipSync } from 'fflate';
import sharp from 'sharp';
import {
  AutoModel,
  AutoProcessor,
  RawImage,
  env,
  type PretrainedModelOptions,
  type PretrainedProcessorOptions,
} from '@huggingface/transformers';

// ---------------------------------------------------------------------------
// Constants & Types
// ---------------------------------------------------------------------------

export const DEFAULT_RAW_DIR = 'data/raw-bottles';
export const CUTOUT_MODELS = ['rmbg14', 'birefnet'] as const;
export type CutoutModel = (typeof CUTOUT_MODELS)[number];

export const RMBG14_MODEL_ID = 'briaai/RMBG-1.4';
export const BIREFNET_MODEL_ID = 'onnx-community/BiRefNet-ONNX';

const SUPPORTED_IMAGE_EXTS = new Set(['.png', '.webp', '.jpg', '.jpeg', '.avif']);
const CUTOUT_MODEL_SET = new Set<string>(CUTOUT_MODELS);

export type CutoutJobReason = 'new' | 'bad-cutout' | 'explicit' | 'force';

export type CutoutJob = {
  slug: string;
  inputPath: string;
  model: CutoutModel;
  reason: CutoutJobReason;
};

export type QaDecisionItem = {
  status?: string;
  framing?: string;
  reason?: string | null;
};

export type QaDecisionsInput = {
  version?: number;
  exportedAt?: string;
  decisions?: Record<string, QaDecisionItem>;
};

export type CutoutBottlesCliArgs =
  | {
      ok: true;
      model: CutoutModel;
      modelSpecified: boolean;
      fromQa: boolean;
      qaDecisionsPath: string;
      onlyBadCutout: boolean;
      slugs: string[];
      force: boolean;
      rawDir: string;
    }
  | {
      ok: false;
      error: string;
    };

export type PlanCutoutJobsInput = {
  needsCutoutFiles: ReadonlyMap<string, string> | Readonly<Record<string, string>>;
  originalsFiles: ReadonlyMap<string, string> | Readonly<Record<string, string>>;
  existingCutoutSlugs: ReadonlySet<string> | readonly string[];
  qaDecisions?: QaDecisionsInput | null;
  options: {
    model: CutoutModel;
    modelSpecified?: boolean;
    fromQa: boolean;
    onlyBadCutout: boolean;
    slugs: readonly string[];
    force: boolean;
  };
};

export type BundleCutoutsResult = {
  count: number;
  zipPath: string;
  slugs: string[];
};

export type CutoutBottlesSummary = {
  plannedCount: number;
  processedCount: number;
  failedCount: number;
  bundledCount: number;
  zipPath: string;
};

type LoadedSegmentationRunner = {
  requestedModel: CutoutModel;
  activeModelId: string;
  refineMask: boolean;
  inferMask: (normalizedPng: Buffer) => Promise<{
    data: Uint8Array;
    width: number;
    height: number;
  }>;
};

// ---------------------------------------------------------------------------
// CLI Argument Parsing
// ---------------------------------------------------------------------------

function normalizeSlugList(rawValues: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of rawValues) {
    for (const part of raw.split(',')) {
      const slug = part.trim().toLowerCase();
      if (slug && !seen.has(slug)) {
        seen.add(slug);
        result.push(slug);
      }
    }
  }

  return result;
}

export function parseCutoutBottlesArgs(
  argv: readonly string[],
): CutoutBottlesCliArgs {
  let model: CutoutModel = 'rmbg14';
  let modelSpecified = false;
  let fromQa = false;
  let qaDecisionsPathExplicit: string | undefined;
  let onlyBadCutout = false;
  const rawSlugArgs: string[] = [];
  let force = false;
  let rawDir = DEFAULT_RAW_DIR;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--model') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        return { ok: false, error: 'Missing value for --model (expected rmbg14 or birefnet).' };
      }
      const normalized = next.trim().toLowerCase();
      if (!CUTOUT_MODEL_SET.has(normalized)) {
        return {
          ok: false,
          error: `Invalid --model "${next}". Expected "rmbg14" or "birefnet".`,
        };
      }
      model = normalized as CutoutModel;
      modelSpecified = true;
      i += 1;
    } else if (arg === '--from-qa') {
      fromQa = true;
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        qaDecisionsPathExplicit = next;
        i += 1;
      }
    } else if (arg === '--only-bad-cutout') {
      onlyBadCutout = true;
    } else if (arg === '--slug') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        return { ok: false, error: 'Missing value for --slug.' };
      }
      const parsed = normalizeSlugList([next]);
      if (parsed.length === 0) {
        return { ok: false, error: 'Empty value for --slug.' };
      }
      rawSlugArgs.push(next);
      i += 1;
    } else if (arg === '--force') {
      force = true;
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

  if (onlyBadCutout && !modelSpecified) {
    model = 'birefnet';
  }

  const qaDecisionsPath =
    qaDecisionsPathExplicit ?? path.join(rawDir, 'qa-decisions.json');

  return {
    ok: true,
    model,
    modelSpecified,
    fromQa,
    qaDecisionsPath,
    onlyBadCutout,
    slugs: normalizeSlugList(rawSlugArgs),
    force,
    rawDir,
  };
}

// ---------------------------------------------------------------------------
// Pure Job Planning
// ---------------------------------------------------------------------------

function toSlugPathMap(
  input: ReadonlyMap<string, string> | Readonly<Record<string, string>>,
): Map<string, string> {
  const map = new Map<string, string>();
  if (input instanceof Map) {
    for (const [key, value] of input.entries()) {
      const slug = key.trim().toLowerCase();
      if (slug) map.set(slug, value);
    }
  } else {
    for (const [key, value] of Object.entries(input)) {
      const slug = key.trim().toLowerCase();
      if (slug) map.set(slug, value);
    }
  }
  return map;
}

function toSlugSet(input: ReadonlySet<string> | readonly string[]): Set<string> {
  const set = new Set<string>();
  for (const item of input) {
    const slug = item.trim().toLowerCase();
    if (slug) set.add(slug);
  }
  return set;
}

function extractBadCutoutSlugs(qaDecisions?: QaDecisionsInput | null): Set<string> {
  const badSlugs = new Set<string>();
  const decisions = qaDecisions?.decisions;
  if (!decisions || typeof decisions !== 'object') return badSlugs;

  for (const [rawSlug, entry] of Object.entries(decisions)) {
    if (entry && entry.reason === 'bad-cutout') {
      const slug = rawSlug.trim().toLowerCase();
      if (slug) badSlugs.add(slug);
    }
  }
  return badSlugs;
}

function compareSlugs(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function planCutoutJobs(input: PlanCutoutJobsInput): CutoutJob[] {
  const needsCutoutMap = toSlugPathMap(input.needsCutoutFiles);
  const originalsMap = toSlugPathMap(input.originalsFiles);
  const existingSet = toSlugSet(input.existingCutoutSlugs);
  const badCutoutSlugs = extractBadCutoutSlugs(input.qaDecisions);
  const { options } = input;
  const slugFilter =
    options.slugs.length > 0 ? toSlugSet(options.slugs) : null;

  const jobs: CutoutJob[] = [];

  if (options.onlyBadCutout) {
    const repairModel: CutoutModel = options.modelSpecified
      ? options.model
      : 'birefnet';
    const candidateSlugs = Array.from(badCutoutSlugs).sort(compareSlugs);

    for (const slug of candidateSlugs) {
      if (slugFilter && !slugFilter.has(slug)) continue;
      const inputPath = needsCutoutMap.get(slug) ?? originalsMap.get(slug);
      if (!inputPath) continue;
      jobs.push({
        slug,
        inputPath,
        model: repairModel,
        reason: 'bad-cutout',
      });
    }
    return jobs;
  }

  if (options.fromQa) {
    const allCandidateSlugs = Array.from(
      new Set([...needsCutoutMap.keys(), ...badCutoutSlugs]),
    ).sort(compareSlugs);
    const newBottleModel: CutoutModel = options.modelSpecified
      ? options.model
      : 'rmbg14';

    for (const slug of allCandidateSlugs) {
      if (slugFilter && !slugFilter.has(slug)) continue;

      if (badCutoutSlugs.has(slug)) {
        const inputPath = needsCutoutMap.get(slug) ?? originalsMap.get(slug);
        if (!inputPath) continue;
        jobs.push({
          slug,
          inputPath,
          model: 'birefnet',
          reason: 'bad-cutout',
        });
        continue;
      }

      const inputPath = needsCutoutMap.get(slug);
      if (!inputPath) continue;
      const alreadyExists = existingSet.has(slug);
      if (alreadyExists && !options.force) continue;

      jobs.push({
        slug,
        inputPath,
        model: newBottleModel,
        reason: alreadyExists ? 'force' : 'new',
      });
    }
    return jobs;
  }

  if (slugFilter) {
    const candidateSlugs = Array.from(slugFilter).sort(compareSlugs);
    for (const slug of candidateSlugs) {
      const alreadyExists = existingSet.has(slug);
      if (alreadyExists && !options.force) continue;
      const inputPath = needsCutoutMap.get(slug) ?? originalsMap.get(slug);
      if (!inputPath) continue;
      jobs.push({
        slug,
        inputPath,
        model: options.model,
        reason: alreadyExists ? 'force' : 'explicit',
      });
    }
    return jobs;
  }

  const candidateSlugs = Array.from(needsCutoutMap.keys()).sort(compareSlugs);
  for (const slug of candidateSlugs) {
    const alreadyExists = existingSet.has(slug);
    if (alreadyExists && !options.force) continue;
    const inputPath = needsCutoutMap.get(slug);
    if (!inputPath) continue;
    jobs.push({
      slug,
      inputPath,
      model: options.model,
      reason: alreadyExists ? 'force' : 'new',
    });
  }

  return jobs;
}

// ---------------------------------------------------------------------------
// Zip Bundling
// ---------------------------------------------------------------------------

export function bundleCutoutsDoneZip(
  cutoutsLocalDir: string,
  outputZipPath: string,
): BundleCutoutsResult {
  if (!fs.existsSync(cutoutsLocalDir)) {
    return { count: 0, zipPath: outputZipPath, slugs: [] };
  }

  const pngFiles = fs
    .readdirSync(cutoutsLocalDir, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        !entry.name.startsWith('.') &&
        path.extname(entry.name).toLowerCase() === '.png',
    )
    .map((entry) => entry.name)
    .sort(compareSlugs);

  if (pngFiles.length === 0) {
    return { count: 0, zipPath: outputZipPath, slugs: [] };
  }

  const zipEntries: Record<string, Uint8Array> = {};
  const slugs: string[] = [];

  for (const filename of pngFiles) {
    const slug = path.basename(filename, path.extname(filename)).trim().toLowerCase();
    if (!slug) continue;
    const fileBytes = fs.readFileSync(path.join(cutoutsLocalDir, filename));
    zipEntries[filename] = new Uint8Array(fileBytes);
    slugs.push(slug);
  }

  if (slugs.length === 0) {
    return { count: 0, zipPath: outputZipPath, slugs: [] };
  }

  fs.mkdirSync(path.dirname(outputZipPath), { recursive: true });
  const zipped = zipSync(zipEntries, { level: 1 });
  fs.writeFileSync(outputZipPath, Buffer.from(zipped));

  return {
    count: slugs.length,
    zipPath: outputZipPath,
    slugs,
  };
}

// ---------------------------------------------------------------------------
// Filesystem & QA Helpers
// ---------------------------------------------------------------------------

function scanImageFilesBySlug(dirPath: string): Map<string, string> {
  const map = new Map<string, string>();
  if (!fs.existsSync(dirPath)) return map;

  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name.startsWith('.')) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!SUPPORTED_IMAGE_EXTS.has(ext)) continue;
    const slug = path.basename(entry.name, ext).trim().toLowerCase();
    if (!slug) continue;
    map.set(slug, path.join(dirPath, entry.name));
  }

  return map;
}

function scanExistingCutoutSlugs(cutoutsLocalDir: string): Set<string> {
  const slugs = new Set<string>();
  if (!fs.existsSync(cutoutsLocalDir)) return slugs;

  for (const entry of fs.readdirSync(cutoutsLocalDir, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name.startsWith('.')) continue;
    if (path.extname(entry.name).toLowerCase() !== '.png') continue;
    const slug = path.basename(entry.name, path.extname(entry.name)).trim().toLowerCase();
    if (slug) slugs.add(slug);
  }

  return slugs;
}

function readQaDecisionsFile(qaDecisionsPath: string): QaDecisionsInput | null {
  if (!fs.existsSync(qaDecisionsPath)) return null;
  const raw = fs.readFileSync(qaDecisionsPath, 'utf8');
  return JSON.parse(raw) as QaDecisionsInput;
}

// ---------------------------------------------------------------------------
// Hugging Face ONNX Model Loading & Mask Post-Processing
// ---------------------------------------------------------------------------

export function configureHfCacheDir(): string {
  const cacheDir = path.join(os.tmpdir(), 'hf-cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  env.cacheDir = cacheDir;
  return cacheDir;
}

function refineAlphaMaskInPlace(mask: Uint8Array): void {
  // Suppress faint residual background halo while preserving translucent glass
  const lowCut = 12;
  const highCut = 244;
  const span = highCut - lowCut;

  for (let i = 0; i < mask.length; i += 1) {
    const v = mask[i];
    if (v <= lowCut) {
      mask[i] = 0;
    } else if (v >= highCut) {
      mask[i] = 255;
    } else {
      const normalized = (v - lowCut) / span;
      // Slight S-curve for cleaner bottle edges without hard binary aliasing
      const sharpened =
        normalized < 0.5
          ? 2 * normalized * normalized
          : 1 - 2 * (1 - normalized) * (1 - normalized);
      mask[i] = Math.max(0, Math.min(255, Math.round(sharpened * 255)));
    }
  }
}

type RawTensorLike = {
  data: Float32Array | Uint8Array | Uint8ClampedArray | number[];
  dims: number[];
};

function tensorToAlphaMask(
  tensor: RawTensorLike,
  refineMask: boolean,
): { data: Uint8Array; width: number; height: number } {
  const dims = tensor.dims;
  const height = dims[dims.length - 2] ?? 1024;
  const width = dims[dims.length - 1] ?? 1024;
  const pixelCount = width * height;
  const values = tensor.data;

  // Detect whether output values are unnormalized logits or already [0, 1] probabilities
  let minVal = Infinity;
  let maxVal = -Infinity;
  const sampleStep = Math.max(1, Math.floor(pixelCount / 4096));
  for (let i = 0; i < pixelCount && i < values.length; i += sampleStep) {
    const v = values[i];
    if (v < minVal) minVal = v;
    if (v > maxVal) maxVal = v;
  }
  const needsSigmoid = minVal < -0.05 || maxVal > 1.05;

  const mask = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount && i < values.length; i += 1) {
    const raw = values[i];
    const prob = needsSigmoid ? 1 / (1 + Math.exp(-raw)) : raw;
    const clamped = prob < 0 ? 0 : prob > 1 ? 1 : prob;
    mask[i] = Math.round(clamped * 255);
  }

  if (refineMask) {
    refineAlphaMaskInPlace(mask);
  }

  return { data: mask, width, height };
}

async function loadRmbg14Runner(
  requestedModel: CutoutModel,
  refineMask: boolean,
): Promise<LoadedSegmentationRunner> {
  const modelOptions: PretrainedModelOptions = {
    config: { model_type: 'custom' } as unknown as PretrainedModelOptions['config'],
  };
  const processorOptions: PretrainedProcessorOptions = {
    config: {
      do_normalize: true,
      do_pad: false,
      do_rescale: true,
      do_resize: true,
      image_mean: [0.5, 0.5, 0.5],
      image_std: [1, 1, 1],
      resample: 2,
      rescale_factor: 0.00392156862745098,
      size: { width: 1024, height: 1024 },
    } as unknown as PretrainedProcessorOptions['config'],
  };

  const model = await AutoModel.from_pretrained(RMBG14_MODEL_ID, modelOptions);
  const processor = await AutoProcessor.from_pretrained(
    RMBG14_MODEL_ID,
    processorOptions,
  );

  return {
    requestedModel,
    activeModelId: RMBG14_MODEL_ID,
    refineMask,
    inferMask: async (normalizedPng: Buffer) => {
      const image = await RawImage.fromBlob(
        new Blob([new Uint8Array(normalizedPng)], { type: 'image/png' }),
      );
      const { pixel_values } = (await processor(image)) as {
        pixel_values: unknown;
      };
      const outputs = (await model({ input: pixel_values })) as Record<
        string,
        RawTensorLike
      >;
      const outputTensor = outputs.output ?? Object.values(outputs)[0];
      if (!outputTensor) {
        throw new Error(`Model ${RMBG14_MODEL_ID} returned no output tensor.`);
      }
      return tensorToAlphaMask(outputTensor, refineMask);
    },
  };
}

async function loadBirefnetRunner(): Promise<LoadedSegmentationRunner> {
  try {
    const model = await AutoModel.from_pretrained(BIREFNET_MODEL_ID);
    const processor = await AutoProcessor.from_pretrained(BIREFNET_MODEL_ID);

    return {
      requestedModel: 'birefnet',
      activeModelId: BIREFNET_MODEL_ID,
      refineMask: false,
      inferMask: async (normalizedPng: Buffer) => {
        const image = await RawImage.fromBlob(
          new Blob([new Uint8Array(normalizedPng)], { type: 'image/png' }),
        );
        const { pixel_values } = (await processor(image)) as {
          pixel_values: unknown;
        };

        const sessionInputNames = (
          model as unknown as {
            sessions?: { model?: { inputNames?: string[] } };
          }
        ).sessions?.model?.inputNames;
        const inputKey = sessionInputNames?.[0] ?? 'input_image';

        const outputs = (await model({ [inputKey]: pixel_values })) as Record<
          string,
          RawTensorLike
        >;
        const outputTensor =
          outputs.output_image ??
          outputs.output ??
          outputs.logits ??
          Object.values(outputs)[0];
        if (!outputTensor) {
          throw new Error(`Model ${BIREFNET_MODEL_ID} returned no output tensor.`);
        }
        return tensorToAlphaMask(outputTensor, false);
      },
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.warn(
      `[warn] Could not load ${BIREFNET_MODEL_ID} (${reason}). Falling back to ${RMBG14_MODEL_ID} with refined alpha mask post-processing.`,
    );
    return loadRmbg14Runner('birefnet', true);
  }
}

async function cutoutSingleImage(
  inputPath: string,
  outputPath: string,
  runner: LoadedSegmentationRunner,
): Promise<void> {
  const normalizedPng = await sharp(inputPath)
    .rotate()
    .removeAlpha()
    .png()
    .toBuffer();

  const meta = await sharp(normalizedPng).metadata();
  const width = meta.width;
  const height = meta.height;
  if (!width || !height) {
    throw new Error(`Could not determine dimensions for ${inputPath}`);
  }

  const mask = await runner.inferMask(normalizedPng);

  const resizedAlpha = await sharp(mask.data, {
    raw: {
      width: mask.width,
      height: mask.height,
      channels: 1,
    },
  })
    .resize(width, height, {
      fit: 'fill',
      kernel: 'lanczos3',
    })
    .raw()
    .toBuffer();

  const rgbaPng = await sharp(normalizedPng)
    .removeAlpha()
    .joinChannel(resizedAlpha, {
      raw: {
        width,
        height,
        channels: 1,
      },
    })
    .png()
    .toBuffer();

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, rgbaPng);
}

// ---------------------------------------------------------------------------
// Pipeline & CLI Entrypoint
// ---------------------------------------------------------------------------

export async function runCutoutBottlesCli(
  argv: readonly string[],
  repoRoot: string = process.cwd(),
): Promise<number> {
  const parsed = parseCutoutBottlesArgs(argv);
  if (!parsed.ok) {
    console.error(`Error: ${parsed.error}`);
    console.error(
      'Usage: npm run catalog:cutout-bottles -- [--model rmbg14|birefnet] [--from-qa [path]] [--only-bad-cutout] [--slug <slug>] [--force] [--raw-dir <dir>]',
    );
    return 1;
  }

  const rawDir = path.resolve(repoRoot, parsed.rawDir);
  const needsCutoutDir = path.join(rawDir, 'needs-cutout');
  const originalsDir = path.join(rawDir, 'originals');
  const cutoutsLocalDir = path.join(rawDir, 'cutouts-local');
  const outputZipPath = path.join(rawDir, 'cutouts-done.zip');
  const qaDecisionsPath = path.resolve(repoRoot, parsed.qaDecisionsPath);

  const needsCutoutFiles = scanImageFilesBySlug(needsCutoutDir);
  const originalsFiles = scanImageFilesBySlug(originalsDir);
  const existingCutoutSlugs = scanExistingCutoutSlugs(cutoutsLocalDir);

  let qaDecisions: QaDecisionsInput | null = null;
  if (parsed.fromQa || parsed.onlyBadCutout) {
    if (!fs.existsSync(qaDecisionsPath)) {
      console.error(`Error: QA decisions file not found at ${qaDecisionsPath}`);
      return 1;
    }
    qaDecisions = readQaDecisionsFile(qaDecisionsPath);
  }

  const jobs = planCutoutJobs({
    needsCutoutFiles,
    originalsFiles,
    existingCutoutSlugs,
    qaDecisions,
    options: {
      model: parsed.model,
      modelSpecified: parsed.modelSpecified,
      fromQa: parsed.fromQa,
      onlyBadCutout: parsed.onlyBadCutout,
      slugs: parsed.slugs,
      force: parsed.force,
    },
  });

  if (jobs.length === 0) {
    console.log('No cutout jobs to run (all targeted bottles already have cutouts or no matching inputs found).');
    const bundled = bundleCutoutsDoneZip(cutoutsLocalDir, outputZipPath);
    if (bundled.count > 0) {
      console.log(`Bundled ${bundled.count} existing cutout PNG(s) into ${bundled.zipPath}`);
    }
    return 0;
  }

  const cacheDir = configureHfCacheDir();
  console.log(`HF cache directory: ${cacheDir}`);
  console.log(`Planned ${jobs.length} cutout job(s).`);

  const runnerCache = new Map<CutoutModel, LoadedSegmentationRunner>();
  const getRunner = async (modelKey: CutoutModel): Promise<LoadedSegmentationRunner> => {
    const cached = runnerCache.get(modelKey);
    if (cached) return cached;
    console.log(`Loading segmentation model (${modelKey})...`);
    const loaded =
      modelKey === 'birefnet'
        ? await loadBirefnetRunner()
        : await loadRmbg14Runner('rmbg14', false);
    console.log(
      `Ready: ${loaded.activeModelId}${loaded.refineMask ? ' (refined mask fallback)' : ''}`,
    );
    runnerCache.set(modelKey, loaded);
    return loaded;
  };

  let processedCount = 0;
  let failedCount = 0;

  for (let idx = 0; idx < jobs.length; idx += 1) {
    const job = jobs[idx];
    const outputPath = path.join(cutoutsLocalDir, `${job.slug}.png`);
    try {
      const runner = await getRunner(job.model);
      await cutoutSingleImage(job.inputPath, outputPath, runner);
      processedCount += 1;
      console.log(
        `[${idx + 1}/${jobs.length}] ${job.slug}.png (${job.model}, ${job.reason})`,
      );
    } catch (err) {
      failedCount += 1;
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[ERROR] ${job.slug} (${job.inputPath}): ${msg}`);
    }
  }

  const bundled = bundleCutoutsDoneZip(cutoutsLocalDir, outputZipPath);
  if (bundled.count > 0) {
    console.log(`Bundled ${bundled.count} cutout PNG(s) into ${bundled.zipPath}`);
  }

  console.log(
    `Cutout run complete: ${processedCount} succeeded, ${failedCount} failed, ${bundled.count} bundled in cutouts-done.zip.`,
  );
  return failedCount > 0 ? 1 : 0;
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isDirectExecution =
  entryPath === path.resolve(process.cwd(), 'scripts', 'catalog', 'cutout-bottles.ts');

if (isDirectExecution) {
  runCutoutBottlesCli(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error('Bottle cutout failed:', err);
      process.exit(1);
    });
}
