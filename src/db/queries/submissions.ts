import crypto from 'node:crypto';
import { and, asc, eq, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  publishedFragrancesWhere,
  publishedHousesWhere,
} from '@/db/queries/catalog';
import { fragrances, houses, inspiredByLinks, shelfEntries } from '@/db/schema';
import {
  inferWearContextsFromProfile,
  type CatalogStatus,
  type HouseOriginTier,
} from '@/domain/catalog';
import type { PublicShelfEntry } from '@/domain/shelf';
import {
  buildPendingHouseSlug,
  buildPendingSubmissionSlug,
  defaultCountryForOriginTier,
  type CatalogSubmissionCreateInput,
  type PublishedHouseOption,
} from '@/domain/submissions';

/**
 * Lists strictly published Houses for the Submit Fragrance House selector.
 */
export async function listPublishedHouses(): Promise<PublishedHouseOption[]> {
  const db = getDb();
  return db
    .select({
      id: houses.id,
      slug: houses.slug,
      name: houses.name,
      originTier: houses.originTier,
      country: houses.country,
    })
    .from(houses)
    .where(publishedHousesWhere())
    .orderBy(asc(houses.name));
}

export type CreateSubmissionErrorCode =
  | 'house_not_found'
  | 'inspired_target_not_found';

export type CreateSubmissionResult =
  | {
      ok: true;
      entry: PublicShelfEntry;
      fragrance: {
        id: string;
        slug: string;
        name: string;
        status: CatalogStatus;
        imageUrl: string | null;
      };
      house: {
        id: string;
        slug: string;
        name: string;
        status: CatalogStatus;
      };
    }
  | {
      ok: false;
      code: CreateSubmissionErrorCode;
      error: string;
    };

/**
 * Atomically creates a `pending` Fragrance (plus optional `pending` proposed House
 * and optional unverified Inspired-By Link) and immediately attaches a Shelf Entry
 * to the submitter's own Shelf (ADR-0003).
 */
export async function createPendingCatalogSubmission(
  collectorId: string,
  input: CatalogSubmissionCreateInput,
  resolvedImageUrl: string | null,
): Promise<CreateSubmissionResult> {
  const db = getDb();

  return db.transaction(async (tx) => {
    let resolvedHouse: {
      id: string;
      slug: string;
      name: string;
      originTier: HouseOriginTier;
      status: CatalogStatus;
    };

    if (input.houseMode === 'existing') {
      const [existingHouse] = await tx
        .select({
          id: houses.id,
          slug: houses.slug,
          name: houses.name,
          originTier: houses.originTier,
          status: houses.status,
        })
        .from(houses)
        .where(and(eq(houses.id, input.houseId!), publishedHousesWhere()))
        .limit(1);

      if (!existingHouse) {
        return {
          ok: false as const,
          code: 'house_not_found' as const,
          error: 'Selected House was not found in the published catalog.',
        };
      }
      resolvedHouse = existingHouse;
    } else {
      const proposedName = input.proposedHouseName!.trim();
      const originTier = input.proposedHouseOriginTier!;
      const country =
        input.proposedHouseCountry?.trim() || defaultCountryForOriginTier(originTier);
      const houseSuffix = crypto.randomUUID().slice(0, 8);
      const houseSlug = buildPendingHouseSlug(proposedName, houseSuffix);

      const [insertedHouse] = await tx
        .insert(houses)
        .values({
          slug: houseSlug,
          name: proposedName,
          originTier,
          country,
          summary: `Community-proposed ${originTier} House awaiting catalog moderation.`,
          whereToSniff: [],
          sources: [],
          status: 'pending',
          submittedByCollectorId: collectorId,
        })
        .returning({
          id: houses.id,
          slug: houses.slug,
          name: houses.name,
          originTier: houses.originTier,
          status: houses.status,
        });

      resolvedHouse = insertedHouse;
    }

    let inspiredTargetId: string | null = null;
    if (input.inspiredByFragranceId) {
      const [target] = await tx
        .select({ id: fragrances.id })
        .from(fragrances)
        .where(
          and(
            eq(fragrances.id, input.inspiredByFragranceId),
            publishedFragrancesWhere(),
          ),
        )
        .limit(1);

      if (!target) {
        return {
          ok: false as const,
          code: 'inspired_target_not_found' as const,
          error: 'Selected Inspired-By target Fragrance was not found in the published catalog.',
        };
      }
      inspiredTargetId = target.id;
    }

    const fragranceSuffix = crypto.randomUUID().slice(0, 8);
    const fragranceSlug = buildPendingSubmissionSlug(
      resolvedHouse.name,
      input.name,
      fragranceSuffix,
    );
    const description =
      input.description?.trim() ||
      'Community-submitted Fragrance awaiting catalog moderation.';

    const [insertedFragrance] = await tx
      .insert(fragrances)
      .values({
        slug: fragranceSlug,
        houseId: resolvedHouse.id,
        name: input.name.trim(),
        aliases: [],
        aliasesText: '',
        concentration: input.concentration,
        launchYear: null,
        priceTier: input.priceTier ?? null,
        accords: input.accords,
        notes: input.notes,
        description,
        whereToSniff: null,
        imageUrl: resolvedImageUrl,
        imageFraming: resolvedImageUrl ? 'cover' : 'typographic',
        imageWidePad: false,
        imageSoftBg: false,
        needsSpotCheck: false,
        spotCheckNote: null,
        sources: [],
        featuredOrder: 999,
        status: 'pending',
        submittedByCollectorId: collectorId,
      })
      .returning({
        id: fragrances.id,
        slug: fragrances.slug,
        name: fragrances.name,
        concentration: fragrances.concentration,
        launchYear: fragrances.launchYear,
        priceTier: fragrances.priceTier,
        accords: fragrances.accords,
        notes: fragrances.notes,
        description: fragrances.description,
        imageUrl: fragrances.imageUrl,
        imageFraming: fragrances.imageFraming,
        imageWidePad: fragrances.imageWidePad,
        imageSoftBg: fragrances.imageSoftBg,
        status: fragrances.status,
      });

    if (inspiredTargetId) {
      await tx.insert(inspiredByLinks).values({
        inspiredFragranceId: insertedFragrance.id,
        originalFragranceId: inspiredTargetId,
        linkVerified: false,
      });
    }

    const [trayCountRow] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(shelfEntries)
      .where(
        and(
          eq(shelfEntries.collectorId, collectorId),
          eq(shelfEntries.status, 'Owned'),
          eq(shelfEntries.isSignatureTray, true),
        ),
      );

    const isSignatureTray =
      input.shelfStatus === 'Owned' && (trayCountRow?.count ?? 0) < 4;

    const [maxOrderRow] = await tx
      .select({
        maxOrder: sql<number>`COALESCE(MAX(${shelfEntries.displayOrder}), -1)::int`,
      })
      .from(shelfEntries)
      .where(eq(shelfEntries.collectorId, collectorId));

    const nextOrder = (maxOrderRow?.maxOrder ?? -1) + 1;

    const [savedEntry] = await tx
      .insert(shelfEntries)
      .values({
        collectorId,
        fragranceId: insertedFragrance.id,
        status: input.shelfStatus,
        bottleFormat: input.bottleFormat,
        personalRating: null,
        privateNote: null,
        displayOrder: nextOrder,
        isSignatureTray,
      })
      .returning({
        id: shelfEntries.id,
        status: shelfEntries.status,
        bottleFormat: shelfEntries.bottleFormat,
        personalRating: shelfEntries.personalRating,
        displayOrder: shelfEntries.displayOrder,
        isSignatureTray: shelfEntries.isSignatureTray,
      });

    const entry: PublicShelfEntry = {
      id: savedEntry.id,
      status: savedEntry.status,
      bottleFormat: savedEntry.bottleFormat,
      personalRating: savedEntry.personalRating,
      displayOrder: savedEntry.displayOrder,
      isSignatureTray: savedEntry.isSignatureTray,
      pairedShelfSlugs: [],
      fragrance: {
        id: insertedFragrance.id,
        slug: insertedFragrance.slug,
        name: insertedFragrance.name,
        concentration: insertedFragrance.concentration,
        launchYear: insertedFragrance.launchYear,
        priceTier: insertedFragrance.priceTier,
        accords: insertedFragrance.accords,
        notes: insertedFragrance.notes,
        description: insertedFragrance.description,
        imageUrl: insertedFragrance.imageUrl,
        imageFraming: insertedFragrance.imageFraming,
        imageWidePad: insertedFragrance.imageWidePad,
        imageSoftBg: insertedFragrance.imageSoftBg,
        catalogStatus: insertedFragrance.status,
        inferredWearContexts: inferWearContextsFromProfile(
          insertedFragrance.accords,
          insertedFragrance.concentration,
        ),
        house: {
          id: resolvedHouse.id,
          slug: resolvedHouse.slug,
          name: resolvedHouse.name,
          originTier: resolvedHouse.originTier,
          catalogStatus: resolvedHouse.status,
        },
      },
    };

    return {
      ok: true as const,
      entry,
      fragrance: {
        id: insertedFragrance.id,
        slug: insertedFragrance.slug,
        name: insertedFragrance.name,
        status: insertedFragrance.status,
        imageUrl: insertedFragrance.imageUrl,
      },
      house: {
        id: resolvedHouse.id,
        slug: resolvedHouse.slug,
        name: resolvedHouse.name,
        status: resolvedHouse.status,
      },
    };
  });
}
