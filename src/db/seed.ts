import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  CONCENTRATIONS,
  DISCOVER_FEATURED_ORDER,
  HOUSE_ORIGIN_TIERS,
  PRICE_TIERS,
  canonicalizeUuidPair,
  type ImageFraming,
} from '@/domain/catalog';
import {
  STARTER_FRAGRANCE_ALIASES,
  formatAliasesText,
} from '@/domain/catalog-search';
import { createDb, type AppDatabase } from './index';
import { fragrances, houses, inspiredByLinks, similarityVotes } from './schema';

const SeedHouseSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  originTier: z.enum(HOUSE_ORIGIN_TIERS),
  country: z.string().min(1),
  foundedYear: z.number().int().nullable(),
  summary: z.string().min(1),
  whereToSniff: z.array(z.string()),
  sources: z.array(z.string()),
});

const SeedFragranceSchema = z.object({
  slug: z.string().min(1),
  houseSlug: z.string().min(1),
  name: z.string().min(1),
  concentration: z.enum(CONCENTRATIONS),
  launchYear: z.number().int().nullable(),
  priceTier: z.enum(PRICE_TIERS),
  originTier: z.enum(HOUSE_ORIGIN_TIERS),
  accords: z.array(z.string()),
  notes: z.object({
    top: z.array(z.string()),
    heart: z.array(z.string()),
    base: z.array(z.string()),
  }),
  description: z.string().min(1),
  whereToSniff: z.string().nullable().optional(),
  imageMode: z.string(),
  referenceImageUrl: z.string().nullable().optional(),
  sources: z.array(z.string()),
  needsSpotCheck: z.boolean(),
  spotCheckNote: z.string().nullable(),
});

const SeedInspiredByLinkSchema = z.object({
  id: z.string().min(1),
  inspiredFragranceSlug: z.string().min(1),
  originalFragranceSlug: z.string().min(1),
  linkVerified: z.boolean(),
  verificationNote: z.string().nullable().optional(),
});

const SeedSimilarityVoteSchema = z.object({
  id: z.string().min(1),
  fragranceSlugA: z.string().min(1),
  fragranceSlugB: z.string().min(1),
  rationale: z.string().min(1),
});

const PrototypeSeedSchema = z.object({
  houses: z.array(SeedHouseSchema),
  fragrances: z.array(SeedFragranceSchema),
  inspiredByLinks: z.array(SeedInspiredByLinkSchema),
  similarityVotes: z.array(SeedSimilarityVoteSchema),
});

// Intentionally excluded retailer-watermarked image (renders as typographic fallback).
const EXCLUDED_WATERMARK_SLUGS = new Set(['rasasi-hawas-for-him']);
const COVER_PHOTO_SLUGS = new Set(['scent-therapy-woody-sage']);
const WIDE_PAD_SLUGS = new Set([
  'lattafa-khamrah',
  'wren-atelier-smoky-gourmand',
  'creed-aventus',
]);
const SOFT_BG_SLUGS = new Set([
  'wren-atelier-smoky-gourmand',
  'afnan-supremacy-not-only-intense',
  'creed-aventus',
  'sol-de-janeiro-cheirosa-62',
]);

function resolveBottleAsset(slug: string, repoRoot: string): {
  imageUrl: string | null;
  imageFraming: ImageFraming;
  imageWidePad: boolean;
  imageSoftBg: boolean;
} {
  if (EXCLUDED_WATERMARK_SLUGS.has(slug)) {
    return {
      imageUrl: null,
      imageFraming: 'typographic',
      imageWidePad: false,
      imageSoftBg: false,
    };
  }

  const bottlesDir = path.join(repoRoot, 'public', 'bottles');
  for (const ext of ['.jpg', '.png', '.webp']) {
    const candidate = path.join(bottlesDir, `${slug}${ext}`);
    if (fs.existsSync(candidate) && fs.statSync(candidate).size > 0) {
      const imageFraming: ImageFraming = COVER_PHOTO_SLUGS.has(slug)
        ? 'cover'
        : ext === '.png'
          ? 'png'
          : 'cutout';

      return {
        imageUrl: `/bottles/${slug}${ext}`,
        imageFraming,
        imageWidePad: WIDE_PAD_SLUGS.has(slug),
        imageSoftBg: SOFT_BG_SLUGS.has(slug),
      };
    }
  }

  return {
    imageUrl: null,
    imageFraming: 'typographic',
    imageWidePad: false,
    imageSoftBg: false,
  };
}

export type SeedCounts = {
  houses: number;
  fragrances: number;
  inspiredByLinks: number;
  similarityVotes: number;
};

export async function seedCatalog(targetDb: AppDatabase): Promise<SeedCounts> {
  const repoRoot = process.cwd();
  const seedPath = path.join(repoRoot, 'data', 'prototype-seed.json');
  const rawSeed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
  const seed = PrototypeSeedSchema.parse(rawSeed);

  const houseIdBySlug = new Map<string, string>();
  for (const house of seed.houses) {
    const [row] = await targetDb
      .insert(houses)
      .values({
        slug: house.slug,
        name: house.name,
        originTier: house.originTier,
        country: house.country,
        foundedYear: house.foundedYear,
        summary: house.summary,
        whereToSniff: house.whereToSniff,
        sources: house.sources,
      })
      .onConflictDoUpdate({
        target: houses.slug,
        set: {
          name: house.name,
          originTier: house.originTier,
          country: house.country,
          foundedYear: house.foundedYear,
          summary: house.summary,
          whereToSniff: house.whereToSniff,
          sources: house.sources,
          updatedAt: new Date(),
        },
      })
      .returning({ id: houses.id, slug: houses.slug });

    houseIdBySlug.set(row.slug, row.id);
  }

  const fragranceIdBySlug = new Map<string, string>();
  for (const frag of seed.fragrances) {
    const houseId = houseIdBySlug.get(frag.houseSlug);
    if (!houseId) {
      throw new Error(`Missing house "${frag.houseSlug}" for fragrance "${frag.slug}".`);
    }

    const featuredIdx = DISCOVER_FEATURED_ORDER.indexOf(frag.slug);
    const featuredOrder = featuredIdx === -1 ? 999 : featuredIdx;
    const asset = resolveBottleAsset(frag.slug, repoRoot);
    const aliases = [...(STARTER_FRAGRANCE_ALIASES[frag.slug] ?? [])];
    const aliasesText = formatAliasesText(aliases);

    const [row] = await targetDb
      .insert(fragrances)
      .values({
        slug: frag.slug,
        houseId,
        name: frag.name,
        aliases,
        aliasesText,
        concentration: frag.concentration,
        launchYear: frag.launchYear,
        priceTier: frag.priceTier,
        accords: frag.accords,
        notes: frag.notes,
        description: frag.description,
        whereToSniff: frag.whereToSniff ?? null,
        imageUrl: asset.imageUrl,
        imageFraming: asset.imageFraming,
        imageWidePad: asset.imageWidePad,
        imageSoftBg: asset.imageSoftBg,
        needsSpotCheck: frag.needsSpotCheck,
        spotCheckNote: frag.spotCheckNote,
        sources: frag.sources,
        featuredOrder,
        status: 'published',
      })
      .onConflictDoUpdate({
        target: fragrances.slug,
        set: {
          houseId,
          name: frag.name,
          aliases,
          aliasesText,
          concentration: frag.concentration,
          launchYear: frag.launchYear,
          priceTier: frag.priceTier,
          accords: frag.accords,
          notes: frag.notes,
          description: frag.description,
          whereToSniff: frag.whereToSniff ?? null,
          imageUrl: asset.imageUrl,
          imageFraming: asset.imageFraming,
          imageWidePad: asset.imageWidePad,
          imageSoftBg: asset.imageSoftBg,
          needsSpotCheck: frag.needsSpotCheck,
          spotCheckNote: frag.spotCheckNote,
          sources: frag.sources,
          featuredOrder,
          status: 'published',
          updatedAt: new Date(),
        },
      })
      .returning({ id: fragrances.id, slug: fragrances.slug });

    fragranceIdBySlug.set(row.slug, row.id);
  }

  for (const link of seed.inspiredByLinks) {
    const inspiredFragranceId = fragranceIdBySlug.get(link.inspiredFragranceSlug);
    const originalFragranceId = fragranceIdBySlug.get(link.originalFragranceSlug);
    if (!inspiredFragranceId || !originalFragranceId) {
      throw new Error(`Missing fragrance for inspired-by link "${link.id}".`);
    }

    await targetDb
      .insert(inspiredByLinks)
      .values({
        inspiredFragranceId,
        originalFragranceId,
        linkVerified: link.linkVerified,
        verificationNote: link.verificationNote ?? null,
      })
      .onConflictDoUpdate({
        target: [inspiredByLinks.inspiredFragranceId, inspiredByLinks.originalFragranceId],
        set: {
          linkVerified: link.linkVerified,
          verificationNote: link.verificationNote ?? null,
        },
      });
  }

  // Synthetic prototype similarity vote counts are intentionally NOT seeded as live votes.
  for (const sim of seed.similarityVotes) {
    const idA = fragranceIdBySlug.get(sim.fragranceSlugA);
    const idB = fragranceIdBySlug.get(sim.fragranceSlugB);
    if (!idA || !idB) {
      throw new Error(`Missing fragrance for similarity vote "${sim.id}".`);
    }

    const [fragranceAId, fragranceBId] = canonicalizeUuidPair(idA, idB);
    await targetDb
      .insert(similarityVotes)
      .values({
        fragranceAId,
        fragranceBId,
        rationale: sim.rationale,
        voteCount: 0,
      })
      .onConflictDoUpdate({
        target: [similarityVotes.fragranceAId, similarityVotes.fragranceBId],
        set: {
          rationale: sim.rationale,
          updatedAt: new Date(),
        },
      });
  }

  const [houseCount] = await targetDb
    .select({ count: sql<number>`count(*)::int` })
    .from(houses);
  const [fragranceCount] = await targetDb
    .select({ count: sql<number>`count(*)::int` })
    .from(fragrances);
  const [linkCount] = await targetDb
    .select({ count: sql<number>`count(*)::int` })
    .from(inspiredByLinks);
  const [similarityCount] = await targetDb
    .select({ count: sql<number>`count(*)::int` })
    .from(similarityVotes);

  return {
    houses: houseCount.count,
    fragrances: fragranceCount.count,
    inspiredByLinks: linkCount.count,
    similarityVotes: similarityCount.count,
  };
}

async function main() {
  if (!process.env.DATABASE_URL) {
    dotenv.config({ path: '.env.local' });
  }

  const handle = createDb(process.env.DATABASE_URL);
  try {
    const counts = await seedCatalog(handle.db);
    console.log(
      `Seeded catalog: ${counts.houses} houses, ${counts.fragrances} fragrances, ${counts.inspiredByLinks} inspired-by links, ${counts.similarityVotes} similarity pairs`,
    );
  } finally {
    await handle.pool.end();
  }
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isDirectExecution =
  entryPath === path.resolve(process.cwd(), 'src', 'db', 'seed.ts');

if (isDirectExecution) {
  main().catch((err) => {
    console.error('Failed to seed catalog:', err);
    process.exit(1);
  });
}
