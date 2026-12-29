import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { getDb, type AppDatabase } from '@/db';
import {
  publishedFragrancesWhere,
  publishedHousesWhere,
  type CatalogAutocompleteItem,
} from '@/db/queries/catalog';
import {
  collectors,
  fragrances,
  houses,
  recReplies,
  recReplyFragrances,
  recReplyReports,
  recReplyUpvotes,
  recRequests,
  shelfEntries,
} from '@/db/schema';
import {
  sortRecReplies,
  type PublicRecReplyItem,
  type PublicRecRequestDetail,
  type PublicRecRequestSummary,
  type RecListFilters,
  type RecReplyCreateInput,
  type RecReplyReportCreateInput,
  type RecReplyTaggedFragrance,
  type RecRequestCreateInput,
  type RecRequestShelfSnapshotItem,
} from '@/domain/recs';

/**
 * Capture a public-safe Owned Shelf snapshot for a Collector.
 * Cross-ticket contracts #1 & #4:
 * - Filters on `shelfEntries.status = 'Owned'` and `publishedFragrancesWhere()`.
 * - Explicitly projects only public Fragrance/House/BottleFormat fields (NEVER privateNote).
 */
export async function buildPublicOwnedShelfSnapshot(
  collectorId: string,
  targetDb: AppDatabase = getDb(),
): Promise<RecRequestShelfSnapshotItem[]> {
  const rows = await targetDb
    .select({
      fragranceId: fragrances.id,
      fragranceSlug: fragrances.slug,
      fragranceName: fragrances.name,
      houseName: houses.name,
      concentration: fragrances.concentration,
      priceTier: fragrances.priceTier,
      bottleFormat: shelfEntries.bottleFormat,
      imageUrl: fragrances.imageUrl,
      imageFraming: fragrances.imageFraming,
    })
    .from(shelfEntries)
    .innerJoin(fragrances, eq(shelfEntries.fragranceId, fragrances.id))
    .innerJoin(houses, eq(fragrances.houseId, houses.id))
    .where(
      and(
        eq(shelfEntries.collectorId, collectorId),
        eq(shelfEntries.status, 'Owned'),
        publishedFragrancesWhere(),
        publishedHousesWhere(),
      ),
    )
    .orderBy(asc(shelfEntries.displayOrder), asc(fragrances.name));

  return rows.map((row) => ({
    fragranceId: row.fragranceId,
    fragranceSlug: row.fragranceSlug,
    fragranceName: row.fragranceName,
    houseName: row.houseName,
    concentration: row.concentration,
    priceTier: row.priceTier,
    bottleFormat: row.bottleFormat,
    imageUrl: row.imageUrl,
    imageFraming: row.imageFraming,
  }));
}

export async function countCollectorOwnedPublishedFragrances(
  collectorId: string,
): Promise<number> {
  const db = getDb();
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(shelfEntries)
    .innerJoin(fragrances, eq(shelfEntries.fragranceId, fragrances.id))
    .innerJoin(houses, eq(fragrances.houseId, houses.id))
    .where(
      and(
        eq(shelfEntries.collectorId, collectorId),
        eq(shelfEntries.status, 'Owned'),
        publishedFragrancesWhere(),
        publishedHousesWhere(),
      ),
    );
  return row?.count ?? 0;
}

/**
 * List public open Rec Requests with optional Wear Context and PHP Price Tier filters.
 */
export async function listPublicRecRequests(
  filters: RecListFilters = { wearContext: null, priceTier: null },
): Promise<{ items: PublicRecRequestSummary[]; totalOpen: number }> {
  const db = getDb();

  const conditions = [eq(recRequests.status, 'open')];
  if (filters.wearContext) {
    conditions.push(eq(recRequests.wearContext, filters.wearContext));
  }
  if (filters.priceTier) {
    conditions.push(eq(recRequests.priceTier, filters.priceTier));
  }

  const [[countRow], requestRows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(recRequests)
      .where(eq(recRequests.status, 'open')),
    db
      .select({
        id: recRequests.id,
        prompt: recRequests.prompt,
        wearContext: recRequests.wearContext,
        priceTier: recRequests.priceTier,
        preferredNotes: recRequests.preferredNotes,
        avoidedNotes: recRequests.avoidedNotes,
        shelfSnapshot: recRequests.shelfSnapshot,
        createdAt: recRequests.createdAt,
        collectorId: collectors.id,
        collectorHandle: collectors.handle,
        collectorDisplayName: collectors.displayName,
      })
      .from(recRequests)
      .innerJoin(collectors, eq(recRequests.collectorId, collectors.id))
      .where(and(...conditions))
      .orderBy(desc(recRequests.createdAt)),
  ]);

  if (requestRows.length === 0) {
    return { items: [], totalOpen: countRow?.count ?? 0 };
  }

  const requestIds = requestRows.map((row) => row.id);
  const replyStatRows = await db
    .select({
      recRequestId: recReplies.recRequestId,
      replyCount: sql<number>`count(*)::int`,
      pickedCount: sql<number>`count(*) filter (where ${recReplies.isPicked} = true)::int`,
    })
    .from(recReplies)
    .where(
      and(
        inArray(recReplies.recRequestId, requestIds),
        eq(recReplies.status, 'visible'),
      ),
    )
    .groupBy(recReplies.recRequestId);

  const statsByRequestId = new Map<string, { replyCount: number; pickedCount: number }>();
  for (const stat of replyStatRows) {
    statsByRequestId.set(stat.recRequestId, {
      replyCount: stat.replyCount,
      pickedCount: stat.pickedCount,
    });
  }

  const items: PublicRecRequestSummary[] = requestRows.map((row) => {
    const snapshot = Array.isArray(row.shelfSnapshot) ? row.shelfSnapshot : [];
    const stats = statsByRequestId.get(row.id) ?? { replyCount: 0, pickedCount: 0 };

    return {
      id: row.id,
      prompt: row.prompt,
      wearContext: row.wearContext,
      priceTier: row.priceTier,
      preferredNotes: row.preferredNotes,
      avoidedNotes: row.avoidedNotes,
      shelfSnapshotCount: snapshot.length,
      shelfSnapshotPreview: snapshot.slice(0, 3).map((item) => ({
        fragranceSlug: item.fragranceSlug,
        fragranceName: item.fragranceName,
        houseName: item.houseName,
      })),
      replyCount: stats.replyCount,
      pickedCount: stats.pickedCount,
      createdAt: row.createdAt.toISOString(),
      collector: {
        id: row.collectorId,
        handle: row.collectorHandle,
        displayName: row.collectorDisplayName,
      },
    };
  });

  return {
    items,
    totalOpen: countRow?.count ?? 0,
  };
}

/**
 * Load a single public Rec Request and its human catalog-linked replies.
 */
export async function getPublicRecRequestById(
  recRequestId: string,
  viewerCollectorId: string | null,
): Promise<PublicRecRequestDetail | null> {
  const db = getDb();

  const [requestRow] = await db
    .select({
      id: recRequests.id,
      prompt: recRequests.prompt,
      wearContext: recRequests.wearContext,
      priceTier: recRequests.priceTier,
      preferredNotes: recRequests.preferredNotes,
      avoidedNotes: recRequests.avoidedNotes,
      shelfSnapshot: recRequests.shelfSnapshot,
      createdAt: recRequests.createdAt,
      collectorId: collectors.id,
      collectorHandle: collectors.handle,
      collectorDisplayName: collectors.displayName,
    })
    .from(recRequests)
    .innerJoin(collectors, eq(recRequests.collectorId, collectors.id))
    .where(and(eq(recRequests.id, recRequestId), eq(recRequests.status, 'open')))
    .limit(1);

  if (!requestRow) {
    return null;
  }

  const replyRows = await db
    .select({
      id: recReplies.id,
      recRequestId: recReplies.recRequestId,
      explanation: recReplies.explanation,
      isPicked: recReplies.isPicked,
      pickedAt: recReplies.pickedAt,
      createdAt: recReplies.createdAt,
      collectorId: collectors.id,
      collectorHandle: collectors.handle,
      collectorDisplayName: collectors.displayName,
    })
    .from(recReplies)
    .innerJoin(collectors, eq(recReplies.collectorId, collectors.id))
    .where(
      and(
        eq(recReplies.recRequestId, recRequestId),
        eq(recReplies.status, 'visible'),
      ),
    )
    .orderBy(asc(recReplies.createdAt));

  if (replyRows.length === 0) {
    return {
      id: requestRow.id,
      prompt: requestRow.prompt,
      wearContext: requestRow.wearContext,
      priceTier: requestRow.priceTier,
      preferredNotes: requestRow.preferredNotes,
      avoidedNotes: requestRow.avoidedNotes,
      shelfSnapshot: Array.isArray(requestRow.shelfSnapshot)
        ? requestRow.shelfSnapshot
        : [],
      createdAt: requestRow.createdAt.toISOString(),
      collector: {
        id: requestRow.collectorId,
        handle: requestRow.collectorHandle,
        displayName: requestRow.collectorDisplayName,
      },
      isViewerRequester: viewerCollectorId === requestRow.collectorId,
      replies: [],
    };
  }

  const replyIds = replyRows.map((r) => r.id);

  const [taggedRows, upvoteRows, reportRows] = await Promise.all([
    db
      .select({
        replyId: recReplyFragrances.replyId,
        displayOrder: recReplyFragrances.displayOrder,
        id: fragrances.id,
        slug: fragrances.slug,
        name: fragrances.name,
        houseName: houses.name,
        concentration: fragrances.concentration,
        priceTier: fragrances.priceTier,
        accords: fragrances.accords,
        imageUrl: fragrances.imageUrl,
        imageFraming: fragrances.imageFraming,
        imageWidePad: fragrances.imageWidePad,
        imageSoftBg: fragrances.imageSoftBg,
      })
      .from(recReplyFragrances)
      .innerJoin(fragrances, eq(recReplyFragrances.fragranceId, fragrances.id))
      .innerJoin(houses, eq(fragrances.houseId, houses.id))
      .where(
        and(
          inArray(recReplyFragrances.replyId, replyIds),
          publishedFragrancesWhere(),
          publishedHousesWhere(),
        ),
      )
      .orderBy(asc(recReplyFragrances.displayOrder)),
    db
      .select({
        replyId: recReplyUpvotes.replyId,
        collectorId: recReplyUpvotes.collectorId,
      })
      .from(recReplyUpvotes)
      .where(inArray(recReplyUpvotes.replyId, replyIds)),
    viewerCollectorId
      ? db
          .select({ replyId: recReplyReports.replyId })
          .from(recReplyReports)
          .where(
            and(
              eq(recReplyReports.collectorId, viewerCollectorId),
              inArray(recReplyReports.replyId, replyIds),
            ),
          )
      : Promise.resolve([]),
  ]);

  const taggedByReplyId = new Map<string, RecReplyTaggedFragrance[]>();
  for (const row of taggedRows) {
    const list = taggedByReplyId.get(row.replyId) ?? [];
    list.push({
      id: row.id,
      slug: row.slug,
      name: row.name,
      houseName: row.houseName,
      concentration: row.concentration,
      priceTier: row.priceTier,
      accords: row.accords,
      imageUrl: row.imageUrl,
      imageFraming: row.imageFraming,
      imageWidePad: row.imageWidePad,
      imageSoftBg: row.imageSoftBg,
    });
    taggedByReplyId.set(row.replyId, list);
  }

  const upvoteCounts = new Map<string, number>();
  const viewerUpvotedReplyIds = new Set<string>();
  for (const row of upvoteRows) {
    upvoteCounts.set(row.replyId, (upvoteCounts.get(row.replyId) ?? 0) + 1);
    if (viewerCollectorId && row.collectorId === viewerCollectorId) {
      viewerUpvotedReplyIds.add(row.replyId);
    }
  }

  const viewerReportedReplyIds = new Set(reportRows.map((r) => r.replyId));

  const unsortedReplies: PublicRecReplyItem[] = replyRows.map((row) => ({
    id: row.id,
    recRequestId: row.recRequestId,
    explanation: row.explanation,
    isPicked: row.isPicked,
    pickedAt: row.pickedAt ? row.pickedAt.toISOString() : null,
    upvoteCount: upvoteCounts.get(row.id) ?? 0,
    viewerHasUpvoted: viewerUpvotedReplyIds.has(row.id),
    viewerHasReported: viewerReportedReplyIds.has(row.id),
    isViewerReply: viewerCollectorId === row.collectorId,
    createdAt: row.createdAt.toISOString(),
    collector: {
      id: row.collectorId,
      handle: row.collectorHandle,
      displayName: row.collectorDisplayName,
    },
    fragrances: taggedByReplyId.get(row.id) ?? [],
  }));

  return {
    id: requestRow.id,
    prompt: requestRow.prompt,
    wearContext: requestRow.wearContext,
    priceTier: requestRow.priceTier,
    preferredNotes: requestRow.preferredNotes,
    avoidedNotes: requestRow.avoidedNotes,
    shelfSnapshot: Array.isArray(requestRow.shelfSnapshot)
      ? requestRow.shelfSnapshot
      : [],
    createdAt: requestRow.createdAt.toISOString(),
    collector: {
      id: requestRow.collectorId,
      handle: requestRow.collectorHandle,
      displayName: requestRow.collectorDisplayName,
    },
    isViewerRequester: viewerCollectorId === requestRow.collectorId,
    replies: sortRecReplies(unsortedReplies),
  };
}

/**
 * Default published Fragrances for the reply Combobox before the user starts typing.
 */
export async function listDefaultReplyComboboxFragrances(
  limit = 10,
): Promise<CatalogAutocompleteItem[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: fragrances.id,
      slug: fragrances.slug,
      name: fragrances.name,
      houseName: houses.name,
      houseSlug: houses.slug,
      concentration: fragrances.concentration,
      priceTier: fragrances.priceTier,
      imageUrl: fragrances.imageUrl,
      imageFraming: fragrances.imageFraming,
      imageWidePad: fragrances.imageWidePad,
      imageSoftBg: fragrances.imageSoftBg,
    })
    .from(fragrances)
    .innerJoin(houses, eq(fragrances.houseId, houses.id))
    .where(and(publishedFragrancesWhere(), publishedHousesWhere()))
    .orderBy(asc(fragrances.featuredOrder), asc(fragrances.name))
    .limit(limit);

  return rows.map((row) => ({
    ...row,
    matchedAlias: null,
  }));
}

/**
 * Create a new human-only Rec Request, automatically capturing the requester's
 * public Owned Shelf snapshot (strictly excluding private notes).
 */
export async function createRecRequest(
  collectorId: string,
  input: RecRequestCreateInput,
): Promise<
  | { ok: false; code: 'collector_not_found' }
  | { ok: true; recRequest: PublicRecRequestSummary }
> {
  const db = getDb();

  const [collectorRow] = await db
    .select({
      id: collectors.id,
      handle: collectors.handle,
      displayName: collectors.displayName,
    })
    .from(collectors)
    .where(eq(collectors.id, collectorId))
    .limit(1);

  if (!collectorRow) {
    return { ok: false, code: 'collector_not_found' };
  }

  const shelfSnapshot = await buildPublicOwnedShelfSnapshot(collectorId, db);
  const now = new Date();

  const [inserted] = await db
    .insert(recRequests)
    .values({
      collectorId,
      prompt: input.prompt,
      wearContext: input.wearContext,
      priceTier: input.priceTier,
      preferredNotes: input.preferredNotes,
      avoidedNotes: input.avoidedNotes,
      shelfSnapshot,
      status: 'open',
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return {
    ok: true,
    recRequest: {
      id: inserted.id,
      prompt: inserted.prompt,
      wearContext: inserted.wearContext,
      priceTier: inserted.priceTier,
      preferredNotes: inserted.preferredNotes,
      avoidedNotes: inserted.avoidedNotes,
      shelfSnapshotCount: shelfSnapshot.length,
      shelfSnapshotPreview: shelfSnapshot.slice(0, 3).map((item) => ({
        fragranceSlug: item.fragranceSlug,
        fragranceName: item.fragranceName,
        houseName: item.houseName,
      })),
      replyCount: 0,
      pickedCount: 0,
      createdAt: inserted.createdAt.toISOString(),
      collector: collectorRow,
    },
  };
}

/**
 * Create a catalog-linked human reply with 1–3 verified published Fragrances.
 */
export async function createRecReply(
  collectorId: string,
  recRequestId: string,
  input: RecReplyCreateInput,
): Promise<
  | {
      ok: false;
      code: 'request_not_found' | 'invalid_fragrances' | 'collector_not_found';
    }
  | { ok: true; reply: PublicRecReplyItem }
> {
  const db = getDb();

  const [[targetRequest], [collectorRow], validFragranceRows] = await Promise.all([
    db
      .select({ id: recRequests.id })
      .from(recRequests)
      .where(and(eq(recRequests.id, recRequestId), eq(recRequests.status, 'open')))
      .limit(1),
    db
      .select({
        id: collectors.id,
        handle: collectors.handle,
        displayName: collectors.displayName,
      })
      .from(collectors)
      .where(eq(collectors.id, collectorId))
      .limit(1),
    db
      .select({
        id: fragrances.id,
        slug: fragrances.slug,
        name: fragrances.name,
        houseName: houses.name,
        concentration: fragrances.concentration,
        priceTier: fragrances.priceTier,
        accords: fragrances.accords,
        imageUrl: fragrances.imageUrl,
        imageFraming: fragrances.imageFraming,
        imageWidePad: fragrances.imageWidePad,
        imageSoftBg: fragrances.imageSoftBg,
      })
      .from(fragrances)
      .innerJoin(houses, eq(fragrances.houseId, houses.id))
      .where(
        and(
          inArray(fragrances.id, input.fragranceIds),
          publishedFragrancesWhere(),
          publishedHousesWhere(),
        ),
      ),
  ]);

  if (!targetRequest) {
    return { ok: false, code: 'request_not_found' };
  }
  if (!collectorRow) {
    return { ok: false, code: 'collector_not_found' };
  }

  const fragranceById = new Map(validFragranceRows.map((row) => [row.id, row]));
  if (fragranceById.size !== input.fragranceIds.length) {
    return { ok: false, code: 'invalid_fragrances' };
  }

  const orderedFragrances: RecReplyTaggedFragrance[] = input.fragranceIds.map(
    (id) => fragranceById.get(id)!,
  );

  const now = new Date();
  const savedReply = await db.transaction(async (tx) => {
    const [replyRow] = await tx
      .insert(recReplies)
      .values({
        recRequestId,
        collectorId,
        explanation: input.explanation,
        isPicked: false,
        pickedAt: null,
        status: 'visible',
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    await tx.insert(recReplyFragrances).values(
      orderedFragrances.map((frag, index) => ({
        replyId: replyRow.id,
        fragranceId: frag.id,
        displayOrder: index,
      })),
    );

    return replyRow;
  });

  return {
    ok: true,
    reply: {
      id: savedReply.id,
      recRequestId: savedReply.recRequestId,
      explanation: savedReply.explanation,
      isPicked: savedReply.isPicked,
      pickedAt: null,
      upvoteCount: 0,
      viewerHasUpvoted: false,
      viewerHasReported: false,
      isViewerReply: true,
      createdAt: savedReply.createdAt.toISOString(),
      collector: collectorRow,
      fragrances: orderedFragrances,
    },
  };
}

/**
 * Atomic per-Collector upvote toggle on a Rec Request reply.
 */
export async function toggleRecReplyUpvote(
  collectorId: string,
  replyId: string,
): Promise<
  | { ok: false; code: 'reply_not_found' }
  | { ok: true; recRequestId: string; upvoted: boolean; upvoteCount: number }
> {
  const db = getDb();

  const [targetReply] = await db
    .select({
      id: recReplies.id,
      recRequestId: recReplies.recRequestId,
    })
    .from(recReplies)
    .innerJoin(recRequests, eq(recReplies.recRequestId, recRequests.id))
    .where(
      and(
        eq(recReplies.id, replyId),
        eq(recReplies.status, 'visible'),
        eq(recRequests.status, 'open'),
      ),
    )
    .limit(1);

  if (!targetReply) {
    return { ok: false, code: 'reply_not_found' };
  }

  const result = await db.transaction(async (tx) => {
    const deleted = await tx
      .delete(recReplyUpvotes)
      .where(
        and(
          eq(recReplyUpvotes.replyId, replyId),
          eq(recReplyUpvotes.collectorId, collectorId),
        ),
      )
      .returning({ id: recReplyUpvotes.id });

    let upvoted = false;
    if (deleted.length === 0) {
      await tx
        .insert(recReplyUpvotes)
        .values({
          replyId,
          collectorId,
        })
        .onConflictDoNothing({
          target: [recReplyUpvotes.replyId, recReplyUpvotes.collectorId],
        });
      upvoted = true;
    }

    const [countRow] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(recReplyUpvotes)
      .where(eq(recReplyUpvotes.replyId, replyId));

    return {
      upvoted,
      upvoteCount: countRow?.count ?? 0,
    };
  });

  return {
    ok: true,
    recRequestId: targetReply.recRequestId,
    upvoted: result.upvoted,
    upvoteCount: result.upvoteCount,
  };
}

/**
 * Toggle "Picked / Helpful" on a reply (strictly restricted to the Rec Request author).
 */
export async function toggleRecReplyPicked(
  collectorId: string,
  replyId: string,
): Promise<
  | { ok: false; code: 'reply_not_found' | 'forbidden' }
  | { ok: true; recRequestId: string; isPicked: boolean; pickedAt: string | null }
> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [target] = await tx
      .select({
        id: recReplies.id,
        recRequestId: recReplies.recRequestId,
        requesterCollectorId: recRequests.collectorId,
      })
      .from(recReplies)
      .innerJoin(recRequests, eq(recReplies.recRequestId, recRequests.id))
      .where(
        and(
          eq(recReplies.id, replyId),
          eq(recReplies.status, 'visible'),
          eq(recRequests.status, 'open'),
        ),
      )
      .limit(1);

    if (!target) {
      return { ok: false as const, code: 'reply_not_found' as const };
    }

    if (target.requesterCollectorId !== collectorId) {
      return { ok: false as const, code: 'forbidden' as const };
    }

    const now = new Date();
    const [updated] = await tx
      .update(recReplies)
      .set({
        isPicked: sql`NOT ${recReplies.isPicked}`,
        pickedAt: sql`CASE WHEN ${recReplies.isPicked} THEN NULL ELSE ${now.toISOString()}::timestamptz END`,
        updatedAt: now,
      })
      .where(and(eq(recReplies.id, replyId), eq(recReplies.status, 'visible')))
      .returning({
        isPicked: recReplies.isPicked,
        pickedAt: recReplies.pickedAt,
      });

    if (!updated) {
      return { ok: false as const, code: 'reply_not_found' as const };
    }

    return {
      ok: true as const,
      recRequestId: target.recRequestId,
      isPicked: updated.isPicked,
      pickedAt: updated.pickedAt ? updated.pickedAt.toISOString() : null,
    };
  });
}

/**
 * Report an abusive or spam Rec Request reply for moderation.
 */
export async function createRecReplyReport(
  collectorId: string,
  replyId: string,
  input: RecReplyReportCreateInput,
): Promise<
  | { ok: false; code: 'reply_not_found' | 'self_report' | 'already_reported' }
  | { ok: true; reportId: string; recRequestId: string }
> {
  const db = getDb();

  const [target] = await db
    .select({
      id: recReplies.id,
      recRequestId: recReplies.recRequestId,
      collectorId: recReplies.collectorId,
    })
    .from(recReplies)
    .innerJoin(recRequests, eq(recReplies.recRequestId, recRequests.id))
    .where(
      and(
        eq(recReplies.id, replyId),
        eq(recReplies.status, 'visible'),
        eq(recRequests.status, 'open'),
      ),
    )
    .limit(1);

  if (!target) {
    return { ok: false, code: 'reply_not_found' };
  }

  if (target.collectorId === collectorId) {
    return { ok: false, code: 'self_report' };
  }

  const inserted = await db
    .insert(recReplyReports)
    .values({
      replyId,
      collectorId,
      reason: input.reason,
      details: input.details,
      status: 'open',
    })
    .onConflictDoNothing({
      target: [recReplyReports.replyId, recReplyReports.collectorId],
    })
    .returning({ id: recReplyReports.id });

  if (inserted.length === 0) {
    return { ok: false, code: 'already_reported' };
  }

  return {
    ok: true,
    reportId: inserted[0].id,
    recRequestId: target.recRequestId,
  };
}
