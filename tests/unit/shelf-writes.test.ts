import { describe, expect, it } from 'vitest';
import {
  PRIVATE_NOTE_MAX_LENGTH,
  ShelfEntryUpsertSchema,
  buildLoginRedirectHref,
  computeOwnedShelfBreakdown,
  normalizePrivateNote,
  toViewerShelfAuthState,
  toViewerShelfEntryBadge,
  type PublicShelfEntry,
} from '@/domain/shelf';

const VALID_UUID = '01950f40-7b2f-7000-8000-000000000001';

describe('Shelf Entry write validation & helpers (#21)', () => {
  it('accepts valid status, Bottle Format, optional rating, and private note combinations', () => {
    const minimal = ShelfEntryUpsertSchema.safeParse({
      fragranceId: VALID_UUID,
      status: 'Owned',
      bottleFormat: 'Decant',
    });
    expect(minimal.success).toBe(true);

    const full = ShelfEntryUpsertSchema.safeParse({
      fragranceId: VALID_UUID,
      status: 'Wishlist',
      bottleFormat: 'Sample',
      personalRating: 5,
      privateNote: '2 sprays max before Makati commute.',
    });
    expect(full.success).toBe(true);

    const cleared = ShelfEntryUpsertSchema.safeParse({
      fragranceId: VALID_UUID,
      status: 'Tried',
      bottleFormat: 'Full Bottle',
      personalRating: null,
      privateNote: null,
    });
    expect(cleared.success).toBe(true);
  });

  it('rejects invalid UUIDs, out-of-range ratings, non-integer ratings, and oversized private notes', () => {
    expect(
      ShelfEntryUpsertSchema.safeParse({
        fragranceId: 'not-a-uuid',
        status: 'Owned',
        bottleFormat: 'Full Bottle',
      }).success,
    ).toBe(false);

    expect(
      ShelfEntryUpsertSchema.safeParse({
        fragranceId: VALID_UUID,
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        personalRating: 0,
      }).success,
    ).toBe(false);

    expect(
      ShelfEntryUpsertSchema.safeParse({
        fragranceId: VALID_UUID,
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        personalRating: 6,
      }).success,
    ).toBe(false);

    expect(
      ShelfEntryUpsertSchema.safeParse({
        fragranceId: VALID_UUID,
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        personalRating: 4.5,
      }).success,
    ).toBe(false);

    expect(
      ShelfEntryUpsertSchema.safeParse({
        fragranceId: VALID_UUID,
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        privateNote: 'x'.repeat(PRIVATE_NOTE_MAX_LENGTH + 1),
      }).success,
    ).toBe(false);
  });

  it('normalizes blank private notes to null and trims surrounding whitespace', () => {
    expect(normalizePrivateNote(undefined)).toBeNull();
    expect(normalizePrivateNote(null)).toBeNull();
    expect(normalizePrivateNote('')).toBeNull();
    expect(normalizePrivateNote('   \n\t  ')).toBeNull();
    expect(normalizePrivateNote('  Clean skin scent  ')).toBe('Clean skin scent');
  });

  it('builds safe /login?next= return links and rejects open redirects or auth/API loops', () => {
    expect(buildLoginRedirectHref('/fragrances/lattafa-khamrah')).toBe(
      '/login?next=%2Ffragrances%2Flattafa-khamrah',
    );
    expect(buildLoginRedirectHref('/catalog?q=kamrah&dupe=is-dupe')).toBe(
      '/login?next=%2Fcatalog%3Fq%3Dkamrah%26dupe%3Dis-dupe',
    );
    expect(buildLoginRedirectHref('https://evil.example/steal')).toBe(
      '/login?next=%2Fcollection',
    );
    expect(buildLoginRedirectHref('//evil.example/steal')).toBe(
      '/login?next=%2Fcollection',
    );
    expect(buildLoginRedirectHref('/login?tab=register')).toBe(
      '/login?next=%2Fcollection',
    );
    expect(buildLoginRedirectHref('/api/shelf/entries')).toBe(
      '/login?next=%2Fcollection',
    );
  });

  it('strips privateNote when converting an owner entry to a viewer badge DTO', () => {
    const badge = toViewerShelfEntryBadge({
      id: 'entry-1',
      fragranceId: VALID_UUID,
      status: 'Owned',
      bottleFormat: 'Decant',
      personalRating: 4,
      privateNote: 'STRICTLY SECRET NOTE',
    });

    expect(badge).toEqual({
      id: 'entry-1',
      fragranceId: VALID_UUID,
      status: 'Owned',
      bottleFormat: 'Decant',
      personalRating: 4,
    });
    expect('privateNote' in badge).toBe(false);
  });

  it('derives ViewerShelfAuthState consistently across signed-out, needs-onboarding, and collector states', () => {
    expect(toViewerShelfAuthState({ session: null, collector: null })).toEqual({
      kind: 'signed-out',
    });
    expect(
      toViewerShelfAuthState({ session: { user: { id: 'u-1' } }, collector: null }),
    ).toEqual({ kind: 'needs-onboarding' });
    expect(
      toViewerShelfAuthState({
        session: { user: { id: 'u-1' } },
        collector: { handle: 'mikoscent' },
      }),
    ).toEqual({ kind: 'collector', handle: 'mikoscent' });
  });

  it('recomputes deterministic breakdown accurately across add, edit, and remove deltas', () => {
    const baseEntry: PublicShelfEntry = {
      id: 'e-1',
      status: 'Owned',
      bottleFormat: 'Full Bottle',
      personalRating: 5,
      displayOrder: 0,
      isSignatureTray: true,
      pairedShelfSlugs: [],
      fragrance: {
        id: 'f-1',
        slug: 'creed-aventus',
        name: 'Aventus',
        concentration: 'EDP',
        launchYear: 2010,
        priceTier: '₱₱₱₱',
        accords: ['Fruity', 'Smoky', 'Citrus'],
        notes: { top: ['Pineapple'], heart: ['Birch'], base: ['Musk'] },
        description: 'Classic fruity smoky profile.',
        imageUrl: null,
        imageFraming: 'typographic',
        imageWidePad: false,
        imageSoftBg: false,
        inferredWearContexts: ['Hot & Humid', 'Office & Aircon'],
        house: {
          id: 'h-creed',
          slug: 'creed',
          name: 'Creed',
          originTier: 'Global Niche',
        },
      },
    };

    const addedEntry: PublicShelfEntry = {
      id: 'e-2',
      status: 'Owned',
      bottleFormat: 'Decant',
      personalRating: 4,
      displayOrder: 1,
      isSignatureTray: true,
      pairedShelfSlugs: [],
      fragrance: {
        id: 'f-2',
        slug: 'lattafa-khamrah',
        name: 'Khamrah',
        concentration: 'EDP',
        launchYear: 2022,
        priceTier: '₱₱',
        accords: ['Sweet', 'Spicy', 'Vanilla'],
        notes: { top: ['Cinnamon'], heart: ['Dates'], base: ['Vanilla'] },
        description: 'Warm gourmand spice.',
        imageUrl: '/bottles/lattafa-khamrah.png',
        imageFraming: 'png',
        imageWidePad: false,
        imageSoftBg: false,
        inferredWearContexts: ['Date & Night', 'Rainy Days'],
        house: {
          id: 'h-lattafa',
          slug: 'lattafa',
          name: 'Lattafa',
          originTier: 'Middle Eastern',
        },
      },
    };

    // Initial: 1 Full Bottle
    const before = computeOwnedShelfBreakdown([baseEntry]);
    expect(before.totalOwned).toBe(1);
    expect(before.formatCounts).toEqual({ 'Full Bottle': 1, Decant: 0, Sample: 0 });

    // After add: 1 Full Bottle + 1 Decant
    const afterAdd = computeOwnedShelfBreakdown([baseEntry, addedEntry]);
    expect(afterAdd.totalOwned).toBe(2);
    expect(afterAdd.formatCounts).toEqual({ 'Full Bottle': 1, Decant: 1, Sample: 0 });
    expect(afterAdd.houseDistribution).toHaveLength(2);

    // After edit (Owned -> Wishlist): drops back to 1 Owned
    const afterMoveToWishlist = computeOwnedShelfBreakdown([
      baseEntry,
      { ...addedEntry, status: 'Wishlist' },
    ]);
    expect(afterMoveToWishlist.totalOwned).toBe(1);
    expect(afterMoveToWishlist.formatCounts).toEqual({
      'Full Bottle': 1,
      Decant: 0,
      Sample: 0,
    });
    expect(afterMoveToWishlist.houseDistribution).toHaveLength(1);

    // After edit (Full Bottle, Owned): 2 Full Bottles (100%)
    const afterFormatEdit = computeOwnedShelfBreakdown([
      baseEntry,
      { ...addedEntry, status: 'Owned', bottleFormat: 'Full Bottle' },
    ]);
    expect(afterFormatEdit.totalOwned).toBe(2);
    expect(afterFormatEdit.formatMix[0]).toEqual({
      format: 'Full Bottle',
      count: 2,
      sharePct: 100,
    });
    expect(afterFormatEdit.formatMix[1]).toEqual({
      format: 'Decant',
      count: 0,
      sharePct: 0,
    });

    // After remove: 1 Owned
    const afterRemove = computeOwnedShelfBreakdown([baseEntry]);
    expect(afterRemove.totalOwned).toBe(1);
    expect(afterRemove.houseDistribution.some((h) => h.houseSlug === 'lattafa')).toBe(false);
  });
});
