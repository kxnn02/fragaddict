import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type AppDatabase } from '@/db';
import {
  listAdminCollectors,
  searchLinkableCollectors,
  setCollectorAdminRole,
} from '@/db/queries/admin';
import { collectors, moderationAuditLogs, user } from '@/db/schema';
import type { Pool } from 'pg';

dotenv.config({ path: '.env.local' });

const TEST_DB_URL = process.env.TEST_DATABASE_URL;
if (!TEST_DB_URL) {
  throw new Error('TEST_DATABASE_URL is required to run admin role integration tests.');
}

describe('Admin Role transactional service (real Postgres #58)', () => {
  let db: AppDatabase;
  let pool: Pool;
  const createdCollectorIds: string[] = [];
  const createdUserIds: string[] = [];

  beforeAll(() => {
    const handle = createDb(TEST_DB_URL);
    db = handle.db;
    pool = handle.pool;
  });

  afterEach(async () => {
    if (createdCollectorIds.length > 0) {
      await db
        .delete(moderationAuditLogs)
        .where(inArray(moderationAuditLogs.targetId, createdCollectorIds));
      await db
        .delete(collectors)
        .where(inArray(collectors.id, createdCollectorIds));
      createdCollectorIds.length = 0;
    }
    if (createdUserIds.length > 0) {
      await db.delete(user).where(inArray(user.id, createdUserIds));
      createdUserIds.length = 0;
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  function uniqueTag(): string {
    return crypto.randomBytes(4).toString('hex');
  }

  async function createTestCollector(options: {
    prefix: string;
    displayName: string;
    linked: boolean;
    role?: 'collector' | 'admin';
  }) {
    const tag = uniqueTag();
    const handle = `${options.prefix}_${tag}`;
    let authUserId: string | null = null;

    if (options.linked) {
      authUserId = `usr_${options.prefix}_${tag}`;
      await db.insert(user).values({
        id: authUserId,
        name: options.displayName,
        email: `${handle}@test.fragaddict.local`,
        emailVerified: true,
      });
      createdUserIds.push(authUserId);
    }

    const [row] = await db
      .insert(collectors)
      .values({
        authUserId,
        handle,
        displayName: options.displayName,
        role: options.role ?? 'collector',
      })
      .returning();

    createdCollectorIds.push(row.id);
    return row;
  }

  it('lists current Admin Collectors and searches only linked Collectors by @handle or display name', async () => {
    const tag = uniqueTag();
    const linkedAdmin = await createTestCollector({
      prefix: `adm_${tag}`,
      displayName: `Alpha Admin ${tag}`,
      linked: true,
      role: 'admin',
    });
    const linkedMember = await createTestCollector({
      prefix: `mem_${tag}`,
      displayName: `Bravo Scent ${tag}`,
      linked: true,
      role: 'collector',
    });
    const unlinkedSeed = await createTestCollector({
      prefix: `unl_${tag}`,
      displayName: `Bravo Unlinked ${tag}`,
      linked: false,
      role: 'collector',
    });

    const admins = await listAdminCollectors(db);
    expect(admins.some((c) => c.id === linkedAdmin.id && c.role === 'admin')).toBe(true);
    expect(admins.some((c) => c.id === linkedMember.id)).toBe(false);

    // Search by display name returns linked collector, excludes unlinked collector
    const byDisplayName = await searchLinkableCollectors(`Bravo`, 20, db);
    expect(byDisplayName.some((c) => c.id === linkedMember.id)).toBe(true);
    expect(byDisplayName.some((c) => c.id === unlinkedSeed.id)).toBe(false);

    // Search by @handle (with leading @) finds linked admin
    const byHandle = await searchLinkableCollectors(`@${linkedAdmin.handle}`, 10, db);
    expect(byHandle.map((c) => c.id)).toEqual([linkedAdmin.id]);

    // Empty query returns empty list
    expect(await searchLinkableCollectors('   ', 10, db)).toEqual([]);
  });

  it('grants and revokes admin role atomically, writing immutable moderation_audit_logs entries', async () => {
    const actor = await createTestCollector({
      prefix: 'actor',
      displayName: 'Existing Admin',
      linked: true,
      role: 'admin',
    });
    const target = await createTestCollector({
      prefix: 'target',
      displayName: 'Promoted Moderator',
      linked: true,
      role: 'collector',
    });

    const grantResult = await setCollectorAdminRole(
      {
        target: { handle: `@${target.handle.toUpperCase()}` },
        nextRole: 'admin',
        source: 'admin_ui',
        actorCollectorId: actor.id,
        reason: 'Trusted community moderator',
      },
      db,
    );

    expect(grantResult.ok).toBe(true);
    if (!grantResult.ok) return;
    expect(grantResult.changed).toBe(true);
    expect(grantResult.previousRole).toBe('collector');
    expect(grantResult.nextRole).toBe('admin');
    expect(grantResult.collector.role).toBe('admin');
    expect(grantResult.auditLogId).toBeTruthy();

    const [grantAudit] = await db
      .select()
      .from(moderationAuditLogs)
      .where(eq(moderationAuditLogs.id, grantResult.auditLogId!));
    expect(grantAudit).toBeDefined();
    expect(grantAudit.action).toBe('grant_admin_role');
    expect(grantAudit.targetType).toBe('collector');
    expect(grantAudit.targetId).toBe(target.id);
    expect(grantAudit.actorCollectorId).toBe(actor.id);
    expect(grantAudit.metadata).toEqual({
      source: 'admin_ui',
      targetHandle: target.handle,
      previousRole: 'collector',
      nextRole: 'admin',
      reason: 'Trusted community moderator',
    });

    // Idempotent grant: no change and no duplicate audit log
    const secondGrant = await setCollectorAdminRole(
      {
        target: { collectorId: target.id },
        nextRole: 'admin',
        source: 'cli',
        actorCollectorId: null,
        reason: 'Duplicate bootstrap',
      },
      db,
    );
    expect(secondGrant.ok).toBe(true);
    if (!secondGrant.ok) return;
    expect(secondGrant.changed).toBe(false);
    expect(secondGrant.auditLogId).toBeNull();

    // Revoke via CLI (actorCollectorId: null)
    const revokeResult = await setCollectorAdminRole(
      {
        target: { handle: target.handle },
        nextRole: 'collector',
        source: 'cli',
        actorCollectorId: null,
        reason: 'Rotation complete',
      },
      db,
    );
    expect(revokeResult.ok).toBe(true);
    if (!revokeResult.ok) return;
    expect(revokeResult.changed).toBe(true);
    expect(revokeResult.previousRole).toBe('admin');
    expect(revokeResult.nextRole).toBe('collector');
    expect(revokeResult.auditLogId).toBeTruthy();

    const [revokeAudit] = await db
      .select()
      .from(moderationAuditLogs)
      .where(eq(moderationAuditLogs.id, revokeResult.auditLogId!));
    expect(revokeAudit.action).toBe('revoke_admin_role');
    expect(revokeAudit.targetType).toBe('collector');
    expect(revokeAudit.actorCollectorId).toBeNull();
    expect(revokeAudit.metadata).toEqual({
      source: 'cli',
      targetHandle: target.handle,
      previousRole: 'admin',
      nextRole: 'collector',
      reason: 'Rotation complete',
    });

    // Idempotent revoke: no change and no duplicate audit log
    const secondRevoke = await setCollectorAdminRole(
      {
        target: { handle: target.handle },
        nextRole: 'collector',
        source: 'cli',
        actorCollectorId: null,
      },
      db,
    );
    expect(secondRevoke.ok).toBe(true);
    if (!secondRevoke.ok) return;
    expect(secondRevoke.changed).toBe(false);
    expect(secondRevoke.auditLogId).toBeNull();

    const allAuditsForTarget = await db
      .select()
      .from(moderationAuditLogs)
      .where(eq(moderationAuditLogs.targetId, target.id));
    expect(allAuditsForTarget).toHaveLength(2);
  });

  it('rejects non-existent handle, unlinked collectors, non-admin actors, and self-demotion', async () => {
    const missing = await setCollectorAdminRole(
      {
        target: { handle: `does_not_exist_${uniqueTag()}` },
        nextRole: 'admin',
        source: 'cli',
        actorCollectorId: null,
      },
      db,
    );
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.code).toBe('collector_not_found');
    }

    const unlinked = await createTestCollector({
      prefix: 'unlinked',
      displayName: 'Seeded Unlinked',
      linked: false,
      role: 'collector',
    });
    const unlinkedGrant = await setCollectorAdminRole(
      {
        target: { handle: unlinked.handle },
        nextRole: 'admin',
        source: 'cli',
        actorCollectorId: null,
      },
      db,
    );
    expect(unlinkedGrant.ok).toBe(false);
    if (!unlinkedGrant.ok) {
      expect(unlinkedGrant.code).toBe('collector_unlinked');
    }

    // Concurrent actor-revocation TOCTOU guard: non-admin actorCollectorId rejected inside transaction
    const revokedActor = await createTestCollector({
      prefix: 'revactor',
      displayName: 'Revoked Actor',
      linked: true,
      role: 'collector',
    });
    const targetCandidate = await createTestCollector({
      prefix: 'cand',
      displayName: 'Candidate Collector',
      linked: true,
      role: 'collector',
    });
    const nonAdminActorAttempt = await setCollectorAdminRole(
      {
        target: { collectorId: targetCandidate.id },
        nextRole: 'admin',
        source: 'admin_ui',
        actorCollectorId: revokedActor.id,
        reason: 'Stale concurrent request',
      },
      db,
    );
    expect(nonAdminActorAttempt.ok).toBe(false);
    if (!nonAdminActorAttempt.ok) {
      expect(nonAdminActorAttempt.code).toBe('actor_not_admin');
    }
    const [targetUnchanged] = await db
      .select({ role: collectors.role })
      .from(collectors)
      .where(eq(collectors.id, targetCandidate.id));
    expect(targetUnchanged.role).toBe('collector');

    const selfAdmin = await createTestCollector({
      prefix: 'selfadm',
      displayName: 'Self Admin',
      linked: true,
      role: 'admin',
    });
    const backupAdmin = await createTestCollector({
      prefix: 'backupadm',
      displayName: 'Backup Admin',
      linked: true,
      role: 'admin',
    });
    expect(backupAdmin.role).toBe('admin');

    const selfDemote = await setCollectorAdminRole(
      {
        target: { collectorId: selfAdmin.id },
        nextRole: 'collector',
        source: 'admin_ui',
        actorCollectorId: selfAdmin.id,
        reason: 'Accidental click',
      },
      db,
    );
    expect(selfDemote.ok).toBe(false);
    if (!selfDemote.ok) {
      expect(selfDemote.code).toBe('self_demotion_forbidden');
    }
  });

  it('blocks revoking the last remaining Admin Collector atomically inside the transaction', async () => {
    const soleAdmin = await createTestCollector({
      prefix: 'soleadm',
      displayName: 'Sole Admin',
      linked: true,
      role: 'admin',
    });

    // Temporarily stash any pre-existing admin rows so soleAdmin is truly the last admin.
    const existingOtherAdmins = await db
      .select({ id: collectors.id })
      .from(collectors)
      .where(eq(collectors.role, 'admin'));
    const stashedIds = existingOtherAdmins
      .map((row) => row.id)
      .filter((id) => id !== soleAdmin.id);

    try {
      if (stashedIds.length > 0) {
        await db
          .update(collectors)
          .set({ role: 'collector' })
          .where(inArray(collectors.id, stashedIds));
      }

      const revokeLast = await setCollectorAdminRole(
        {
          target: { handle: soleAdmin.handle },
          nextRole: 'collector',
          source: 'cli',
          actorCollectorId: null,
          reason: 'Should fail',
        },
        db,
      );

      expect(revokeLast.ok).toBe(false);
      if (!revokeLast.ok) {
        expect(revokeLast.code).toBe('last_admin_forbidden');
      }

      // Verify DB state and audit log remain untouched
      const [stillAdmin] = await db
        .select({ role: collectors.role })
        .from(collectors)
        .where(eq(collectors.id, soleAdmin.id));
      expect(stillAdmin.role).toBe('admin');

      const audits = await db
        .select()
        .from(moderationAuditLogs)
        .where(eq(moderationAuditLogs.targetId, soleAdmin.id));
      expect(audits).toHaveLength(0);
    } finally {
      if (stashedIds.length > 0) {
        await db
          .update(collectors)
          .set({ role: 'admin' })
          .where(inArray(collectors.id, stashedIds));
      }
    }
  });

  function runNpmAdminScript(
    script: 'admin:grant' | 'admin:revoke',
    args: string[],
    databaseUrl: string,
  ) {
    const command = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const quotedArgs =
      process.platform === 'win32'
        ? args.map((arg) => (/\s/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg))
        : args;
    return spawnSync(command, ['run', '--silent', script, '--', ...quotedArgs], {
      cwd: process.cwd(),
      encoding: 'utf8',
      shell: process.platform === 'win32',
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
      },
    });
  }

  it('CLI admin:grant refuses non-local database URLs without --yes', async () => {
    const target = await createTestCollector({
      prefix: 'cli_guard',
      displayName: 'CLI Guard Collector',
      linked: true,
      role: 'collector',
    });

    const result = runNpmAdminScript(
      'admin:grant',
      ['--handle', target.handle, '--reason', 'Missing confirmation'],
      'postgresql://user:pass@ep-remote-staging.aws.neon.tech/neondb?sslmode=require',
    );

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('--yes');
  });

  it('CLI admin:grant and admin:revoke execute end-to-end against TEST_DATABASE_URL with idempotency and audit logs', async () => {
    const backupAdmin = await createTestCollector({
      prefix: 'cli_bak',
      displayName: 'CLI Backup Admin',
      linked: true,
      role: 'admin',
    });
    const target = await createTestCollector({
      prefix: 'cli_tgt',
      displayName: 'CLI Target Collector',
      linked: true,
      role: 'collector',
    });
    const unlinked = await createTestCollector({
      prefix: 'cli_unl',
      displayName: 'CLI Unlinked Collector',
      linked: false,
      role: 'collector',
    });
    expect(backupAdmin.role).toBe('admin');

    // Grant via CLI
    const grantRun = runNpmAdminScript(
      'admin:grant',
      ['--handle', `@${target.handle}`, '--reason', 'Day-0 bootstrap', '--yes'],
      TEST_DB_URL!,
    );
    expect(grantRun.status, `stderr: ${grantRun.stderr}`).toBe(0);
    expect(grantRun.stdout).toContain(target.handle);

    const [afterGrant] = await db
      .select({ role: collectors.role })
      .from(collectors)
      .where(eq(collectors.id, target.id));
    expect(afterGrant.role).toBe('admin');

    // Idempotent second grant via CLI
    const repeatGrantRun = runNpmAdminScript(
      'admin:grant',
      ['--handle', target.handle, '--yes'],
      TEST_DB_URL!,
    );
    expect(repeatGrantRun.status, `stderr: ${repeatGrantRun.stderr}`).toBe(0);
    expect(repeatGrantRun.stdout.toLowerCase()).toContain('no change');

    // Revoke via CLI
    const revokeRun = runNpmAdminScript(
      'admin:revoke',
      ['--handle', target.handle, '--reason', 'CLI offboarding', '--yes'],
      TEST_DB_URL!,
    );
    expect(revokeRun.status, `stderr: ${revokeRun.stderr}`).toBe(0);

    const [afterRevoke] = await db
      .select({ role: collectors.role })
      .from(collectors)
      .where(eq(collectors.id, target.id));
    expect(afterRevoke.role).toBe('collector');

    const cliAudits = await db
      .select()
      .from(moderationAuditLogs)
      .where(eq(moderationAuditLogs.targetId, target.id));
    expect(cliAudits).toHaveLength(2);
    expect(cliAudits.every((row) => row.actorCollectorId === null)).toBe(true);
    expect(cliAudits.map((row) => row.action).sort()).toEqual([
      'grant_admin_role',
      'revoke_admin_role',
    ]);

    // Unlinked collector fails with non-zero exit
    const unlinkedRun = runNpmAdminScript(
      'admin:grant',
      ['--handle', unlinked.handle, '--yes'],
      TEST_DB_URL!,
    );
    expect(unlinkedRun.status).not.toBe(0);
    expect(unlinkedRun.stderr.toLowerCase()).toContain('linked');
  });
});
