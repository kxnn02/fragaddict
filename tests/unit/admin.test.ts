import { describe, expect, it } from 'vitest';
import {
  AdminCollectorSearchQuerySchema,
  AdminReportActionSchema,
  AdminRoleMutationSchema,
  AdminRoleUpdateSchema,
  AdminSubmissionApproveSchema,
  AdminSubmissionMergeSchema,
  MODERATION_ACTIONS,
  MODERATION_ACTION_LABELS,
  MODERATION_TARGET_TYPES,
  assertDatabaseConfirmation,
  buildAliasesText,
  buildCanonicalFragranceSlug,
  buildCanonicalHouseSlug,
  getAdminRoleErrorHttpStatus,
  isAdminCollector,
  isLocalDatabaseHost,
  mergeShelfEntryFields,
  normalizeAliasesList,
  parseAdminRoleCliArgs,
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

describe('admin role management domain & CLI helpers (#58)', () => {
  it('registers grant/revoke admin role audit actions and collector target type', () => {
    expect(MODERATION_ACTIONS).toContain('grant_admin_role');
    expect(MODERATION_ACTIONS).toContain('revoke_admin_role');
    expect(MODERATION_TARGET_TYPES).toContain('collector');
    expect(MODERATION_ACTION_LABELS.grant_admin_role).toBe('Granted admin role');
    expect(MODERATION_ACTION_LABELS.revoke_admin_role).toBe('Revoked admin role');
  });

  it('validates AdminRoleUpdateSchema and AdminCollectorSearchQuerySchema', () => {
    expect(
      AdminRoleUpdateSchema.safeParse({
        role: 'admin',
        reason: 'Initial moderator onboarding',
      }).success,
    ).toBe(true);

    expect(
      AdminRoleUpdateSchema.safeParse({
        role: 'collector',
      }).success,
    ).toBe(true);

    expect(
      AdminRoleUpdateSchema.safeParse({
        role: 'superadmin',
      }).success,
    ).toBe(false);

    expect(
      AdminRoleUpdateSchema.safeParse({
        role: 'admin',
        reason: 'x'.repeat(501),
      }).success,
    ).toBe(false);

    expect(
      AdminRoleUpdateSchema.safeParse({
        role: 'admin',
        extraField: true,
      }).success,
    ).toBe(false);

    expect(AdminCollectorSearchQuerySchema.safeParse('  @miko  ').success).toBe(true);
    expect(AdminCollectorSearchQuerySchema.safeParse('a'.repeat(81)).success).toBe(false);
  });

  it('parses CLI arguments for grant and revoke with normalized handle, reason, and --yes', () => {
    const granted = parseAdminRoleCliArgs(
      ['--handle', '@Founder.PH', '--reason', 'Day-0 bootstrap', '--yes'],
      'grant',
    );
    expect(granted).toEqual({
      ok: true,
      handle: 'founder.ph',
      reason: 'Day-0 bootstrap',
      yes: true,
      nextRole: 'admin',
    });

    const revoked = parseAdminRoleCliArgs(
      ['--handle=mod_user', '--reason=Offboarding'],
      'revoke',
    );
    expect(revoked).toEqual({
      ok: true,
      handle: 'mod_user',
      reason: 'Offboarding',
      yes: false,
      nextRole: 'collector',
    });
  });

  it('rejects missing handle, invalid handle, empty flag values, and unknown CLI flags', () => {
    expect(parseAdminRoleCliArgs([], 'grant').ok).toBe(false);
    expect(parseAdminRoleCliArgs(['--handle'], 'grant').ok).toBe(false);
    expect(parseAdminRoleCliArgs(['--handle', 'x'], 'grant').ok).toBe(false);
    expect(parseAdminRoleCliArgs(['--handle', 'founder', '--reason'], 'grant').ok).toBe(false);
    expect(
      parseAdminRoleCliArgs(['--handle', 'founder', '--unknown'], 'grant').ok,
    ).toBe(false);
    expect(
      parseAdminRoleCliArgs(['--handle', 'founder', '--reason', 'x'.repeat(501)], 'grant').ok,
    ).toBe(false);
  });

  it('detects localhost vs remote database hosts and enforces --yes on non-local targets', () => {
    expect(isLocalDatabaseHost('postgresql://user:pass@localhost:5432/fragaddict')).toBe(true);
    expect(isLocalDatabaseHost('postgresql://user:pass@127.0.0.1:5432/fragaddict')).toBe(true);
    expect(isLocalDatabaseHost('postgresql://user:pass@[::1]:5432/fragaddict')).toBe(true);
    expect(
      isLocalDatabaseHost(
        'postgresql://neondb_owner:secret@ep-cool-host-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
      ),
    ).toBe(false);

    const localAllowed = assertDatabaseConfirmation(
      'postgresql://postgres:secret@localhost:5432/fragaddict',
      false,
    );
    expect(localAllowed.ok).toBe(true);
    if (localAllowed.ok) {
      expect(localAllowed.isLocal).toBe(true);
      expect(localAllowed.targetLabel).toBe('localhost:5432/fragaddict');
      expect(localAllowed.targetLabel).not.toContain('secret');
    }

    const remoteBlocked = assertDatabaseConfirmation(
      'postgresql://neondb_owner:topsecret@ep-staging.aws.neon.tech/neondb?sslmode=require',
      false,
    );
    expect(remoteBlocked.ok).toBe(false);
    if (!remoteBlocked.ok) {
      expect(remoteBlocked.error).toContain('--yes');
      expect(remoteBlocked.error).not.toContain('topsecret');
      expect(remoteBlocked.targetLabel).toBe('ep-staging.aws.neon.tech/neondb');
    }

    const remoteConfirmed = assertDatabaseConfirmation(
      'postgresql://neondb_owner:topsecret@ep-staging.aws.neon.tech/neondb?sslmode=require',
      true,
    );
    expect(remoteConfirmed.ok).toBe(true);
    if (remoteConfirmed.ok) {
      expect(remoteConfirmed.isLocal).toBe(false);
      expect(remoteConfirmed.targetLabel).toBe('ep-staging.aws.neon.tech/neondb');
    }

    expect(assertDatabaseConfirmation('', true).ok).toBe(false);
    expect(assertDatabaseConfirmation('not-a-url', true).ok).toBe(false);
  });
});

describe('in-app /admin Roles API schemas & status mapping (#59)', () => {
  it('validates AdminRoleMutationSchema with collectorId or handle target', () => {
    const byId = AdminRoleMutationSchema.safeParse({
      collectorId: '00000000-0000-4000-8000-000000000001',
      role: 'admin',
      reason: 'Trusted community moderator',
    });
    expect(byId.success).toBe(true);

    const byHandle = AdminRoleMutationSchema.safeParse({
      handle: '@miko.santos',
      role: 'collector',
    });
    expect(byHandle.success).toBe(true);
    if (byHandle.success) {
      expect(byHandle.data.handle).toBe('miko.santos');
    }

    // Missing both collectorId and handle
    expect(
      AdminRoleMutationSchema.safeParse({
        role: 'admin',
      }).success,
    ).toBe(false);

    // Providing both collectorId and handle is ambiguous and rejected
    expect(
      AdminRoleMutationSchema.safeParse({
        collectorId: '00000000-0000-4000-8000-000000000001',
        handle: 'miko.santos',
        role: 'admin',
      }).success,
    ).toBe(false);

    // Invalid UUID
    expect(
      AdminRoleMutationSchema.safeParse({
        collectorId: 'not-a-uuid',
        role: 'admin',
      }).success,
    ).toBe(false);

    // Invalid handle
    expect(
      AdminRoleMutationSchema.safeParse({
        handle: 'a',
        role: 'admin',
      }).success,
    ).toBe(false);

    // Unknown extra field rejected (.strict())
    expect(
      AdminRoleMutationSchema.safeParse({
        collectorId: '00000000-0000-4000-8000-000000000001',
        role: 'admin',
        source: 'cli',
      }).success,
    ).toBe(false);
  });

  it('maps admin role transition error codes to semantic HTTP statuses', () => {
    expect(getAdminRoleErrorHttpStatus('collector_not_found')).toBe(404);
    expect(getAdminRoleErrorHttpStatus('collector_unlinked')).toBe(409);
    expect(getAdminRoleErrorHttpStatus('self_demotion_forbidden')).toBe(409);
    expect(getAdminRoleErrorHttpStatus('last_admin_forbidden')).toBe(409);
  });
});
