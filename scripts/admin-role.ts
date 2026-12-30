import path from 'node:path';
import dotenv from 'dotenv';
import { createDb } from '@/db';
import { setCollectorAdminRole } from '@/db/queries/admin';
import {
  assertDatabaseConfirmation,
  parseAdminRoleCliArgs,
  type AdminRoleCliAction,
} from '@/domain/admin';

function printUsage(action: AdminRoleCliAction): void {
  const scriptName = action === 'grant' ? 'admin:grant' : 'admin:revoke';
  console.error(
    `Usage: npm run ${scriptName} -- --handle <handle> [--reason "<text>"] [--yes]`,
  );
}

export async function runAdminRoleCli(
  argv: readonly string[],
  env: Record<string, string | undefined> = process.env,
): Promise<number> {
  const [rawAction, ...flagArgs] = argv;
  if (rawAction !== 'grant' && rawAction !== 'revoke') {
    console.error(
      'Missing or invalid action. Expected "grant" or "revoke" as the first argument.',
    );
    return 1;
  }

  const parsed = parseAdminRoleCliArgs(flagArgs, rawAction);
  if (!parsed.ok) {
    console.error(`Error: ${parsed.error}`);
    printUsage(rawAction);
    return 1;
  }

  const dbCheck = assertDatabaseConfirmation(env.DATABASE_URL, parsed.yes);
  if (!dbCheck.ok) {
    console.error(`Error: ${dbCheck.error}`);
    if (dbCheck.targetLabel) {
      console.error(
        `Target database: ${dbCheck.targetLabel} (re-run with --yes to confirm).`,
      );
    }
    return 1;
  }

  const handle = createDb(env.DATABASE_URL);
  try {
    const result = await setCollectorAdminRole(
      {
        target: { handle: parsed.handle },
        nextRole: parsed.nextRole,
        source: 'cli',
        actorCollectorId: null,
        reason: parsed.reason,
      },
      handle.db,
    );

    if (!result.ok) {
      console.error(`Error (${result.code}): ${result.error}`);
      return 1;
    }

    if (!result.changed) {
      console.log(
        `No change: @${result.collector.handle} already has role "${result.nextRole}" on ${dbCheck.targetLabel} (no audit log written).`,
      );
      return 0;
    }

    console.log(
      `Updated @${result.collector.handle} role: ${result.previousRole} -> ${result.nextRole} on ${dbCheck.targetLabel} (audit log: ${result.auditLogId}).`,
    );
    return 0;
  } finally {
    await handle.pool.end();
  }
}

async function main() {
  if (!process.env.DATABASE_URL) {
    dotenv.config({ path: '.env.local' });
  }

  const exitCode = await runAdminRoleCli(process.argv.slice(2), process.env);
  process.exit(exitCode);
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isDirectExecution =
  entryPath === path.resolve(process.cwd(), 'scripts', 'admin-role.ts');

if (isDirectExecution) {
  main().catch((err) => {
    console.error('Admin role CLI failed:', err);
    process.exit(1);
  });
}
