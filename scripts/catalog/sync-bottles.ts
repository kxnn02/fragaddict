import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { eq, inArray } from 'drizzle-orm';
import { createDb } from '@/db';
import { fragrances } from '@/db/schema';
import {
  normalizeR2PublicBaseUrl,
  parseBottleManifestJson,
  planBottleImageSync,
  type BottleImageSyncPlan,
} from '@/domain/bottle-manifest';

export { planBottleImageSync };

export type SyncBottlesCliArgs =
  | {
      ok: true;
      dryRun: boolean;
      manifestPath?: string;
    }
  | {
      ok: false;
      error: string;
    };

export function parseSyncBottlesArgs(argv: readonly string[]): SyncBottlesCliArgs {
  let dryRun = false;
  let manifestPath: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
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

  return { ok: true, dryRun, manifestPath };
}

export function formatSyncSummary(
  plan: BottleImageSyncPlan,
  dryRun: boolean,
): string {
  const prefix = dryRun ? '[dry-run] ' : '';
  const { updated, reverted, unchanged, skippedMissingSlug } = plan.summary;
  return `${prefix}Bottle image sync summary: updated=${updated}, reverted=${reverted}, unchanged=${unchanged}, skipped-missing-slug=${skippedMissingSlug}`;
}

export async function runSyncBottlesCli(
  argv: readonly string[],
  env: Record<string, string | undefined> = process.env,
  repoRoot: string = process.cwd(),
): Promise<number> {
  const parsedArgs = parseSyncBottlesArgs(argv);
  if (!parsedArgs.ok) {
    console.error(`Error: ${parsedArgs.error}`);
    console.error(
      'Usage: npm run catalog:sync-bottles -- [--dry-run] [--manifest <path>]',
    );
    return 1;
  }

  const manifestFile = parsedArgs.manifestPath
    ? path.resolve(repoRoot, parsedArgs.manifestPath)
    : path.join(repoRoot, 'data', 'bottle-manifest.json');

  if (!fs.existsSync(manifestFile)) {
    console.error(`Error: Manifest file not found at ${manifestFile}`);
    return 1;
  }

  const manifest = parseBottleManifestJson(fs.readFileSync(manifestFile, 'utf8'));
  const excludedSet = new Set(manifest.excludedSlugs);
  const hasActiveBottles = Object.keys(manifest.bottles).some(
    (slug) => !excludedSet.has(slug),
  );
  if (hasActiveBottles && !normalizeR2PublicBaseUrl(env.R2_PUBLIC_BASE_URL)) {
    console.error(
      'Error: R2_PUBLIC_BASE_URL must be configured when data/bottle-manifest.json contains bottle entries.',
    );
    return 1;
  }

  const targetSlugs = Array.from(
    new Set([...manifest.excludedSlugs, ...Object.keys(manifest.bottles)]),
  );

  if (targetSlugs.length === 0) {
    const emptyPlan = planBottleImageSync(manifest, env.R2_PUBLIC_BASE_URL, []);
    console.log(formatSyncSummary(emptyPlan, parsedArgs.dryRun));
    return 0;
  }

  const handle = createDb(env.DATABASE_URL);
  try {
    const existingRows = await handle.db
      .select({
        id: fragrances.id,
        slug: fragrances.slug,
        imageUrl: fragrances.imageUrl,
        imageFraming: fragrances.imageFraming,
        imageWidePad: fragrances.imageWidePad,
        imageSoftBg: fragrances.imageSoftBg,
      })
      .from(fragrances)
      .where(inArray(fragrances.slug, targetSlugs));

    const plan = planBottleImageSync(
      manifest,
      env.R2_PUBLIC_BASE_URL,
      existingRows,
    );

    if (!parsedArgs.dryRun && plan.operations.length > 0) {
      const now = new Date();
      await handle.db.transaction(async (tx) => {
        for (const op of plan.operations) {
          await tx
            .update(fragrances)
            .set({
              imageUrl: op.next.imageUrl,
              imageFraming: op.next.imageFraming,
              imageWidePad: op.next.imageWidePad,
              imageSoftBg: op.next.imageSoftBg,
              updatedAt: now,
            })
            .where(eq(fragrances.id, op.id));
        }
      });
    }

    console.log(formatSyncSummary(plan, parsedArgs.dryRun));
    return 0;
  } finally {
    await handle.pool.end();
  }
}

async function main() {
  if (!process.env.DATABASE_URL || !process.env.R2_PUBLIC_BASE_URL) {
    dotenv.config({ path: '.env.local' });
  }

  const exitCode = await runSyncBottlesCli(process.argv.slice(2), process.env);
  process.exit(exitCode);
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isDirectExecution =
  entryPath === path.resolve(process.cwd(), 'scripts', 'catalog', 'sync-bottles.ts');

if (isDirectExecution) {
  main().catch((err) => {
    console.error('Bottle image sync failed:', err);
    process.exit(1);
  });
}
