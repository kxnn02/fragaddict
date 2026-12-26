import { and, inArray } from 'drizzle-orm';
import type { AppDatabase } from '@/db';
import { publishedFragrancesWhere } from '@/db/queries/catalog';
import { collectors, fragrances, shelfEntries } from '@/db/schema';

/**
 * Shared public/current Collector column projection omitting `authUserId`.
 */
export const COLLECTOR_SAFE_COLUMNS = {
  id: collectors.id,
  handle: collectors.handle,
  role: collectors.role,
  displayName: collectors.displayName,
  location: collectors.location,
  bio: collectors.bio,
} as const;

export type CollectorDbExecutor =
  | AppDatabase
  | Parameters<Parameters<AppDatabase['transaction']>[0]>[0];

type StarterFragranceRef =
  | { by: 'id'; values: readonly string[] }
  | { by: 'slug'; values: readonly string[] };

/**
 * Inserts starter Shelf Entries (`Owned` / `Full Bottle`) for published
 * Fragrances only (Cross-ticket contract #1), preserving caller order and
 * placing the first 4 on the Signature Tray.
 */
export async function insertStarterShelfEntries(
  dbOrTx: CollectorDbExecutor,
  collectorId: string,
  ref: StarterFragranceRef,
  options?: { upsert?: boolean },
): Promise<number> {
  const uniqueValues = Array.from(new Set(ref.values));
  if (uniqueValues.length === 0) {
    return 0;
  }

  let orderedIds: string[];
  if (ref.by === 'id') {
    const publishedRows = await dbOrTx
      .select({ id: fragrances.id })
      .from(fragrances)
      .where(and(inArray(fragrances.id, uniqueValues), publishedFragrancesWhere()));
    const publishedIdSet = new Set(publishedRows.map((row) => row.id));
    orderedIds = uniqueValues.filter((id) => publishedIdSet.has(id));
  } else {
    const publishedRows = await dbOrTx
      .select({ id: fragrances.id, slug: fragrances.slug })
      .from(fragrances)
      .where(and(inArray(fragrances.slug, uniqueValues), publishedFragrancesWhere()));
    const idBySlug = new Map(publishedRows.map((row) => [row.slug, row.id]));
    orderedIds = uniqueValues
      .map((slug) => idBySlug.get(slug))
      .filter((id): id is string => Boolean(id));
  }

  if (orderedIds.length === 0) {
    return 0;
  }

  if (options?.upsert) {
    const now = new Date();
    for (let idx = 0; idx < orderedIds.length; idx += 1) {
      await dbOrTx
        .insert(shelfEntries)
        .values({
          collectorId,
          fragranceId: orderedIds[idx],
          status: 'Owned',
          bottleFormat: 'Full Bottle',
          personalRating: null,
          privateNote: null,
          displayOrder: idx,
          isSignatureTray: idx < 4,
        })
        .onConflictDoUpdate({
          target: [shelfEntries.collectorId, shelfEntries.fragranceId],
          set: {
            displayOrder: idx,
            isSignatureTray: idx < 4,
            updatedAt: now,
          },
        });
    }
    return orderedIds.length;
  }

  await dbOrTx.insert(shelfEntries).values(
    orderedIds.map((fragranceId, idx) => ({
      collectorId,
      fragranceId,
      status: 'Owned' as const,
      bottleFormat: 'Full Bottle' as const,
      personalRating: null,
      privateNote: null,
      displayOrder: idx,
      isSignatureTray: idx < 4,
    })),
  );

  return orderedIds.length;
}
