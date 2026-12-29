import { describe, expect, it } from 'vitest';
import {
  AdminReportActionSchema,
  AdminSubmissionApproveSchema,
  AdminSubmissionMergeSchema,
  buildAliasesText,
  buildCanonicalFragranceSlug,
  buildCanonicalHouseSlug,
  isAdminCollector,
  mergeShelfEntryFields,
  normalizeAliasesList,
  resolveReviewMergePlan,
} from '@/domain/admin';

describe('admin moderation domain helpers (#24)', () => {
  it('checks admin collector role strictly', () => {
    expect(isAdminCollector({ role: 'admin' })).toBe(true);
    expect(isAdminCollector({ role: 'collector' })).toBe(false);
    expect(isAdminCollector(null)).toBe(false);
    expect(isAdminCollector(undefined)).toBe(false);
  });

  it('builds clean canonical fragrance and house slugs without pending suffix', () => {
    expect(buildCanonicalFragranceSlug('Scent Therapy PH', 'Yulong Citrus')).toBe(
      'scent-therapy-ph-yulong-citrus',
    );
    expect(
      buildCanonicalFragranceSlug('Scent Therapy PH', 'Yulong Citrus', 'a1b2c3d4'),
    ).toBe('scent-therapy-ph-yulong-citrus-a1b2c3d4');
    expect(buildCanonicalHouseSlug('Manila Apothecary Co.')).toBe('manila-apothecary-co');
  });

  it('normalizes and deduplicates aliases case-insensitively', () => {
    const normalized = normalizeAliasesList([
      '  CDNIM  ',
      'cdnim',
      'Club de Nuit Intense',
      '',
    ]);
    expect(normalized).toEqual(['CDNIM', 'Club de Nuit Intense']);
    expect(buildAliasesText(normalized)).toBe('CDNIM | Club de Nuit Intense');
  });

  it('merges colliding shelf entries without losing ownership rank, rating, tray, or notes', () => {
    const merged = mergeShelfEntryFields(
      {
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        personalRating: 5,
        privateNote: 'Purchased in BGC',
        isSignatureTray: true,
      },
      {
        status: 'Tried',
        bottleFormat: 'Sample',
        personalRating: null,
        privateNote: 'Sampled in Makati',
        isSignatureTray: false,
      },
    );

    expect(merged.status).toBe('Owned');
    expect(merged.bottleFormat).toBe('Full Bottle');
    expect(merged.personalRating).toBe(5);
    expect(merged.isSignatureTray).toBe(true);
    expect(merged.privateNote).toContain('Sampled in Makati');
    expect(merged.privateNote).toContain('Purchased in BGC');
  });

  it('preserves target rating and avoids duplicating identical private notes', () => {
    const merged = mergeShelfEntryFields(
      {
        status: 'Wishlist',
        bottleFormat: 'Decant',
        personalRating: 3,
        privateNote: 'Same note',
        isSignatureTray: false,
      },
      {
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        personalRating: 5,
        privateNote: 'Same note',
        isSignatureTray: false,
      },
    );

    expect(merged.status).toBe('Owned');
    expect(merged.bottleFormat).toBe('Full Bottle');
    expect(merged.personalRating).toBe(5);
    expect(merged.privateNote).toBe('Same note');
  });

  it('plans review repointing while deduplicating collectors who already reviewed target', () => {
    const plan = resolveReviewMergePlan(
      [
        { id: 'rev-1', collectorId: 'col-a', rating: 5 },
        { id: 'rev-2', collectorId: 'col-b', rating: 4 },
        { id: 'rev-3', collectorId: 'col-c', rating: 4 },
      ],
      new Set(['col-b']),
    );

    expect(plan.repointReviewIds).toEqual(['rev-1', 'rev-3']);
    expect(plan.dedupeReviewIds).toEqual(['rev-2']);
  });

  it('validates approve, merge, and report moderation schemas', () => {
    expect(
      AdminSubmissionApproveSchema.safeParse({
        name: 'Updated Name',
        concentration: 'Extrait',
        priceTier: '₱₱',
        accords: ['citrus', 'woody'],
      }).success,
    ).toBe(true);

    expect(
      AdminSubmissionMergeSchema.safeParse({
        targetFragranceId: 'not-a-uuid',
      }).success,
    ).toBe(false);

    expect(
      AdminReportActionSchema.safeParse({
        action: 'hide',
        note: 'Spam link removed',
      }).success,
    ).toBe(true);
  });
});
