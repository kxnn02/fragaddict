/** @admin-query */
import crypto from 'node:crypto';
import { and, asc, desc, eq, ilike, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, type AppDatabase } from '@/db';
import { publishedFragrancesWhere, publishedHousesWhere } from '@/db/queries/catalog';
import {
  collectors,
  fragrances,
  houses,
  inspiredByLinks,
  moderationAuditLogs,
  recReplies,
  recReplyReports,
  recRequestReports,
  recRequests,
  reviewReports,
  reviews,
  shelfEntries,
} from '@/db/schema';
import {
  ADMIN_COLLECTOR_SEARCH_MAX_RESULTS,
  ADMIN_ROLE_REASON_MAX_LENGTH,
  buildAliasesText,
  buildCanonicalFragranceSlug,
  buildCanonicalHouseSlug,
  mergeShelfEntryFields,
  normalizeAccordList,
  normalizeAliasesList,
  normalizeNoteList,
  resolveReviewMergePlan,
  type AdminAuditLogItem,
  type AdminCollectorSummary,
  type AdminFlaggedReportItem,
  type AdminPendingSubmissionItem,
  type AdminQueueSnapshot,
  type AdminReportAction,
  type AdminReportType,
  type AdminRoleAuditMetadata,
  type AdminRoleSource,
  type AdminSubmissionApproveInput,
  type ModerationAction,
} from '@/domain/admin';
import type { RecReplyReportCreateInput } from '@/domain/recs';
import { normalizeCollectorHandle, type CollectorRole } from '@/domain/shelf';

async function resolveUniqueFragranceSlug(
  tx: Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0],
  houseName: string,
  fragranceName: string,
  excludeFragranceId: string,
): Promise<string> {
  const baseSlug = buildCanonicalFragranceSlug(houseName, fragranceName);
  const [collision] = await tx
    .select({ id: fragrances.id })
    .from(fragrances)
    .where(and(eq(fragrances.slug, baseSlug), ne(fragrances.id, excludeFragranceId)))
    .limit(1);

  if (!collision) {
    return baseSlug;
  }

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const candidate = buildCanonicalFragranceSlug(
      houseName,
      fragranceName,
      crypto.randomUUID().slice(0, 6),
    );
    const [exists] = await tx
      .select({ id: fragrances.id })
      .from(fragrances)
      .where(and(eq(fragrances.slug, candidate), ne(fragrances.id, excludeFragranceId)))
      .limit(1);
    if (!exists) return candidate;
  }

  return buildCanonicalFragranceSlug(
    houseName,
    fragranceName,
    crypto.randomUUID().slice(0, 8),
  );
}

async function resolveUniqueHouseSlug(
  tx: Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0],
  houseName: string,
  excludeHouseId: string,
): Promise<string> {
  const baseSlug = buildCanonicalHouseSlug(houseName);
  const [collision] = await tx
    .select({ id: houses.id })
    .from(houses)
    .where(and(eq(houses.slug, baseSlug), ne(houses.id, excludeHouseId)))
    .limit(1);

  if (!collision) {
    return baseSlug;
  }

  const candidate = buildCanonicalHouseSlug(
    houseName,
    crypto.randomUUID().slice(0, 6),
  );
  return candidate;
}

/**
 * Loads the full Admin Moderation Queue snapshot:
 * - Pending Catalog Submissions (with House, Submitter, Shelf Entry count, Inspired-By link)
 * - Open flagged content reports across Reviews, Rec Requests, and Rec Replies
 * - Recent immutable Moderation Audit Log entries
 */
export async function getAdminQueueSnapshot(): Promise<AdminQueueSnapshot> {
  const db = getDb();

  const submitterAlias = alias(collectors, 'submitter_collector');

  const pendingRows = await db
    .select({
      id: fragrances.id,
      slug: fragrances.slug,
      name: fragrances.name,
      aliases: fragrances.aliases,
      concentration: fragrances.concentration,
      launchYear: fragrances.launchYear,
      priceTier: fragrances.priceTier,
      accords: fragrances.accords,
      notes: fragrances.notes,
      description: fragrances.description,
      whereToSniff: fragrances.whereToSniff,
      imageUrl: fragrances.imageUrl,
      imageFraming: fragrances.imageFraming,
      needsSpotCheck: fragrances.needsSpotCheck,
      spotCheckNote: fragrances.spotCheckNote,
      createdAt: fragrances.createdAt,
      houseId: houses.id,
      houseSlug: houses.slug,
      houseName: houses.name,
      houseOriginTier: houses.originTier,
      houseCountry: houses.country,
      houseStatus: houses.status,
      submitterId: submitterAlias.id,
      submitterHandle: submitterAlias.handle,
      submitterDisplayName: submitterAlias.displayName,
    })
    .from(fragrances)
    .innerJoin(houses, eq(fragrances.houseId, houses.id))
    .leftJoin(submitterAlias, eq(fragrances.submittedByCollectorId, submitterAlias.id))
    .where(eq(fragrances.status, 'pending'))
    .orderBy(asc(fragrances.createdAt));

  const pendingIds = pendingRows.map((row) => row.id);

  const shelfCountMap = new Map<string, number>();
  const reviewCountMap = new Map<string, number>();
  const inspiredByMap = new Map<
    string,
    { id: string; slug: string; name: string; houseName: string }
  >();

  if (pendingIds.length > 0) {
    const targetFragranceAlias = alias(fragrances, 'target_fragrance');
    const targetHouseAlias = alias(houses, 'target_house');

    const [shelfCounts, reviewCounts, inspiredRows] = await Promise.all([
      db
        .select({
          fragranceId: shelfEntries.fragranceId,
          count: sql<number>`count(*)::int`,
        })
        .from(shelfEntries)
        .where(inArray(shelfEntries.fragranceId, pendingIds))
        .groupBy(shelfEntries.fragranceId),
      db
        .select({
          fragranceId: reviews.fragranceId,
          count: sql<number>`count(*)::int`,
        })
        .from(reviews)
        .where(inArray(reviews.fragranceId, pendingIds))
        .groupBy(reviews.fragranceId),
      db
        .select({
          inspiredFragranceId: inspiredByLinks.inspiredFragranceId,
          targetId: targetFragranceAlias.id,
          targetSlug: targetFragranceAlias.slug,
          targetName: targetFragranceAlias.name,
          targetHouseName: targetHouseAlias.name,
        })
        .from(inspiredByLinks)
        .innerJoin(
          targetFragranceAlias,
          eq(inspiredByLinks.originalFragranceId, targetFragranceAlias.id),
        )
        .innerJoin(targetHouseAlias, eq(targetFragranceAlias.houseId, targetHouseAlias.id))
        .where(inArray(inspiredByLinks.inspiredFragranceId, pendingIds)),
    ]);

    for (const row of shelfCounts) {
      shelfCountMap.set(row.fragranceId, row.count);
    }
    for (const row of reviewCounts) {
      reviewCountMap.set(row.fragranceId, row.count);
    }
    for (const row of inspiredRows) {
      if (!inspiredByMap.has(row.inspiredFragranceId)) {
        inspiredByMap.set(row.inspiredFragranceId, {
          id: row.targetId,
          slug: row.targetSlug,
          name: row.targetName,
          houseName: row.targetHouseName,
        });
      }
    }
  }

  const pendingSubmissions: AdminPendingSubmissionItem[] = pendingRows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    aliases: row.aliases,
    concentration: row.concentration,
    launchYear: row.launchYear,
    priceTier: row.priceTier,
    accords: row.accords,
    notes: row.notes,
    description: row.description,
    whereToSniff: row.whereToSniff,
    imageUrl: row.imageUrl,
    imageFraming: row.imageFraming,
    needsSpotCheck: row.needsSpotCheck,
    spotCheckNote: row.spotCheckNote,
    createdAt: row.createdAt.toISOString(),
    house: {
      id: row.houseId,
      slug: row.houseSlug,
      name: row.houseName,
      originTier: row.houseOriginTier,
      country: row.houseCountry,
      status: row.houseStatus,
    },
    submitter:
      row.submitterId && row.submitterHandle && row.submitterDisplayName
        ? {
            id: row.submitterId,
            handle: row.submitterHandle,
            displayName: row.submitterDisplayName,
          }
        : null,
    shelfEntryCount: shelfCountMap.get(row.id) ?? 0,
    reviewCount: reviewCountMap.get(row.id) ?? 0,
    inspiredByTarget: inspiredByMap.get(row.id) ?? null,
  }));

  const reporterCollector = alias(collectors, 'reporter_collector');
  const authorCollector = alias(collectors, 'author_collector');
  const auditActorCollector = alias(collectors, 'audit_actor_collector');

  const [openReviewReports, openRecRequestReports, openRecReplyReports, auditRows] =
    await Promise.all([
      db
        .select({
          reportId: reviewReports.id,
          reviewId: reviews.id,
          reason: reviewReports.reason,
          details: reviewReports.details,
          createdAt: reviewReports.createdAt,
          reporterHandle: reporterCollector.handle,
          reporterDisplayName: reporterCollector.displayName,
          authorHandle: authorCollector.handle,
          authorDisplayName: authorCollector.displayName,
          fragranceName: fragrances.name,
          fragranceSlug: fragrances.slug,
          houseName: houses.name,
          rating: reviews.rating,
          commentary: reviews.commentary,
        })
        .from(reviewReports)
        .innerJoin(reviews, eq(reviewReports.reviewId, reviews.id))
        .innerJoin(fragrances, eq(reviews.fragranceId, fragrances.id))
        .innerJoin(houses, eq(fragrances.houseId, houses.id))
        .innerJoin(reporterCollector, eq(reviewReports.collectorId, reporterCollector.id))
        .innerJoin(authorCollector, eq(reviews.collectorId, authorCollector.id))
        .where(and(eq(reviewReports.status, 'open'), eq(reviews.status, 'visible')))
        .orderBy(desc(reviewReports.createdAt)),

      db
        .select({
          reportId: recRequestReports.id,
          recRequestId: recRequests.id,
          reason: recRequestReports.reason,
          details: recRequestReports.details,
          createdAt: recRequestReports.createdAt,
          reporterHandle: reporterCollector.handle,
          reporterDisplayName: reporterCollector.displayName,
          authorHandle: authorCollector.handle,
          authorDisplayName: authorCollector.displayName,
          prompt: recRequests.prompt,
          wearContext: recRequests.wearContext,
          priceTier: recRequests.priceTier,
        })
        .from(recRequestReports)
        .innerJoin(recRequests, eq(recRequestReports.recRequestId, recRequests.id))
        .innerJoin(
          reporterCollector,
          eq(recRequestReports.collectorId, reporterCollector.id),
        )
        .innerJoin(authorCollector, eq(recRequests.collectorId, authorCollector.id))
        .where(and(eq(recRequestReports.status, 'open'), eq(recRequests.status, 'open')))
        .orderBy(desc(recRequestReports.createdAt)),

      db
        .select({
          reportId: recReplyReports.id,
          replyId: recReplies.id,
          recRequestId: recRequests.id,
          reason: recReplyReports.reason,
          details: recReplyReports.details,
          createdAt: recReplyReports.createdAt,
          reporterHandle: reporterCollector.handle,
          reporterDisplayName: reporterCollector.displayName,
          authorHandle: authorCollector.handle,
          authorDisplayName: authorCollector.displayName,
          explanation: recReplies.explanation,
          requestPrompt: recRequests.prompt,
        })
        .from(recReplyReports)
        .innerJoin(recReplies, eq(recReplyReports.replyId, recReplies.id))
        .innerJoin(recRequests, eq(recReplies.recRequestId, recRequests.id))
        .innerJoin(
          reporterCollector,
          eq(recReplyReports.collectorId, reporterCollector.id),
        )
        .innerJoin(authorCollector, eq(recReplies.collectorId, authorCollector.id))
        .where(and(eq(recReplyReports.status, 'open'), eq(recReplies.status, 'visible')))
        .orderBy(desc(recReplyReports.createdAt)),

      db
        .select({
          id: moderationAuditLogs.id,
          action: moderationAuditLogs.action,
          targetType: moderationAuditLogs.targetType,
          targetId: moderationAuditLogs.targetId,
          metadata: moderationAuditLogs.metadata,
          createdAt: moderationAuditLogs.createdAt,
          actorHandle: auditActorCollector.handle,
        })
        .from(moderationAuditLogs)
        .leftJoin(
          auditActorCollector,
          eq(moderationAuditLogs.actorCollectorId, auditActorCollector.id),
        )
        .orderBy(desc(moderationAuditLogs.createdAt))
        .limit(30),
    ]);

  const openReports: AdminFlaggedReportItem[] = [
    ...openReviewReports.map((row) => ({
      reportId: row.reportId,
      reportType: 'review' as const,
      targetId: row.reviewId,
      reason: row.reason,
      details: row.details,
      createdAt: row.createdAt.toISOString(),
      reporter: {
        handle: row.reporterHandle,
        displayName: row.reporterDisplayName,
      },
      author: {
        handle: row.authorHandle,
        displayName: row.authorDisplayName,
      },
      contextTitle: `${row.fragranceName} — ${row.houseName}`,
      contextHref: `/fragrances/${row.fragranceSlug}`,
      excerpt: row.commentary?.trim() || `${row.rating}/5 rating (no written commentary)`,
      metaSummary: `${row.rating}/5 Review`,
    })),
    ...openRecRequestReports.map((row) => ({
      reportId: row.reportId,
      reportType: 'rec_request' as const,
      targetId: row.recRequestId,
      reason: row.reason,
      details: row.details,
      createdAt: row.createdAt.toISOString(),
      reporter: {
        handle: row.reporterHandle,
        displayName: row.reporterDisplayName,
      },
      author: {
        handle: row.authorHandle,
        displayName: row.authorDisplayName,
      },
      contextTitle: 'Rec Request',
      contextHref: `/recs/${row.recRequestId}`,
      excerpt: row.prompt,
      metaSummary: [row.wearContext, row.priceTier].filter(Boolean).join(' · ') || 'Rec Request',
    })),
    ...openRecReplyReports.map((row) => ({
      reportId: row.reportId,
      reportType: 'rec_reply' as const,
      targetId: row.replyId,
      reason: row.reason,
      details: row.details,
      createdAt: row.createdAt.toISOString(),
      reporter: {
        handle: row.reporterHandle,
        displayName: row.reporterDisplayName,
      },
      author: {
        handle: row.authorHandle,
        displayName: row.authorDisplayName,
      },
      contextTitle: `Reply on: ${row.requestPrompt.slice(0, 72)}`,
      contextHref: `/recs/${row.recRequestId}`,
      excerpt: row.explanation,
      metaSummary: 'Rec Reply',
    })),
  ].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

  const recentAuditLogs: AdminAuditLogItem[] = auditRows.map((row) => ({
    id: row.id,
    action: row.action,
    targetType: row.targetType,
    targetId: row.targetId,
    actorHandle: row.actorHandle ?? null,
    metadata: row.metadata ?? {},
    createdAt: row.createdAt.toISOString(),
  }));

  return {
    pendingSubmissions,
    openReports,
    recentAuditLogs,
    counts: {
      pendingSubmissions: pendingSubmissions.length,
      openReports: openReports.length,
      recentAuditLogs: recentAuditLogs.length,
    },
  };
}

export type ApproveSubmissionResult =
  | {
      ok: true;
      fragranceId: string;
      slug: string;
      houseSlug: string;
      submitterHandle: string | null;
      action: ModerationAction;
    }
  | {
      ok: false;
      code: 'not_found' | 'not_pending' | 'house_not_found';
      error: string;
    };

/**
 * Approves (or Edits & Approves) a pending Catalog Submission, publishing both
 * the Fragrance (and its pending proposed House if applicable) with clean canonical slugs.
 */
export async function approveCatalogSubmission(
  adminCollectorId: string,
  fragranceId: string,
  edits: AdminSubmissionApproveInput = {},
): Promise<ApproveSubmissionResult> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        id: fragrances.id,
        slug: fragrances.slug,
        name: fragrances.name,
        houseId: fragrances.houseId,
        concentration: fragrances.concentration,
        launchYear: fragrances.launchYear,
        priceTier: fragrances.priceTier,
        accords: fragrances.accords,
        notes: fragrances.notes,
        description: fragrances.description,
        whereToSniff: fragrances.whereToSniff,
        aliases: fragrances.aliases,
        needsSpotCheck: fragrances.needsSpotCheck,
        spotCheckNote: fragrances.spotCheckNote,
        status: fragrances.status,
        submittedByCollectorId: fragrances.submittedByCollectorId,
      })
      .from(fragrances)
      .where(eq(fragrances.id, fragranceId))
      .limit(1);

    if (!existing) {
      return {
        ok: false as const,
        code: 'not_found' as const,
        error: 'Catalog Submission not found.',
      };
    }

    if (existing.status !== 'pending') {
      return {
        ok: false as const,
        code: 'not_pending' as const,
        error: `Catalog Submission is already ${existing.status}.`,
      };
    }

    let resolvedHouseId = existing.houseId;
    let resolvedHouseName = '';
    let resolvedHouseSlug = '';

    if (edits.houseId && edits.houseId !== existing.houseId) {
      const [targetHouse] = await tx
        .select({
          id: houses.id,
          name: houses.name,
          slug: houses.slug,
        })
        .from(houses)
        .where(and(eq(houses.id, edits.houseId), publishedHousesWhere()))
        .limit(1);

      if (!targetHouse) {
        return {
          ok: false as const,
          code: 'house_not_found' as const,
          error: 'Selected published House was not found.',
        };
      }
      resolvedHouseId = targetHouse.id;
      resolvedHouseName = targetHouse.name;
      resolvedHouseSlug = targetHouse.slug;
    } else {
      const [currentHouse] = await tx
        .select({
          id: houses.id,
          name: houses.name,
          slug: houses.slug,
          status: houses.status,
        })
        .from(houses)
        .where(eq(houses.id, existing.houseId))
        .limit(1);

      if (!currentHouse) {
        return {
          ok: false as const,
          code: 'house_not_found' as const,
          error: 'Associated House was not found.',
        };
      }

      resolvedHouseName = currentHouse.name;
      resolvedHouseSlug = currentHouse.slug;

      if (currentHouse.status === 'pending') {
        const canonicalHouseSlug = await resolveUniqueHouseSlug(
          tx,
          currentHouse.name,
          currentHouse.id,
        );
        await tx
          .update(houses)
          .set({
            status: 'published',
            slug: canonicalHouseSlug,
            updatedAt: new Date(),
          })
          .where(eq(houses.id, currentHouse.id));
        resolvedHouseSlug = canonicalHouseSlug;
      }
    }

    const nextName = edits.name?.trim() || existing.name;
    const nextAliases =
      edits.aliases !== undefined
        ? normalizeAliasesList(edits.aliases)
        : existing.aliases;
    const nextAccords =
      edits.accords !== undefined
        ? normalizeAccordList(edits.accords)
        : existing.accords;
    const nextNotes =
      edits.notes !== undefined
        ? {
            top: normalizeNoteList(edits.notes.top),
            heart: normalizeNoteList(edits.notes.heart),
            base: normalizeNoteList(edits.notes.base),
          }
        : existing.notes;

    const canonicalSlug = await resolveUniqueFragranceSlug(
      tx,
      resolvedHouseName,
      nextName,
      existing.id,
    );

    const editedFields = Object.keys(edits).filter(
      (key) => key !== 'note' && edits[key as keyof AdminSubmissionApproveInput] !== undefined,
    );
    const action: ModerationAction =
      editedFields.length > 0 ? 'edit_approve_submission' : 'approve_submission';

    await tx
      .update(fragrances)
      .set({
        slug: canonicalSlug,
        houseId: resolvedHouseId,
        name: nextName,
        concentration: edits.concentration ?? existing.concentration,
        launchYear:
          edits.launchYear !== undefined ? edits.launchYear : existing.launchYear,
        priceTier:
          edits.priceTier !== undefined ? edits.priceTier : existing.priceTier,
        accords: nextAccords,
        notes: nextNotes,
        description:
          edits.description !== undefined
            ? edits.description.trim() || existing.description
            : existing.description,
        whereToSniff:
          edits.whereToSniff !== undefined
            ? edits.whereToSniff?.trim() || null
            : existing.whereToSniff,
        aliases: nextAliases,
        aliasesText: buildAliasesText(nextAliases),
        needsSpotCheck:
          edits.needsSpotCheck !== undefined
            ? edits.needsSpotCheck
            : existing.needsSpotCheck,
        spotCheckNote:
          edits.spotCheckNote !== undefined
            ? edits.spotCheckNote?.trim() || null
            : existing.spotCheckNote,
        status: 'published',
        updatedAt: new Date(),
      })
      .where(eq(fragrances.id, existing.id));

    await tx.insert(moderationAuditLogs).values({
      actorCollectorId: adminCollectorId,
      action,
      targetType: 'fragrance',
      targetId: existing.id,
      metadata: {
        previousSlug: existing.slug,
        canonicalSlug,
        fragranceName: nextName,
        houseSlug: resolvedHouseSlug,
        editedFields,
        note: edits.note?.trim() || null,
      },
    });

    let submitterHandle: string | null = null;
    if (existing.submittedByCollectorId) {
      const [submitter] = await tx
        .select({ handle: collectors.handle })
        .from(collectors)
        .where(eq(collectors.id, existing.submittedByCollectorId))
        .limit(1);
      submitterHandle = submitter?.handle ?? null;
    }

    return {
      ok: true as const,
      fragranceId: existing.id,
      slug: canonicalSlug,
      houseSlug: resolvedHouseSlug,
      submitterHandle,
      action,
    };
  });
}

export type RejectSubmissionResult =
  | {
      ok: true;
      fragranceId: string;
      submitterHandle: string | null;
    }
  | {
      ok: false;
      code: 'not_found' | 'not_pending';
      error: string;
    };

/**
 * Rejects a pending Catalog Submission so it never enters the public catalog,
 * preserving an audit record.
 */
export async function rejectCatalogSubmission(
  adminCollectorId: string,
  fragranceId: string,
  reason?: string,
): Promise<RejectSubmissionResult> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        id: fragrances.id,
        name: fragrances.name,
        houseId: fragrances.houseId,
        status: fragrances.status,
        submittedByCollectorId: fragrances.submittedByCollectorId,
      })
      .from(fragrances)
      .where(eq(fragrances.id, fragranceId))
      .limit(1);

    if (!existing) {
      return {
        ok: false as const,
        code: 'not_found' as const,
        error: 'Catalog Submission not found.',
      };
    }

    if (existing.status !== 'pending') {
      return {
        ok: false as const,
        code: 'not_pending' as const,
        error: `Catalog Submission is already ${existing.status}.`,
      };
    }

    await tx
      .update(fragrances)
      .set({
        status: 'rejected',
        updatedAt: new Date(),
      })
      .where(eq(fragrances.id, existing.id));

    const [houseRow] = await tx
      .select({ id: houses.id, status: houses.status })
      .from(houses)
      .where(eq(houses.id, existing.houseId))
      .limit(1);

    if (houseRow?.status === 'pending') {
      const [otherCount] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(fragrances)
        .where(
          and(
            eq(fragrances.houseId, houseRow.id),
            ne(fragrances.id, existing.id),
            inArray(fragrances.status, ['pending', 'published']),
          ),
        );

      if ((otherCount?.count ?? 0) === 0) {
        await tx
          .update(houses)
          .set({ status: 'rejected', updatedAt: new Date() })
          .where(eq(houses.id, houseRow.id));
      }
    }

    await tx.insert(moderationAuditLogs).values({
      actorCollectorId: adminCollectorId,
      action: 'reject_submission',
      targetType: 'fragrance',
      targetId: existing.id,
      metadata: {
        fragranceName: existing.name,
        reason: reason?.trim() || null,
      },
    });

    let submitterHandle: string | null = null;
    if (existing.submittedByCollectorId) {
      const [submitter] = await tx
        .select({ handle: collectors.handle })
        .from(collectors)
        .where(eq(collectors.id, existing.submittedByCollectorId))
        .limit(1);
      submitterHandle = submitter?.handle ?? null;
    }

    return {
      ok: true as const,
      fragranceId: existing.id,
      submitterHandle,
    };
  });
}

export type MergeSubmissionResult =
  | {
      ok: true;
      sourceFragranceId: string;
      targetFragranceId: string;
      targetSlug: string;
      repointedShelfEntries: number;
      dedupedShelfEntries: number;
      repointedReviews: number;
      dedupedReviews: number;
      affectedCollectorHandles: string[];
    }
  | {
      ok: false;
      code: 'same_fragrance' | 'source_not_found' | 'source_not_pending' | 'target_not_found';
      error: string;
    };

/**
 * Atomically merges a duplicate pending Catalog Submission into an existing
 * canonical published Fragrance:
 * - Repoints all Shelf Entries to the canonical Fragrance; if a Collector
 *   already has a Shelf Entry on the target, merges fields cleanly and deletes
 *   the duplicate row without hitting unique-constraint errors.
 * - Repoints all Reviews to the canonical Fragrance; if a Collector already
 *   reviewed the target, deduplicates cleanly without unique-constraint errors.
 * - Marks the duplicate Fragrance `status = 'merged'` with `mergedIntoFragranceId`.
 * - Records an immutable audit entry in `moderation_audit_logs`.
 */
export async function mergeCatalogSubmission(
  adminCollectorId: string,
  sourceFragranceId: string,
  targetFragranceId: string,
  note?: string,
): Promise<MergeSubmissionResult> {
  if (sourceFragranceId === targetFragranceId) {
    return {
      ok: false,
      code: 'same_fragrance',
      error: 'Cannot merge a Fragrance into itself.',
    };
  }

  const db = getDb();

  return db.transaction(async (tx) => {
    const [source] = await tx
      .select({
        id: fragrances.id,
        name: fragrances.name,
        houseId: fragrances.houseId,
        status: fragrances.status,
        submittedByCollectorId: fragrances.submittedByCollectorId,
      })
      .from(fragrances)
      .where(eq(fragrances.id, sourceFragranceId))
      .limit(1);

    if (!source) {
      return {
        ok: false as const,
        code: 'source_not_found' as const,
        error: 'Pending Catalog Submission not found.',
      };
    }

    if (source.status !== 'pending') {
      return {
        ok: false as const,
        code: 'source_not_pending' as const,
        error: `Catalog Submission is already ${source.status}.`,
      };
    }

    const [target] = await tx
      .select({
        id: fragrances.id,
        slug: fragrances.slug,
        name: fragrances.name,
      })
      .from(fragrances)
      .where(and(eq(fragrances.id, targetFragranceId), publishedFragrancesWhere()))
      .limit(1);

    if (!target) {
      return {
        ok: false as const,
        code: 'target_not_found' as const,
        error: 'Target canonical Fragrance was not found in the published catalog.',
      };
    }

    const affectedCollectorIds = new Set<string>();
    if (source.submittedByCollectorId) {
      affectedCollectorIds.add(source.submittedByCollectorId);
    }

    // 1. Repoint / merge Shelf Entries atomically (privateNote stays strictly inside DB tx).
    const sourceShelfRows = await tx
      .select({
        id: shelfEntries.id,
        collectorId: shelfEntries.collectorId,
        status: shelfEntries.status,
        bottleFormat: shelfEntries.bottleFormat,
        personalRating: shelfEntries.personalRating,
        privateNote: shelfEntries.privateNote,
        isSignatureTray: shelfEntries.isSignatureTray,
      })
      .from(shelfEntries)
      .where(eq(shelfEntries.fragranceId, source.id));

    let repointedShelfEntries = 0;
    let dedupedShelfEntries = 0;

    if (sourceShelfRows.length > 0) {
      const shelfCollectorIds = sourceShelfRows.map((row) => row.collectorId);
      for (const cid of shelfCollectorIds) affectedCollectorIds.add(cid);

      const existingTargetShelfRows = await tx
        .select({
          id: shelfEntries.id,
          collectorId: shelfEntries.collectorId,
          status: shelfEntries.status,
          bottleFormat: shelfEntries.bottleFormat,
          personalRating: shelfEntries.personalRating,
          privateNote: shelfEntries.privateNote,
          isSignatureTray: shelfEntries.isSignatureTray,
        })
        .from(shelfEntries)
        .where(
          and(
            eq(shelfEntries.fragranceId, target.id),
            inArray(shelfEntries.collectorId, shelfCollectorIds),
          ),
        );

      const targetShelfByCollector = new Map(
        existingTargetShelfRows.map((row) => [row.collectorId, row]),
      );

      for (const srcEntry of sourceShelfRows) {
        const existingTarget = targetShelfByCollector.get(srcEntry.collectorId);
        if (existingTarget) {
          const merged = mergeShelfEntryFields(srcEntry, existingTarget);
          await tx
            .update(shelfEntries)
            .set({
              status: merged.status,
              bottleFormat: merged.bottleFormat,
              personalRating: merged.personalRating,
              privateNote: merged.privateNote,
              isSignatureTray: merged.isSignatureTray,
              updatedAt: new Date(),
            })
            .where(eq(shelfEntries.id, existingTarget.id));

          await tx.delete(shelfEntries).where(eq(shelfEntries.id, srcEntry.id));
          dedupedShelfEntries += 1;
        } else {
          await tx
            .update(shelfEntries)
            .set({
              fragranceId: target.id,
              updatedAt: new Date(),
            })
            .where(eq(shelfEntries.id, srcEntry.id));
          repointedShelfEntries += 1;
        }
      }
    }

    // 2. Repoint / deduplicate Reviews atomically.
    const sourceReviewRows = await tx
      .select({
        id: reviews.id,
        collectorId: reviews.collectorId,
        rating: reviews.rating,
      })
      .from(reviews)
      .where(eq(reviews.fragranceId, source.id));

    let repointedReviews = 0;
    let dedupedReviews = 0;

    if (sourceReviewRows.length > 0) {
      const reviewCollectorIds = sourceReviewRows.map((row) => row.collectorId);
      for (const cid of reviewCollectorIds) affectedCollectorIds.add(cid);

      const existingTargetReviews = await tx
        .select({ collectorId: reviews.collectorId })
        .from(reviews)
        .where(
          and(
            eq(reviews.fragranceId, target.id),
            inArray(reviews.collectorId, reviewCollectorIds),
          ),
        );

      const plan = resolveReviewMergePlan(
        sourceReviewRows,
        new Set(existingTargetReviews.map((row) => row.collectorId)),
      );

      if (plan.repointReviewIds.length > 0) {
        await tx
          .update(reviews)
          .set({
            fragranceId: target.id,
            updatedAt: new Date(),
          })
          .where(inArray(reviews.id, plan.repointReviewIds));
        repointedReviews = plan.repointReviewIds.length;
      }

      if (plan.dedupeReviewIds.length > 0) {
        await tx.delete(reviews).where(inArray(reviews.id, plan.dedupeReviewIds));
        dedupedReviews = plan.dedupeReviewIds.length;
      }
    }

    // 3. Mark source Fragrance as merged (and clean up orphan pending proposed House).
    await tx
      .update(fragrances)
      .set({
        status: 'merged',
        mergedIntoFragranceId: target.id,
        updatedAt: new Date(),
      })
      .where(eq(fragrances.id, source.id));

    const [sourceHouse] = await tx
      .select({ id: houses.id, status: houses.status })
      .from(houses)
      .where(eq(houses.id, source.houseId))
      .limit(1);

    if (sourceHouse?.status === 'pending') {
      const [otherCount] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(fragrances)
        .where(
          and(
            eq(fragrances.houseId, sourceHouse.id),
            ne(fragrances.id, source.id),
            inArray(fragrances.status, ['pending', 'published']),
          ),
        );

      if ((otherCount?.count ?? 0) === 0) {
        await tx
          .update(houses)
          .set({ status: 'merged', updatedAt: new Date() })
          .where(eq(houses.id, sourceHouse.id));
      }
    }

    // 4. Write immutable audit record.
    await tx.insert(moderationAuditLogs).values({
      actorCollectorId: adminCollectorId,
      action: 'merge_submission',
      targetType: 'fragrance',
      targetId: source.id,
      metadata: {
        sourceName: source.name,
        mergedIntoFragranceId: target.id,
        targetName: target.name,
        targetSlug: target.slug,
        repointedShelfEntries,
        dedupedShelfEntries,
        repointedReviews,
        dedupedReviews,
        note: note?.trim() || null,
      },
    });

    const affectedCollectorHandles: string[] = [];
    if (affectedCollectorIds.size > 0) {
      const handleRows = await tx
        .select({ handle: collectors.handle })
        .from(collectors)
        .where(inArray(collectors.id, [...affectedCollectorIds]));
      for (const row of handleRows) {
        affectedCollectorHandles.push(row.handle);
      }
    }

    return {
      ok: true as const,
      sourceFragranceId: source.id,
      targetFragranceId: target.id,
      targetSlug: target.slug,
      repointedShelfEntries,
      dedupedShelfEntries,
      repointedReviews,
      dedupedReviews,
      affectedCollectorHandles,
    };
  });
}

export type ModerateReportResult =
  | {
      ok: true;
      reportId: string;
      reportType: AdminReportType;
      action: AdminReportAction;
      fragranceSlug?: string;
      recRequestId?: string;
    }
  | {
      ok: false;
      code: 'not_found' | 'already_handled';
      error: string;
    };

/**
 * Moderates a flagged Review, Rec Request, or Rec Reply report:
 * - `hide`: hides the content from public views immediately, resolves open reports,
 *   and records an immutable audit log entry.
 * - `dismiss`: keeps content visible, dismisses the report, and records an audit log entry.
 */
export async function moderateFlaggedReport(
  adminCollectorId: string,
  reportType: AdminReportType,
  reportId: string,
  action: AdminReportAction,
  note?: string,
): Promise<ModerateReportResult> {
  const db = getDb();

  return db.transaction(async (tx) => {
    if (reportType === 'review') {
      const [report] = await tx
        .select({
          id: reviewReports.id,
          reviewId: reviewReports.reviewId,
          status: reviewReports.status,
          reason: reviewReports.reason,
          fragranceSlug: fragrances.slug,
        })
        .from(reviewReports)
        .innerJoin(reviews, eq(reviewReports.reviewId, reviews.id))
        .innerJoin(fragrances, eq(reviews.fragranceId, fragrances.id))
        .where(eq(reviewReports.id, reportId))
        .limit(1);

      if (!report) {
        return { ok: false as const, code: 'not_found' as const, error: 'Report not found.' };
      }
      if (report.status !== 'open') {
        return {
          ok: false as const,
          code: 'already_handled' as const,
          error: `Report is already ${report.status}.`,
        };
      }

      if (action === 'hide') {
        await tx
          .update(reviews)
          .set({ status: 'hidden', updatedAt: new Date() })
          .where(eq(reviews.id, report.reviewId));

        await tx
          .update(reviewReports)
          .set({ status: 'resolved' })
          .where(
            and(
              eq(reviewReports.reviewId, report.reviewId),
              eq(reviewReports.status, 'open'),
            ),
          );

        await tx.insert(moderationAuditLogs).values({
          actorCollectorId: adminCollectorId,
          action: 'hide_review',
          targetType: 'review',
          targetId: report.reviewId,
          metadata: {
            reportId: report.id,
            reason: report.reason,
            fragranceSlug: report.fragranceSlug,
            note: note?.trim() || null,
          },
        });
      } else {
        await tx
          .update(reviewReports)
          .set({ status: 'dismissed' })
          .where(eq(reviewReports.id, report.id));

        await tx.insert(moderationAuditLogs).values({
          actorCollectorId: adminCollectorId,
          action: 'dismiss_review_report',
          targetType: 'review_report',
          targetId: report.id,
          metadata: {
            reviewId: report.reviewId,
            reason: report.reason,
            note: note?.trim() || null,
          },
        });
      }

      return {
        ok: true as const,
        reportId: report.id,
        reportType,
        action,
        fragranceSlug: report.fragranceSlug,
      };
    }

    if (reportType === 'rec_request') {
      const [report] = await tx
        .select({
          id: recRequestReports.id,
          recRequestId: recRequestReports.recRequestId,
          status: recRequestReports.status,
          reason: recRequestReports.reason,
        })
        .from(recRequestReports)
        .innerJoin(recRequests, eq(recRequestReports.recRequestId, recRequests.id))
        .where(eq(recRequestReports.id, reportId))
        .limit(1);

      if (!report) {
        return { ok: false as const, code: 'not_found' as const, error: 'Report not found.' };
      }
      if (report.status !== 'open') {
        return {
          ok: false as const,
          code: 'already_handled' as const,
          error: `Report is already ${report.status}.`,
        };
      }

      if (action === 'hide') {
        await tx
          .update(recRequests)
          .set({ status: 'hidden', updatedAt: new Date() })
          .where(eq(recRequests.id, report.recRequestId));

        await tx
          .update(recRequestReports)
          .set({ status: 'resolved' })
          .where(
            and(
              eq(recRequestReports.recRequestId, report.recRequestId),
              eq(recRequestReports.status, 'open'),
            ),
          );

        await tx.insert(moderationAuditLogs).values({
          actorCollectorId: adminCollectorId,
          action: 'hide_rec_request',
          targetType: 'rec_request',
          targetId: report.recRequestId,
          metadata: {
            reportId: report.id,
            reason: report.reason,
            note: note?.trim() || null,
          },
        });
      } else {
        await tx
          .update(recRequestReports)
          .set({ status: 'dismissed' })
          .where(eq(recRequestReports.id, report.id));

        await tx.insert(moderationAuditLogs).values({
          actorCollectorId: adminCollectorId,
          action: 'dismiss_rec_request_report',
          targetType: 'rec_request_report',
          targetId: report.id,
          metadata: {
            recRequestId: report.recRequestId,
            reason: report.reason,
            note: note?.trim() || null,
          },
        });
      }

      return {
        ok: true as const,
        reportId: report.id,
        reportType,
        action,
        recRequestId: report.recRequestId,
      };
    }

    // rec_reply
    const [report] = await tx
      .select({
        id: recReplyReports.id,
        replyId: recReplyReports.replyId,
        recRequestId: recReplies.recRequestId,
        status: recReplyReports.status,
        reason: recReplyReports.reason,
      })
      .from(recReplyReports)
      .innerJoin(recReplies, eq(recReplyReports.replyId, recReplies.id))
      .where(eq(recReplyReports.id, reportId))
      .limit(1);

    if (!report) {
      return { ok: false as const, code: 'not_found' as const, error: 'Report not found.' };
    }
    if (report.status !== 'open') {
      return {
        ok: false as const,
        code: 'already_handled' as const,
        error: `Report is already ${report.status}.`,
      };
    }

    if (action === 'hide') {
      await tx
        .update(recReplies)
        .set({ status: 'hidden', updatedAt: new Date() })
        .where(eq(recReplies.id, report.replyId));

      await tx
        .update(recReplyReports)
        .set({ status: 'resolved' })
        .where(
          and(
            eq(recReplyReports.replyId, report.replyId),
            eq(recReplyReports.status, 'open'),
          ),
        );

      await tx.insert(moderationAuditLogs).values({
        actorCollectorId: adminCollectorId,
        action: 'hide_rec_reply',
        targetType: 'rec_reply',
        targetId: report.replyId,
        metadata: {
          reportId: report.id,
          recRequestId: report.recRequestId,
          reason: report.reason,
          note: note?.trim() || null,
        },
      });
    } else {
      await tx
        .update(recReplyReports)
        .set({ status: 'dismissed' })
        .where(eq(recReplyReports.id, report.id));

      await tx.insert(moderationAuditLogs).values({
        actorCollectorId: adminCollectorId,
        action: 'dismiss_rec_reply_report',
        targetType: 'rec_reply_report',
        targetId: report.id,
        metadata: {
          replyId: report.replyId,
          recRequestId: report.recRequestId,
          reason: report.reason,
          note: note?.trim() || null,
        },
      });
    }

    return {
      ok: true as const,
      reportId: report.id,
      reportType,
      action,
      recRequestId: report.recRequestId,
    };
  });
}

export type CreateRecRequestReportResult =
  | { ok: true; reportId: string }
  | { ok: false; code: 'request_not_found' | 'self_report' | 'already_reported' };

export async function createRecRequestReport(
  collectorId: string,
  recRequestId: string,
  input: RecReplyReportCreateInput,
): Promise<CreateRecRequestReportResult> {
  const db = getDb();

  const [target] = await db
    .select({
      id: recRequests.id,
      collectorId: recRequests.collectorId,
    })
    .from(recRequests)
    .where(and(eq(recRequests.id, recRequestId), eq(recRequests.status, 'open')))
    .limit(1);

  if (!target) {
    return { ok: false, code: 'request_not_found' };
  }

  if (target.collectorId === collectorId) {
    return { ok: false, code: 'self_report' };
  }

  const [inserted] = await db
    .insert(recRequestReports)
    .values({
      recRequestId: target.id,
      collectorId,
      reason: input.reason,
      details: input.details?.trim() || null,
      status: 'open',
    })
    .onConflictDoNothing({
      target: [recRequestReports.recRequestId, recRequestReports.collectorId],
    })
    .returning({ id: recRequestReports.id });

  if (!inserted) {
    return { ok: false, code: 'already_reported' };
  }

  return { ok: true, reportId: inserted.id };
}

type CollectorRoleRow = {
  id: string;
  authUserId: string | null;
  handle: string;
  displayName: string;
  role: CollectorRole;
  createdAt: Date;
  updatedAt: Date;
};

function toAdminCollectorSummary(row: CollectorRoleRow): AdminCollectorSummary {
  return {
    id: row.id,
    handle: row.handle,
    displayName: row.displayName,
    role: row.role,
    hasAuthAccount: row.authUserId !== null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function escapeLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * Lists all Collectors currently holding the `admin` role, ordered by handle.
 */
export async function listAdminCollectors(
  db: AppDatabase = getDb(),
): Promise<AdminCollectorSummary[]> {
  const rows = await db
    .select({
      id: collectors.id,
      authUserId: collectors.authUserId,
      handle: collectors.handle,
      displayName: collectors.displayName,
      role: collectors.role,
      createdAt: collectors.createdAt,
      updatedAt: collectors.updatedAt,
    })
    .from(collectors)
    .where(eq(collectors.role, 'admin'))
    .orderBy(asc(collectors.handle));

  return rows.map(toAdminCollectorSummary);
}

/**
 * Searches authenticated/linkable Collectors (`authUserId IS NOT NULL`) by `@handle`
 * or display name for Admin Role lookup.
 */
export async function searchLinkableCollectors(
  query: string,
  limit = 10,
  db: AppDatabase = getDb(),
): Promise<AdminCollectorSummary[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    return [];
  }

  const normalizedHandleQuery = normalizeCollectorHandle(trimmed);
  const safeLimit = Math.max(
    1,
    Math.min(Math.trunc(limit) || 10, ADMIN_COLLECTOR_SEARCH_MAX_RESULTS),
  );

  const handlePattern = `%${escapeLikePattern(normalizedHandleQuery || trimmed.toLowerCase())}%`;
  const displayNamePattern = `%${escapeLikePattern(trimmed)}%`;

  const rows = await db
    .select({
      id: collectors.id,
      authUserId: collectors.authUserId,
      handle: collectors.handle,
      displayName: collectors.displayName,
      role: collectors.role,
      createdAt: collectors.createdAt,
      updatedAt: collectors.updatedAt,
    })
    .from(collectors)
    .where(
      and(
        isNotNull(collectors.authUserId),
        or(
          ilike(collectors.handle, handlePattern),
          ilike(collectors.displayName, displayNamePattern),
        ),
      ),
    )
    .orderBy(
      sql`CASE WHEN ${collectors.handle} = ${normalizedHandleQuery} THEN 0 WHEN ${collectors.handle} LIKE ${`${escapeLikePattern(normalizedHandleQuery)}%`} THEN 1 ELSE 2 END`,
      asc(collectors.handle),
    )
    .limit(safeLimit);

  return rows.map(toAdminCollectorSummary);
}

export type AdminRoleTarget = { collectorId: string } | { handle: string };

export type SetCollectorAdminRoleInput = {
  target: AdminRoleTarget;
  nextRole: CollectorRole;
  source: AdminRoleSource;
  actorCollectorId: string | null;
  reason?: string | null;
};

export type SetCollectorAdminRoleErrorCode =
  | 'collector_not_found'
  | 'collector_unlinked'
  | 'self_demotion_forbidden'
  | 'last_admin_forbidden';

export type SetCollectorAdminRoleResult =
  | {
      ok: true;
      changed: boolean;
      collector: AdminCollectorSummary;
      previousRole: CollectorRole;
      nextRole: CollectorRole;
      auditLogId: string | null;
    }
  | {
      ok: false;
      code: SetCollectorAdminRoleErrorCode;
      error: string;
    };

/**
 * Atomically grants or revokes the `admin` role on a linked Collector inside a
 * Postgres transaction, enforcing all anti-lockout, self-demotion, idempotency,
 * and immutable `moderation_audit_logs` invariants (#58).
 */
export async function setCollectorAdminRole(
  input: SetCollectorAdminRoleInput,
  db: AppDatabase = getDb(),
): Promise<SetCollectorAdminRoleResult> {
  const normalizedReason =
    input.reason?.trim().slice(0, ADMIN_ROLE_REASON_MAX_LENGTH) || null;

  return db.transaction(async (tx) => {
    // Serialize admin role transitions across concurrent CLI/UI calls to prevent
    // TOCTOU races around the last-remaining-admin invariant.
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext('fragaddict:admin_role_transition'))`,
    );

    const lookupCondition =
      'collectorId' in input.target
        ? eq(collectors.id, input.target.collectorId)
        : eq(collectors.handle, normalizeCollectorHandle(input.target.handle));

    const [target] = await tx
      .select({
        id: collectors.id,
        authUserId: collectors.authUserId,
        handle: collectors.handle,
        displayName: collectors.displayName,
        role: collectors.role,
        createdAt: collectors.createdAt,
        updatedAt: collectors.updatedAt,
      })
      .from(collectors)
      .where(lookupCondition)
      .limit(1);

    if (!target) {
      return {
        ok: false as const,
        code: 'collector_not_found' as const,
        error:
          'handle' in input.target
            ? `Collector @${normalizeCollectorHandle(input.target.handle)} was not found.`
            : 'Target Collector was not found.',
      };
    }

    if (!target.authUserId) {
      return {
        ok: false as const,
        code: 'collector_unlinked' as const,
        error: `Collector @${target.handle} does not have a linked authenticated account and cannot hold an admin role.`,
      };
    }

    if (
      input.nextRole === 'collector' &&
      input.actorCollectorId !== null &&
      input.actorCollectorId === target.id
    ) {
      return {
        ok: false as const,
        code: 'self_demotion_forbidden' as const,
        error: 'You cannot revoke your own admin role.',
      };
    }

    if (target.role === input.nextRole) {
      return {
        ok: true as const,
        changed: false,
        collector: toAdminCollectorSummary(target),
        previousRole: target.role,
        nextRole: input.nextRole,
        auditLogId: null,
      };
    }

    if (target.role === 'admin' && input.nextRole === 'collector') {
      const [adminCountRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(collectors)
        .where(eq(collectors.role, 'admin'));

      if ((adminCountRow?.count ?? 0) <= 1) {
        return {
          ok: false as const,
          code: 'last_admin_forbidden' as const,
          error: 'Cannot revoke the last remaining Admin Collector.',
        };
      }
    }

    const [updated] = await tx
      .update(collectors)
      .set({
        role: input.nextRole,
        updatedAt: new Date(),
      })
      .where(eq(collectors.id, target.id))
      .returning({
        id: collectors.id,
        authUserId: collectors.authUserId,
        handle: collectors.handle,
        displayName: collectors.displayName,
        role: collectors.role,
        createdAt: collectors.createdAt,
        updatedAt: collectors.updatedAt,
      });

    const action: ModerationAction =
      input.nextRole === 'admin' ? 'grant_admin_role' : 'revoke_admin_role';

    const metadata: AdminRoleAuditMetadata = {
      source: input.source,
      targetHandle: updated.handle,
      previousRole: target.role,
      nextRole: input.nextRole,
      reason: normalizedReason,
    };

    const [auditRow] = await tx
      .insert(moderationAuditLogs)
      .values({
        actorCollectorId: input.actorCollectorId,
        action,
        targetType: 'collector',
        targetId: updated.id,
        metadata,
      })
      .returning({ id: moderationAuditLogs.id });

    return {
      ok: true as const,
      changed: true,
      collector: toAdminCollectorSummary(updated),
      previousRole: target.role,
      nextRole: input.nextRole,
      auditLogId: auditRow.id,
    };
  });
}

export async function grantAdminRole(
  input: Omit<SetCollectorAdminRoleInput, 'nextRole'>,
  db: AppDatabase = getDb(),
): Promise<SetCollectorAdminRoleResult> {
  return setCollectorAdminRole({ ...input, nextRole: 'admin' }, db);
}

export async function revokeAdminRole(
  input: Omit<SetCollectorAdminRoleInput, 'nextRole'>,
  db: AppDatabase = getDb(),
): Promise<SetCollectorAdminRoleResult> {
  return setCollectorAdminRole({ ...input, nextRole: 'collector' }, db);
}
