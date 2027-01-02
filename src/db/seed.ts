import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  parseBottleManifestJson,
  resolveBottleFromManifest,
  TYPOGRAPHIC_BOTTLE_ASSET,
  type BottleManifest,
  type ResolvedBottleAsset,
} from '@/domain/bottle-manifest';
import {
  CONCENTRATIONS,
  DISCOVER_FEATURED_ORDER,
  HOUSE_ORIGIN_TIERS,
  PRICE_TIERS,
  canonicalizeUuidPair,
  type ImageFraming,
  type PriceTier,
  type WearContext,
} from '@/domain/catalog';
import {
  STARTER_FRAGRANCE_ALIASES,
  formatAliasesText,
} from '@/domain/catalog-search';
import {
  BOTTLE_FORMATS,
  SHELF_STATUSES,
  normalizeCollectorHandle,
} from '@/domain/shelf';
import { createDb, type AppDatabase } from './index';
import { syncPublishedFragranceEmbeddings } from './queries/copilot';
import { buildPublicOwnedShelfSnapshot } from './queries/recs';
import {
  collectors,
  fragrances,
  houses,
  inspiredByLinks,
  recReplies,
  recReplyFragrances,
  recRequests,
  shelfEntries,
  similarityVotes,
} from './schema';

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

const SeedShelfEntrySchema = z.object({
  fragranceSlug: z.string().min(1),
  status: z.enum(SHELF_STATUSES),
  bottleFormat: z.enum(BOTTLE_FORMATS),
  personalRating: z.number().int().min(1).max(5).nullable(),
  privateNote: z.string().nullable().optional(),
});

const SeedCollectorSchema = z.object({
  handle: z.string().min(1),
  displayName: z.string().min(1),
  location: z.string().nullable().optional(),
  bio: z.string().nullable().optional(),
  shelfEntries: z.array(SeedShelfEntrySchema),
});

const PrototypeSeedSchema = z.object({
  houses: z.array(SeedHouseSchema),
  fragrances: z.array(SeedFragranceSchema),
  inspiredByLinks: z.array(SeedInspiredByLinkSchema),
  similarityVotes: z.array(SeedSimilarityVoteSchema),
  sampleCollectors: z.array(SeedCollectorSchema),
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

export type ResolveBottleAssetOptions = {
  manifest?: BottleManifest;
  r2PublicBaseUrl?: string | null;
};

export function loadBottleManifest(repoRoot: string = process.cwd()): BottleManifest {
  const manifestPath = path.join(repoRoot, 'data', 'bottle-manifest.json');
  const raw = fs.readFileSync(manifestPath, 'utf8');
  return parseBottleManifestJson(raw);
}

export function resolveBottleAsset(
  slug: string,
  repoRoot: string,
  options?: ResolveBottleAssetOptions,
): ResolvedBottleAsset {
  const manifest = options?.manifest;
  const r2PublicBaseUrl =
    options && 'r2PublicBaseUrl' in options
      ? options.r2PublicBaseUrl
      : process.env.R2_PUBLIC_BASE_URL;

  if (manifest) {
    const fromManifest = resolveBottleFromManifest(slug, manifest, r2PublicBaseUrl);
    if (fromManifest !== null) {
      return fromManifest;
    }
  } else if (EXCLUDED_WATERMARK_SLUGS.has(slug)) {
    return { ...TYPOGRAPHIC_BOTTLE_ASSET };
  }

  const bottlesDir = path.join(repoRoot, 'public', 'bottles');
  for (const ext of ['.png', '.webp', '.jpg']) {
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

  return { ...TYPOGRAPHIC_BOTTLE_ASSET };
}

export type SeedCounts = {
  houses: number;
  fragrances: number;
  inspiredByLinks: number;
  similarityVotes: number;
  collectors: number;
  shelfEntries: number;
  recRequests: number;
  recReplies: number;
};

type StarterRecRequestSeed = {
  id: string;
  collectorHandle: string;
  prompt: string;
  wearContext: WearContext;
  priceTier: PriceTier;
  preferredNotes: string[];
  avoidedNotes: string[];
  createdAtIso: string;
  replies: Array<{
    id: string;
    collectorHandle: string;
    explanation: string;
    fragranceSlugs: string[];
    isPicked: boolean;
    createdAtIso: string;
  }>;
};

const STARTER_REC_REQUESTS: readonly StarterRecRequestSeed[] = [
  {
    id: 'a5000001-0000-4000-8000-000000000001',
    collectorHandle: 'mikoscent',
    prompt:
      'Need a clean daily driver that survives a humid BGC commute and stays polite in cold office aircon.',
    wearContext: 'Commute / Heat',
    priceTier: '₱₱',
    preferredNotes: ['sea salt', 'sage', 'crisp citrus'],
    avoidedNotes: ['heavy oud', 'syrupy vanilla'],
    createdAtIso: '2026-04-12T02:00:00.000Z',
    replies: [
      {
        id: 'a5000001-0000-4000-8001-000000000001',
        collectorHandle: 'claire.sniffs',
        explanation:
          'Woody Sage cuts cleanly through midday Manila humidity without cloying once you step into freezing office aircon. Ulan is a softer petrichor backup when you want something ultra-local and understated.',
        fragranceSlugs: ['scent-therapy-woody-sage', 'simoy-ng-haraya-ulan'],
        isPicked: false,
        createdAtIso: '2026-04-12T04:30:00.000Z',
      },
    ],
  },
  {
    id: 'a5000002-0000-4000-8000-000000000002',
    collectorHandle: 'claire.sniffs',
    prompt:
      'Looking for a quiet signature scent for Makati boardrooms that stays crisp through an 8-hour workday.',
    wearContext: 'Aircon / Office',
    priceTier: '₱₱₱',
    preferredNotes: ['cedar', 'grapefruit', 'clean musk'],
    avoidedNotes: ['heavy smoke'],
    createdAtIso: '2026-04-11T08:00:00.000Z',
    replies: [
      {
        id: 'a5000002-0000-4000-8001-000000000001',
        collectorHandle: 'jelo.fragcom',
        explanation:
          'Bleu de Chanel EDP is the gold standard for cold Makati boardrooms—polished citrus-woody trail with reliable 7–8h longevity. Pair a 10ml decant of Wood Sage & Sea Salt for lighter Fridays.',
        fragranceSlugs: ['chanel-bleu-de-chanel-edp', 'jo-malone-wood-sage-sea-salt'],
        isPicked: true,
        createdAtIso: '2026-04-11T10:15:00.000Z',
      },
    ],
  },
  {
    id: 'a5000003-0000-4000-8000-000000000003',
    collectorHandle: 'jelo.fragcom',
    prompt:
      'Best cozy date-night pick for Poblacion evenings or cool Tagaytay weekends under ₱3,000?',
    wearContext: 'Night Out / Date',
    priceTier: '₱₱',
    preferredNotes: ['warm spice', 'vanilla', 'praline'],
    avoidedNotes: ['sharp aquatics'],
    createdAtIso: '2026-04-10T11:30:00.000Z',
    replies: [],
  },
];

export type SeedCatalogOptions = {
  /** Relative or absolute path to seed JSON file. Defaults to data/prototype-seed.json. */
  seedFile?: string;
};

export async function seedCatalog(
  targetDb: AppDatabase,
  options?: SeedCatalogOptions,
): Promise<SeedCounts> {
  const repoRoot = process.cwd();
  const configuredSeed = options?.seedFile || process.env.CATALOG_SEED_FILE;
  const seedPath = configuredSeed
    ? path.resolve(repoRoot, configuredSeed)
    : path.join(repoRoot, 'data', 'prototype-seed.json');
  const rawSeed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
  const seed = PrototypeSeedSchema.parse(rawSeed);
  const bottleManifest = loadBottleManifest(repoRoot);
  const r2PublicBaseUrl = process.env.R2_PUBLIC_BASE_URL;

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
    const asset = resolveBottleAsset(frag.slug, repoRoot, {
      manifest: bottleManifest,
      r2PublicBaseUrl,
    });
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

  const collectorIdByHandle = new Map<string, string>();
  for (const collector of seed.sampleCollectors) {
    const normalizedHandle = normalizeCollectorHandle(collector.handle);
    const [collectorRow] = await targetDb
      .insert(collectors)
      .values({
        handle: normalizedHandle,
        role: 'collector',
        displayName: collector.displayName,
        location: collector.location ?? null,
        bio: collector.bio ?? null,
      })
      .onConflictDoUpdate({
        target: collectors.handle,
        set: {
          displayName: collector.displayName,
          location: collector.location ?? null,
          bio: collector.bio ?? null,
          updatedAt: new Date(),
        },
      })
      .returning({ id: collectors.id });

    collectorIdByHandle.set(normalizedHandle, collectorRow.id);

    let ownedRank = 0;
    for (let idx = 0; idx < collector.shelfEntries.length; idx += 1) {
      const entry = collector.shelfEntries[idx];
      const fragranceId = fragranceIdBySlug.get(entry.fragranceSlug);
      if (!fragranceId) {
        throw new Error(
          `Missing fragrance "${entry.fragranceSlug}" for collector "${normalizedHandle}".`,
        );
      }

      const isSignatureTray = entry.status === 'Owned' && ownedRank < 4;
      if (entry.status === 'Owned') {
        ownedRank += 1;
      }

      await targetDb
        .insert(shelfEntries)
        .values({
          collectorId: collectorRow.id,
          fragranceId,
          status: entry.status,
          bottleFormat: entry.bottleFormat,
          personalRating: entry.personalRating,
          privateNote: entry.privateNote ?? null,
          displayOrder: idx,
          isSignatureTray,
        })
        .onConflictDoUpdate({
          target: [shelfEntries.collectorId, shelfEntries.fragranceId],
          set: {
            status: entry.status,
            bottleFormat: entry.bottleFormat,
            personalRating: entry.personalRating,
            privateNote: entry.privateNote ?? null,
            displayOrder: idx,
            isSignatureTray,
            updatedAt: new Date(),
          },
        });
    }
  }

  for (const recSeed of STARTER_REC_REQUESTS) {
    const requesterId = collectorIdByHandle.get(recSeed.collectorHandle);
    if (!requesterId) {
      throw new Error(
        `Missing collector "${recSeed.collectorHandle}" for starter Rec Request "${recSeed.id}".`,
      );
    }

    const shelfSnapshot = await buildPublicOwnedShelfSnapshot(requesterId, targetDb);
    const createdAt = new Date(recSeed.createdAtIso);

    await targetDb
      .insert(recRequests)
      .values({
        id: recSeed.id,
        collectorId: requesterId,
        prompt: recSeed.prompt,
        wearContext: recSeed.wearContext,
        priceTier: recSeed.priceTier,
        preferredNotes: recSeed.preferredNotes,
        avoidedNotes: recSeed.avoidedNotes,
        shelfSnapshot,
        status: 'open',
        createdAt,
        updatedAt: createdAt,
      })
      .onConflictDoUpdate({
        target: recRequests.id,
        set: {
          collectorId: requesterId,
          prompt: recSeed.prompt,
          wearContext: recSeed.wearContext,
          priceTier: recSeed.priceTier,
          preferredNotes: recSeed.preferredNotes,
          avoidedNotes: recSeed.avoidedNotes,
          shelfSnapshot,
          status: 'open',
        },
      });

    for (const replySeed of recSeed.replies) {
      const responderId = collectorIdByHandle.get(replySeed.collectorHandle);
      if (!responderId) {
        throw new Error(
          `Missing collector "${replySeed.collectorHandle}" for starter Rec Reply "${replySeed.id}".`,
        );
      }

      const replyCreatedAt = new Date(replySeed.createdAtIso);
      await targetDb
        .insert(recReplies)
        .values({
          id: replySeed.id,
          recRequestId: recSeed.id,
          collectorId: responderId,
          explanation: replySeed.explanation,
          isPicked: replySeed.isPicked,
          pickedAt: replySeed.isPicked ? replyCreatedAt : null,
          status: 'visible',
          createdAt: replyCreatedAt,
          updatedAt: replyCreatedAt,
        })
        .onConflictDoUpdate({
          target: recReplies.id,
          set: {
            recRequestId: recSeed.id,
            collectorId: responderId,
            explanation: replySeed.explanation,
            isPicked: replySeed.isPicked,
            pickedAt: replySeed.isPicked ? replyCreatedAt : null,
            status: 'visible',
          },
        });

      for (let idx = 0; idx < replySeed.fragranceSlugs.length; idx += 1) {
        const fragId = fragranceIdBySlug.get(replySeed.fragranceSlugs[idx]);
        if (!fragId) {
          throw new Error(
            `Missing fragrance "${replySeed.fragranceSlugs[idx]}" for starter Rec Reply "${replySeed.id}".`,
          );
        }

        await targetDb
          .insert(recReplyFragrances)
          .values({
            replyId: replySeed.id,
            fragranceId: fragId,
            displayOrder: idx,
          })
          .onConflictDoUpdate({
            target: [recReplyFragrances.replyId, recReplyFragrances.fragranceId],
            set: { displayOrder: idx },
          });
      }
    }
  }

  // Keep 768-dim pgvector + FTS search index synchronized for all published Fragrances (#26).
  await syncPublishedFragranceEmbeddings(targetDb);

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
  const [collectorCount] = await targetDb
    .select({ count: sql<number>`count(*)::int` })
    .from(collectors);
  const [shelfEntryCount] = await targetDb
    .select({ count: sql<number>`count(*)::int` })
    .from(shelfEntries);
  const [recRequestCount] = await targetDb
    .select({ count: sql<number>`count(*)::int` })
    .from(recRequests);
  const [recReplyCount] = await targetDb
    .select({ count: sql<number>`count(*)::int` })
    .from(recReplies);

  return {
    houses: houseCount.count,
    fragrances: fragranceCount.count,
    inspiredByLinks: linkCount.count,
    similarityVotes: similarityCount.count,
    collectors: collectorCount.count,
    shelfEntries: shelfEntryCount.count,
    recRequests: recRequestCount.count,
    recReplies: recReplyCount.count,
  };
}

async function main() {
  if (!process.env.DATABASE_URL) {
    dotenv.config({ path: '.env.local' });
  }

  const useFullCatalog = process.argv.includes('--full');
  const handle = createDb(process.env.DATABASE_URL);
  try {
    const counts = await seedCatalog(
      handle.db,
      useFullCatalog ? { seedFile: path.join('data', 'catalog-seed.json') } : undefined,
    );
    console.log(
      `Seeded catalog: ${counts.houses} houses, ${counts.fragrances} fragrances, ${counts.inspiredByLinks} inspired-by links, ${counts.similarityVotes} similarity pairs, ${counts.collectors} collectors, ${counts.shelfEntries} shelf entries, ${counts.recRequests} rec requests, ${counts.recReplies} rec replies`,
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
