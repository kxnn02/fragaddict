import { and, asc, eq, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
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
  type OwnerShelfEntryDetail,
  type PublicCollectorProfile,
  type PublicShelfEntry,
  type ShelfEntryUpsertInput,
  type ShelfStatusCounts,
  type ViewerShelfEntryBadge,
  normalizePrivateNote,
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

/**
 * Cross-ticket contract #4: badge-only query for the signed-in viewer on
 * catalog, Discover, Fragrance Detail, and House pages. Explicitly omits
 * `shelfEntries.privateNote`.
 */
export async function getViewerShelfEntryBadges(
  collectorId: string,
  fragranceIds?: readonly string[],
): Promise<ViewerShelfEntryBadge[]> {
  if (fragranceIds && fragranceIds.length === 0) {
    return [];
  }

  const db = getDb();
  const whereClause = fragranceIds
    ? and(
        eq(shelfEntries.collectorId, collectorId),
        inArray(shelfEntries.fragranceId, [...fragranceIds]),
      )
    : eq(shelfEntries.collectorId, collectorId);

  return db
    .select({
      id: shelfEntries.id,
      fragranceId: shelfEntries.fragranceId,
      status: shelfEntries.status,
      bottleFormat: shelfEntries.bottleFormat,
      personalRating: shelfEntries.personalRating,
    })
    .from(shelfEntries)
    .where(whereClause);
}

/**
 * Owner-only private notes map keyed by `shelf_entries.id`.
 * Must ONLY be called after confirming `viewer.collector.id === shelf.collector.id`.
 */
export async function getOwnerShelfPrivateNotes(
  collectorId: string,
): Promise<Record<string, string>> {
  const db = getDb();
  const rows = await db
    .select({
      id: shelfEntries.id,
      privateNote: shelfEntries.privateNote,
    })
    .from(shelfEntries)
    .where(and(eq(shelfEntries.collectorId, collectorId), isNotNull(shelfEntries.privateNote)));

  const notesById: Record<string, string> = {};
  for (const row of rows) {
    if (row.privateNote && row.privateNote.trim().length > 0) {
      notesById[row.id] = row.privateNote;
    }
  }
  return notesById;
}

const OWNER_SHELF_ENTRY_DETAIL_COLUMNS = {
  id: shelfEntries.id,
  fragranceId: shelfEntries.fragranceId,
  status: shelfEntries.status,
  bottleFormat: shelfEntries.bottleFormat,
  personalRating: shelfEntries.personalRating,
  privateNote: shelfEntries.privateNote,
  isSignatureTray: shelfEntries.isSignatureTray,
  displayOrder: shelfEntries.displayOrder,
};

/**
 * Owner-only single Shelf Entry read, strictly scoped to `collectorId`.
 */
export async function getOwnerShelfEntryByFragranceId(
  collectorId: string,
  fragranceId: string,
): Promise<OwnerShelfEntryDetail | null> {
  const db = getDb();
  const [row] = await db
    .select(OWNER_SHELF_ENTRY_DETAIL_COLUMNS)
    .from(shelfEntries)
    .where(
      and(
        eq(shelfEntries.collectorId, collectorId),
        eq(shelfEntries.fragranceId, fragranceId),
      ),
    )
    .limit(1);

  return row ?? null;
}

/**
 * Owner-only Pending Shelf Entries submitted by `collectorId` (ADR-0003, #23).
 * Must ONLY be called after confirming `viewer.collector.id === shelf.collector.id`
 * so unapproved Pending Catalog Submissions never leak to anonymous or other-user views.
 */
export async function getOwnerPendingShelfEntries(
  collectorId: string,
): Promise<PublicShelfEntry[]> {
  const db = getDb();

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
      fragranceStatus: fragrances.status,
      houseId: houses.id,
      houseSlug: houses.slug,
      houseName: houses.name,
      houseOriginTier: houses.originTier,
      houseStatus: houses.status,
    })
    .from(shelfEntries)
    .innerJoin(fragrances, eq(shelfEntries.fragranceId, fragrances.id))
    .innerJoin(houses, eq(fragrances.houseId, houses.id))
    .where(
      and(
        eq(shelfEntries.collectorId, collectorId),
        eq(fragrances.status, 'pending'),
        eq(fragrances.submittedByCollectorId, collectorId),
      ),
    )
    .orderBy(asc(shelfEntries.displayOrder), asc(fragrances.name));

  return rows.map((row) => ({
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
      catalogStatus: row.fragranceStatus,
      inferredWearContexts: inferWearContextsFromProfile(
        row.fragranceAccords,
        row.fragranceConcentration,
      ),
      house: {
        id: row.houseId,
        slug: row.houseSlug,
        name: row.houseName,
        originTier: row.houseOriginTier,
        catalogStatus: row.houseStatus,
      },
    },
  }));
}

/**
 * Creates or updates a Shelf Entry owned by `collectorId` for either a published
 * Fragrance or a Pending Catalog Submission submitted by `collectorId` (#23).
 */
export async function upsertOwnerShelfEntry(
  collectorId: string,
  input: ShelfEntryUpsertInput,
): Promise<{ entry: OwnerShelfEntryDetail; created: boolean } | null> {
  const db = getDb();

  const [targetFragrance] = await db
    .select({ id: fragrances.id })
    .from(fragrances)
    .where(
      and(
        eq(fragrances.id, input.fragranceId),
        or(
          publishedFragrancesWhere(),
          and(
            eq(fragrances.status, 'pending'),
            eq(fragrances.submittedByCollectorId, collectorId),
          ),
        ),
      ),
    )
    .limit(1);

  if (!targetFragrance) {
    return null;
  }

  const now = new Date();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select(OWNER_SHELF_ENTRY_DETAIL_COLUMNS)
      .from(shelfEntries)
      .where(
        and(
          eq(shelfEntries.collectorId, collectorId),
          eq(shelfEntries.fragranceId, input.fragranceId),
        ),
      )
      .limit(1);

    if (existing && input.createOnly) {
      return { entry: existing, created: false };
    }

    const countConditions = [
      eq(shelfEntries.collectorId, collectorId),
      eq(shelfEntries.status, 'Owned'),
      eq(shelfEntries.isSignatureTray, true),
    ];
    if (existing) {
      countConditions.push(ne(shelfEntries.id, existing.id));
    }

    const [trayCountRow] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(shelfEntries)
      .where(and(...countConditions));

    const otherTrayCount = trayCountRow?.count ?? 0;
    const isSignatureTray =
      input.status !== 'Owned'
        ? false
        : existing?.isSignatureTray
          ? true
          : otherTrayCount < 4;

    const nextPersonalRating =
      input.personalRating !== undefined
        ? input.personalRating
        : (existing?.personalRating ?? null);
    const nextPrivateNote =
      input.privateNote !== undefined
        ? normalizePrivateNote(input.privateNote)
        : (existing?.privateNote ?? null);

    const mutableFields = {
      status: input.status,
      bottleFormat: input.bottleFormat,
      personalRating: nextPersonalRating,
      privateNote: nextPrivateNote,
      isSignatureTray,
      updatedAt: now,
    };

    if (existing) {
      const [updated] = await tx
        .update(shelfEntries)
        .set(mutableFields)
        .where(
          and(
            eq(shelfEntries.id, existing.id),
            eq(shelfEntries.collectorId, collectorId),
          ),
        )
        .returning(OWNER_SHELF_ENTRY_DETAIL_COLUMNS);

      return { entry: updated, created: false };
    }

    const [maxOrderRow] = await tx
      .select({ maxOrder: sql<number>`COALESCE(MAX(${shelfEntries.displayOrder}), -1)::int` })
      .from(shelfEntries)
      .where(eq(shelfEntries.collectorId, collectorId));

    const nextOrder = (maxOrderRow?.maxOrder ?? -1) + 1;

    const insertValues = {
      collectorId,
      fragranceId: input.fragranceId,
      status: input.status,
      bottleFormat: input.bottleFormat,
      personalRating: nextPersonalRating,
      privateNote: nextPrivateNote,
      displayOrder: nextOrder,
      isSignatureTray,
    };

    if (input.createOnly) {
      const [inserted] = await tx
        .insert(shelfEntries)
        .values(insertValues)
        .onConflictDoNothing({
          target: [shelfEntries.collectorId, shelfEntries.fragranceId],
        })
        .returning(OWNER_SHELF_ENTRY_DETAIL_COLUMNS);

      if (inserted) {
        return { entry: inserted, created: true };
      }

      const [concurrent] = await tx
        .select(OWNER_SHELF_ENTRY_DETAIL_COLUMNS)
        .from(shelfEntries)
        .where(
          and(
            eq(shelfEntries.collectorId, collectorId),
            eq(shelfEntries.fragranceId, input.fragranceId),
          ),
        )
        .limit(1);

      return { entry: concurrent, created: false };
    }

    const [saved] = await tx
      .insert(shelfEntries)
      .values(insertValues)
      .onConflictDoUpdate({
        target: [shelfEntries.collectorId, shelfEntries.fragranceId],
        set: mutableFields,
      })
      .returning(OWNER_SHELF_ENTRY_DETAIL_COLUMNS);

    return { entry: saved, created: true };
  });
}

/**
 * Deletes a Shelf Entry strictly scoped to `collectorId`.
 */
export async function deleteOwnerShelfEntry(
  collectorId: string,
  fragranceId: string,
): Promise<boolean> {
  const db = getDb();
  const deleted = await db
    .delete(shelfEntries)
    .where(
      and(
        eq(shelfEntries.collectorId, collectorId),
        eq(shelfEntries.fragranceId, fragranceId),
      ),
    )
    .returning({ id: shelfEntries.id });

  return deleted.length > 0;
}
