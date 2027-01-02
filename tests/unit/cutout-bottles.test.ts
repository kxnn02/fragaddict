import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { unzipSync } from 'fflate';
import { env } from '@huggingface/transformers';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_RAW_DIR,
  bundleCutoutsDoneZip,
  configureHfCacheDir,
  parseCutoutBottlesArgs,
  planCutoutJobs,
  type QaDecisionsInput,
} from '../../scripts/catalog/cutout-bottles';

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

describe('parseCutoutBottlesArgs', () => {
  it('returns sensible defaults when called with no arguments', () => {
    const parsed = parseCutoutBottlesArgs([]);
    expect(parsed).toEqual({
      ok: true,
      model: 'rmbg14',
      modelSpecified: false,
      fromQa: false,
      qaDecisionsPath: path.join(DEFAULT_RAW_DIR, 'qa-decisions.json'),
      onlyBadCutout: false,
      slugs: [],
      force: false,
      rawDir: DEFAULT_RAW_DIR,
    });
  });

  it('parses --model, --raw-dir, --force, and repeatable/comma-separated --slug', () => {
    const parsed = parseCutoutBottlesArgs([
      '--model',
      'birefnet',
      '--raw-dir',
      'tmp/raw',
      '--force',
      '--slug',
      'Dior-Sauvage, chanel-bleu',
      '--slug',
      'dior-sauvage',
      '--slug',
      'lattafa-khamrah',
    ]);
    expect(parsed).toEqual({
      ok: true,
      model: 'birefnet',
      modelSpecified: true,
      fromQa: false,
      qaDecisionsPath: path.join('tmp/raw', 'qa-decisions.json'),
      onlyBadCutout: false,
      slugs: ['dior-sauvage', 'chanel-bleu', 'lattafa-khamrah'],
      force: true,
      rawDir: 'tmp/raw',
    });
  });

  it('supports --from-qa with optional path and custom --raw-dir fallback', () => {
    const withDefaultPath = parseCutoutBottlesArgs(['--from-qa', '--raw-dir', 'custom/raw']);
    expect(withDefaultPath.ok).toBe(true);
    if (withDefaultPath.ok) {
      expect(withDefaultPath.fromQa).toBe(true);
      expect(withDefaultPath.qaDecisionsPath).toBe(
        path.join('custom/raw', 'qa-decisions.json'),
      );
    }

    const withExplicitPath = parseCutoutBottlesArgs([
      '--from-qa',
      'artifacts/my-qa.json',
      '--force',
    ]);
    expect(withExplicitPath.ok).toBe(true);
    if (withExplicitPath.ok) {
      expect(withExplicitPath.fromQa).toBe(true);
      expect(withExplicitPath.qaDecisionsPath).toBe('artifacts/my-qa.json');
      expect(withExplicitPath.force).toBe(true);
    }
  });

  it('defaults --only-bad-cutout to model birefnet unless --model is explicitly specified', () => {
    const implicitModel = parseCutoutBottlesArgs(['--only-bad-cutout']);
    expect(implicitModel.ok).toBe(true);
    if (implicitModel.ok) {
      expect(implicitModel.onlyBadCutout).toBe(true);
      expect(implicitModel.model).toBe('birefnet');
      expect(implicitModel.modelSpecified).toBe(false);
    }

    const explicitRmbg = parseCutoutBottlesArgs([
      '--only-bad-cutout',
      '--model',
      'rmbg14',
    ]);
    expect(explicitRmbg.ok).toBe(true);
    if (explicitRmbg.ok) {
      expect(explicitRmbg.onlyBadCutout).toBe(true);
      expect(explicitRmbg.model).toBe('rmbg14');
      expect(explicitRmbg.modelSpecified).toBe(true);
    }
  });

  it('rejects invalid or incomplete arguments', () => {
    expect(parseCutoutBottlesArgs(['--unknown']).ok).toBe(false);
    expect(parseCutoutBottlesArgs(['--model']).ok).toBe(false);
    expect(parseCutoutBottlesArgs(['--model', 'u2net']).ok).toBe(false);
    expect(parseCutoutBottlesArgs(['--slug']).ok).toBe(false);
    expect(parseCutoutBottlesArgs(['--raw-dir']).ok).toBe(false);
  });
});

describe('planCutoutJobs', () => {
  const needsCutoutFiles = {
    'bottle-a': '/raw/needs-cutout/bottle-a.jpg',
    'bottle-b': '/raw/needs-cutout/bottle-b.webp',
    'bottle-c': '/raw/needs-cutout/bottle-c.png',
  };

  const originalsFiles = {
    'bottle-a': '/raw/originals/bottle-a.jpg',
    'bottle-b': '/raw/originals/bottle-b.webp',
    'bottle-d': '/raw/originals/bottle-d.jpg',
  };

  it('skips existing cutouts in resumable default mode and overwrites with --force', () => {
    const resumableJobs = planCutoutJobs({
      needsCutoutFiles,
      originalsFiles,
      existingCutoutSlugs: ['bottle-a'],
      options: {
        model: 'rmbg14',
        fromQa: false,
        onlyBadCutout: false,
        slugs: [],
        force: false,
      },
    });

    expect(resumableJobs).toEqual([
      {
        slug: 'bottle-b',
        inputPath: '/raw/needs-cutout/bottle-b.webp',
        model: 'rmbg14',
        reason: 'new',
      },
      {
        slug: 'bottle-c',
        inputPath: '/raw/needs-cutout/bottle-c.png',
        model: 'rmbg14',
        reason: 'new',
      },
    ]);

    const forcedJobs = planCutoutJobs({
      needsCutoutFiles,
      originalsFiles,
      existingCutoutSlugs: ['bottle-a'],
      options: {
        model: 'rmbg14',
        fromQa: false,
        onlyBadCutout: false,
        slugs: [],
        force: true,
      },
    });

    expect(forcedJobs).toEqual([
      {
        slug: 'bottle-a',
        inputPath: '/raw/needs-cutout/bottle-a.jpg',
        model: 'rmbg14',
        reason: 'force',
      },
      {
        slug: 'bottle-b',
        inputPath: '/raw/needs-cutout/bottle-b.webp',
        model: 'rmbg14',
        reason: 'new',
      },
      {
        slug: 'bottle-c',
        inputPath: '/raw/needs-cutout/bottle-c.png',
        model: 'rmbg14',
        reason: 'new',
      },
    ]);
  });

  it('targets bad-cutout slugs with birefnet in --only-bad-cutout mode, falling back to originals/', () => {
    const qaDecisions: QaDecisionsInput = {
      version: 1,
      decisions: {
        'bottle-a': { status: 'approved', framing: 'png' },
        'bottle-b': { status: 'rejected', framing: 'png', reason: 'bad-cutout' },
        'bottle-d': { status: 'rejected', framing: 'png', reason: 'bad-cutout' },
        'bottle-missing': { status: 'rejected', framing: 'png', reason: 'bad-cutout' },
      },
    };

    const jobs = planCutoutJobs({
      needsCutoutFiles,
      originalsFiles,
      existingCutoutSlugs: ['bottle-a', 'bottle-b', 'bottle-d'],
      qaDecisions,
      options: {
        model: 'birefnet',
        modelSpecified: false,
        fromQa: false,
        onlyBadCutout: true,
        slugs: [],
        force: false,
      },
    });

    expect(jobs).toEqual([
      {
        slug: 'bottle-b',
        inputPath: '/raw/needs-cutout/bottle-b.webp',
        model: 'birefnet',
        reason: 'bad-cutout',
      },
      {
        slug: 'bottle-d',
        inputPath: '/raw/originals/bottle-d.jpg',
        model: 'birefnet',
        reason: 'bad-cutout',
      },
    ]);
  });

  it('combines new bottles (rmbg14) and bad-cutout repairs (birefnet) in --from-qa mode', () => {
    const qaDecisions: QaDecisionsInput = {
      version: 1,
      decisions: {
        'bottle-a': { status: 'approved', framing: 'png' },
        'bottle-b': { status: 'rejected', framing: 'png', reason: 'bad-cutout' },
        'bottle-d': { status: 'rejected', framing: 'png', reason: 'bad-cutout' },
      },
    };

    const jobs = planCutoutJobs({
      needsCutoutFiles,
      originalsFiles,
      existingCutoutSlugs: ['bottle-a', 'bottle-b', 'bottle-d'],
      qaDecisions,
      options: {
        model: 'rmbg14',
        modelSpecified: false,
        fromQa: true,
        onlyBadCutout: false,
        slugs: [],
        force: false,
      },
    });

    // bottle-a is already cut out and approved -> skipped
    // bottle-b is marked bad-cutout -> repaired with birefnet (overwriting existing)
    // bottle-c is new in needs-cutout/ -> cut out with rmbg14
    // bottle-d is marked bad-cutout and only in originals/ -> repaired with birefnet
    expect(jobs).toEqual([
      {
        slug: 'bottle-b',
        inputPath: '/raw/needs-cutout/bottle-b.webp',
        model: 'birefnet',
        reason: 'bad-cutout',
      },
      {
        slug: 'bottle-c',
        inputPath: '/raw/needs-cutout/bottle-c.png',
        model: 'rmbg14',
        reason: 'new',
      },
      {
        slug: 'bottle-d',
        inputPath: '/raw/originals/bottle-d.jpg',
        model: 'birefnet',
        reason: 'bad-cutout',
      },
    ]);
  });

  it('filters to explicit --slug targets and falls back to originals/ when needed', () => {
    const jobs = planCutoutJobs({
      needsCutoutFiles,
      originalsFiles,
      existingCutoutSlugs: ['bottle-a'],
      options: {
        model: 'birefnet',
        modelSpecified: true,
        fromQa: false,
        onlyBadCutout: false,
        slugs: ['bottle-a', 'bottle-d', 'nonexistent'],
        force: false,
      },
    });

    // bottle-a skipped because it already exists and --force is false
    expect(jobs).toEqual([
      {
        slug: 'bottle-d',
        inputPath: '/raw/originals/bottle-d.jpg',
        model: 'birefnet',
        reason: 'explicit',
      },
    ]);

    const forcedSlugJobs = planCutoutJobs({
      needsCutoutFiles,
      originalsFiles,
      existingCutoutSlugs: ['bottle-a'],
      options: {
        model: 'birefnet',
        modelSpecified: true,
        fromQa: false,
        onlyBadCutout: false,
        slugs: ['bottle-a'],
        force: true,
      },
    });

    expect(forcedSlugJobs).toEqual([
      {
        slug: 'bottle-a',
        inputPath: '/raw/needs-cutout/bottle-a.jpg',
        model: 'birefnet',
        reason: 'force',
      },
    ]);
  });
});

describe('bundleCutoutsDoneZip & configureHfCacheDir', () => {
  it('bundles all PNG cutouts from cutouts-local/ into cutouts-done.zip', () => {
    const rawDir = makeTempDir('fragaddict-cutout-zip-');
    const cutoutsLocalDir = path.join(rawDir, 'cutouts-local');
    const outputZipPath = path.join(rawDir, 'cutouts-done.zip');
    fs.mkdirSync(cutoutsLocalDir, { recursive: true });

    const pngA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x01, 0x02]);
    const pngB = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x03, 0x04, 0x05]);
    fs.writeFileSync(path.join(cutoutsLocalDir, 'zeta-scent.png'), pngB);
    fs.writeFileSync(path.join(cutoutsLocalDir, 'alpha-scent.png'), pngA);
    fs.writeFileSync(path.join(cutoutsLocalDir, 'README.txt'), 'ignore me');
    fs.writeFileSync(path.join(cutoutsLocalDir, '.hidden.png'), pngA);

    const result = bundleCutoutsDoneZip(cutoutsLocalDir, outputZipPath);

    expect(result.count).toBe(2);
    expect(result.slugs).toEqual(['alpha-scent', 'zeta-scent']);
    expect(fs.existsSync(outputZipPath)).toBe(true);

    const extracted = unzipSync(new Uint8Array(fs.readFileSync(outputZipPath)));
    expect(Object.keys(extracted).sort()).toEqual([
      'alpha-scent.png',
      'zeta-scent.png',
    ]);
    expect(Buffer.from(extracted['alpha-scent.png'])).toEqual(pngA);
    expect(Buffer.from(extracted['zeta-scent.png'])).toEqual(pngB);
  });

  it('returns count 0 without creating a zip when cutouts-local/ is missing or empty', () => {
    const rawDir = makeTempDir('fragaddict-cutout-empty-');
    const missingDir = path.join(rawDir, 'cutouts-local');
    const outputZipPath = path.join(rawDir, 'cutouts-done.zip');

    const result = bundleCutoutsDoneZip(missingDir, outputZipPath);
    expect(result).toEqual({
      count: 0,
      zipPath: outputZipPath,
      slugs: [],
    });
    expect(fs.existsSync(outputZipPath)).toBe(false);
  });

  it('configures Hugging Face cacheDir under os.tmpdir()/hf-cache for Windows MAX_PATH safety', () => {
    const cacheDir = configureHfCacheDir();
    expect(cacheDir).toBe(path.join(os.tmpdir(), 'hf-cache'));
    expect(env.cacheDir).toBe(cacheDir);
    expect(fs.existsSync(cacheDir)).toBe(true);
  });
});
