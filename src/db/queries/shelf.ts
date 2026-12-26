import { and, asc, eq, inArray } from 'drizzle-orm';
import { getDb } from '@/db';
import { publishedFragrancesWhere } from '@/db/queries/catalog';
import {
  collectors,
  fragrances,
  houses,
  inspiredByLinks,
  shelfEntries,
} from '@/db/schema';
import {
  inferWearContextsFromProfile,
  type ImageFraming,
} from '@/domain/catalog';
import {
  computeOwnedShelfBreakdown,
  countShelfEntriesByStatus,
  isValidCollectorHandle,
  normalizeCollectorHandle,
  type BottleFormat,
  type DominantAccordStat,
  type OwnedShelfBreakdown,
  type PublicCollectorProfile,
  type PublicShelfEntry,
  type ShelfStatusCounts,
} from '@/domain/shelf';

export type PublicCollectorShelf = {
  collector: PublicCollectorProfile;
  entries: PublicShelfEntry[];
  counts: ShelfStatusCounts;
  breakdown: OwnedShelfBreakdown;
};

export type PublicCollectorDirectoryPreview = {
  slug: string;
  name: string;
  houseName: string;
  imageUrl: string | null;
  imageFraming: ImageFraming;
  imageWidePad: boolean;
  imageSoftBg: boolean;
  bottleFormat: BottleFormat;
};

export type PublicCollectorDirectoryItem = {
  collector: PublicCollectorProfile;
  counts: ShelfStatusCounts;
  formatCounts: Record<BottleFormat, number>;
  dominantAccords: DominantAccordStat[];
  previews: PublicCollectorDirectoryPreview[];
};

/**
 * Cross-ticket contracts #1, #2, #4:
 * - Filters joined Fragrances with `publishedFragrancesWhere()`.
 * - Omits `collectors.authUserId` from the public profile projection.
 * - Explicitly omits `shelfEntries.privateNote` in the Drizzle `.select({...})` projection
 *   so private notes can never enter RSC payloads, HTML, or public responses.
 */
export async function getPublicCollectorShelf(
  rawHandle: string,
): Promise<PublicCollectorShelf | null> {
  const handle = normalizeCollectorHandle(rawHandle);
  if (!isValidCollectorHandle(handle)) {
    return null;
  }

  const db = getDb();

  const [collector] = await db
    .select({
      id: collectors.id,
      handle: collectors.handle,
      displayName: collectors.displayName,
      location: collectors.location,
      bio: collectors.bio,
      role: collectors.role,
    })
    .from(collectors)
    .where(eq(collectors.handle, handle))
    .limit(1);

  if (!collector) {
    return null;
  }

  const rows = await db
    .select({
      id: shelfEntries.id,
      status: shelfEntries.status,
      bottleFormat: shelfEntries.bottleFormat,
      personalRating: shelfEntries.personalRating,
      displayOrder: shelfEntries.displayOrder,
      isSignatureTray: shelfEntries.isSignatureTray,
      fragranceId: fragrances.id,
      fragranceSlug: fragrances.slug,
      fragranceName: fragrances.name,
      fragranceConcentration: fragrances.concentration,
      fragranceLaunchYear: fragrances.launchYear,
      fragrancePriceTier: fragrances.priceTier,
      fragranceAccords: fragrances.accords,
      fragranceNotes: fragrances.notes,
      fragranceDescription: fragrances.description,
      fragranceImageUrl: fragrances.imageUrl,
      fragranceImageFraming: fragrances.imageFraming,
      fragranceImageWidePad: fragrances.imageWidePad,
      fragranceImageSoftBg: fragrances.imageSoftBg,
      houseId: houses.id,
      houseSlug: houses.slug,
      houseName: houses.name,
      houseOriginTier: houses.originTier,
    })
    .from(shelfEntries)
    .innerJoin(fragrances, eq(shelfEntries.fragranceId, fragrances.id))
    .innerJoin(houses, eq(fragrances.houseId, houses.id))
    .where(and(eq(shelfEntries.collectorId, collector.id), publishedFragrancesWhere()))
    .orderBy(asc(shelfEntries.displayOrder), asc(fragrances.name));

  const pairedByFragranceId = new Map<string, Set<string>>();

  if (rows.length > 0) {
    const shelfFragranceIds = rows.map((row) => row.fragranceId);
    const slugById = new Map<string, string>();
    for (const row of rows) {
      slugById.set(row.fragranceId, row.fragranceSlug);
    }

    const linkRows = await db
      .select({
        inspiredFragranceId: inspiredByLinks.inspiredFragranceId,
        originalFragranceId: inspiredByLinks.originalFragranceId,
      })
      .from(inspiredByLinks)
      .where(
        and(
          inArray(inspiredByLinks.inspiredFragranceId, shelfFragranceIds),
          inArray(inspiredByLinks.originalFragranceId, shelfFragranceIds),
        ),
      );

    for (const link of linkRows) {
      const inspiredSlug = slugById.get(link.inspiredFragranceId);
      const originalSlug = slugById.get(link.originalFragranceId);
      if (!inspiredSlug || !originalSlug) continue;

      if (!pairedByFragranceId.has(link.inspiredFragranceId)) {
        pairedByFragranceId.set(link.inspiredFragranceId, new Set());
      }
      if (!pairedByFragranceId.has(link.originalFragranceId)) {
        pairedByFragranceId.set(link.originalFragranceId, new Set());
      }

      pairedByFragranceId.get(link.inspiredFragranceId)!.add(originalSlug);
      pairedByFragranceId.get(link.originalFragranceId)!.add(inspiredSlug);
    }
  }

  const shelfOrderBySlug = new Map<string, number>();
  for (let idx = 0; idx < rows.length; idx += 1) {
    shelfOrderBySlug.set(rows[idx].fragranceSlug, idx);
  }

  const entries: PublicShelfEntry[] = rows.map((row) => {
    const pairedSet = pairedByFragranceId.get(row.fragranceId);
    const pairedShelfSlugs = pairedSet
      ? Array.from(pairedSet).sort(
          (a, b) => (shelfOrderBySlug.get(a) ?? 999) - (shelfOrderBySlug.get(b) ?? 999),
        )
      : [];

    return {
      id: row.id,
      status: row.status,
      bottleFormat: row.bottleFormat,
      personalRating: row.personalRating,
      displayOrder: row.displayOrder,
      isSignatureTray: row.isSignatureTray,
      pairedShelfSlugs,
      fragrance: {
        id: row.fragranceId,
        slug: row.fragranceSlug,
        name: row.fragranceName,
        concentration: row.fragranceConcentration,
        launchYear: row.fragranceLaunchYear,
        priceTier: row.fragrancePriceTier,
        accords: row.fragranceAccords,
        notes: row.fragranceNotes,
        description: row.fragranceDescription,
        imageUrl: row.fragranceImageUrl,
        imageFraming: row.fragranceImageFraming,
        imageWidePad: row.fragranceImageWidePad,
        imageSoftBg: row.fragranceImageSoftBg,
        inferredWearContexts: inferWearContextsFromProfile(
          row.fragranceAccords,
          row.fragranceConcentration,
        ),
        house: {
          id: row.houseId,
          slug: row.houseSlug,
          name: row.houseName,
          originTier: row.houseOriginTier,
        },
      },
    };
  });

  const counts = countShelfEntriesByStatus(entries);
  const breakdown = computeOwnedShelfBreakdown(entries);

  return {
    collector,
    entries,
    counts,
    breakdown,
  };
}

export async function listPublicCollectorsDirectory(): Promise<PublicCollectorDirectoryItem[]> {
  const db = getDb();

  const collectorRows = await db
    .select({
      id: collectors.id,
      handle: collectors.handle,
      displayName: collectors.displayName,
      location: collectors.location,
      bio: collectors.bio,
      role: collectors.role,
    })
    .from(collectors)
    .orderBy(asc(collectors.handle));

  if (collectorRows.length === 0) {
    return [];
  }

  const collectorIds = collectorRows.map((c) => c.id);
  const entryRows = await db
    .select({
      id: shelfEntries.id,
      collectorId: shelfEntries.collectorId,
      status: shelfEntries.status,
      bottleFormat: shelfEntries.bottleFormat,
      personalRating: shelfEntries.personalRating,
      displayOrder: shelfEntries.displayOrder,
      isSignatureTray: shelfEntries.isSignatureTray,
      fragranceId: fragrances.id,
      fragranceSlug: fragrances.slug,
      fragranceName: fragrances.name,
      fragranceConcentration: fragrances.concentration,
      fragranceLaunchYear: fragrances.launchYear,
      fragrancePriceTier: fragrances.priceTier,
      fragranceAccords: fragrances.accords,
      fragranceNotes: fragrances.notes,
      fragranceDescription: fragrances.description,
      fragranceImageUrl: fragrances.imageUrl,
      fragranceImageFraming: fragrances.imageFraming,
      fragranceImageWidePad: fragrances.imageWidePad,
      fragranceImageSoftBg: fragrances.imageSoftBg,
      houseId: houses.id,
      houseSlug: houses.slug,
      houseName: houses.name,
      houseOriginTier: houses.originTier,
    })
    .from(shelfEntries)
    .innerJoin(fragrances, eq(shelfEntries.fragranceId, fragrances.id))
    .innerJoin(houses, eq(fragrances.houseId, houses.id))
    .where(and(inArray(shelfEntries.collectorId, collectorIds), publishedFragrancesWhere()))
    .orderBy(asc(shelfEntries.displayOrder), asc(fragrances.name));

  const entriesByCollectorId = new Map<string, PublicShelfEntry[]>();
  for (const row of entryRows) {
    const entry: PublicShelfEntry = {
      id: row.id,
      status: row.status,
      bottleFormat: row.bottleFormat,
      personalRating: row.personalRating,
      displayOrder: row.displayOrder,
      isSignatureTray: row.isSignatureTray,
      pairedShelfSlugs: [],
      fragrance: {
        id: row.fragranceId,
        slug: row.fragranceSlug,
        name: row.fragranceName,
        concentration: row.fragranceConcentration,
        launchYear: row.fragranceLaunchYear,
        priceTier: row.fragrancePriceTier,
        accords: row.fragranceAccords,
        notes: row.fragranceNotes,
        description: row.fragranceDescription,
        imageUrl: row.fragranceImageUrl,
        imageFraming: row.fragranceImageFraming,
        imageWidePad: row.fragranceImageWidePad,
        imageSoftBg: row.fragranceImageSoftBg,
        inferredWearContexts: inferWearContextsFromProfile(
          row.fragranceAccords,
          row.fragranceConcentration,
        ),
        house: {
          id: row.houseId,
          slug: row.houseSlug,
          name: row.houseName,
          originTier: row.houseOriginTier,
        },
      },
    };

    const existing = entriesByCollectorId.get(row.collectorId);
    if (existing) {
      existing.push(entry);
    } else {
      entriesByCollectorId.set(row.collectorId, [entry]);
    }
  }

  return collectorRows.map((collector) => {
    const entries = entriesByCollectorId.get(collector.id) ?? [];
    const counts = countShelfEntriesByStatus(entries);
    const breakdown = computeOwnedShelfBreakdown(entries);
    const ownedPreviews = entries.filter((entry) => entry.status === 'Owned').slice(0, 3);
    const previewsSource = ownedPreviews.length > 0 ? ownedPreviews : entries.slice(0, 3);

    return {
      collector,
      counts,
      formatCounts: breakdown.formatCounts,
      dominantAccords: breakdown.dominantAccords.slice(0, 3),
      previews: previewsSource.map((entry) => ({
        slug: entry.fragrance.slug,
        name: entry.fragrance.name,
        houseName: entry.fragrance.house.name,
        imageUrl: entry.fragrance.imageUrl,
        imageFraming: entry.fragrance.imageFraming,
        imageWidePad: entry.fragrance.imageWidePad,
        imageSoftBg: entry.fragrance.imageSoftBg,
        bottleFormat: entry.bottleFormat,
      })),
    };
  });
}
