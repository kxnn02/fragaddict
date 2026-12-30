import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb } from './index';

export const REQUIRED_POSTGRES_EXTENSIONS = ['pg_trgm', 'vector'] as const;

export type SqlQueryResult<Row = Record<string, unknown>> = {
  rows?: Row[];
};

export type SqlExecutor = {
  query: (sqlText: string, params?: unknown[]) => Promise<SqlQueryResult | unknown>;
};

export function resolveMigrationDatabaseUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  const unpooled = env.DATABASE_URL_UNPOOLED?.trim();
  if (unpooled) {
    return unpooled;
  }

  const pooled = env.DATABASE_URL?.trim();
  if (pooled) {
    return pooled;
  }

  throw new Error(
    'DATABASE_URL_UNPOOLED or DATABASE_URL must be configured to run database migrations.',
  );
}

export async function ensureRequiredExtensions(executor: SqlExecutor): Promise<void> {
  for (const extension of REQUIRED_POSTGRES_EXTENSIONS) {
    await executor.query(`CREATE EXTENSION IF NOT EXISTS ${extension};`);
  }
}

/**
 * Safely adopts the initial `0000_baseline` Drizzle migration entry when
 * targeting a pre-existing database previously synced via `drizzle-kit push`
 * (where core tables already exist but `drizzle.__drizzle_migrations` does not).
 * On a fresh database or a database already tracking migrations, this is a no-op.
 */
export async function adoptBaselineIfNeeded(
  executor: SqlExecutor,
  migrationsFolder: string,
): Promise<boolean> {
  const stateResult = (await executor.query(
    `SELECT
       to_regclass('drizzle.__drizzle_migrations') AS mig_tbl,
       to_regclass('public.houses') AS houses_tbl,
       to_regclass('public.fragrances') AS fragrances_tbl,
       to_regclass('public.collectors') AS collectors_tbl;`,
  )) as SqlQueryResult<{
    mig_tbl: string | null;
    houses_tbl: string | null;
    fragrances_tbl: string | null;
    collectors_tbl: string | null;
  }>;

  const state = stateResult?.rows?.[0];
  if (!state) return false;

  if (state.mig_tbl) {
    const countResult = (await executor.query(
      'SELECT COUNT(*)::int AS count FROM "drizzle"."__drizzle_migrations";',
    )) as SqlQueryResult<{ count: number }>;
    if ((countResult?.rows?.[0]?.count ?? 0) > 0) {
      return false;
    }
  }

  // Fresh database: let Drizzle run 0000_baseline.sql normally.
  if (!state.houses_tbl || !state.fragrances_tbl || !state.collectors_tbl) {
    return false;
  }

  const journalPath = path.join(migrationsFolder, 'meta', '_journal.json');
  const journal = JSON.parse(fs.readFileSync(journalPath, 'utf8')) as {
    entries?: Array<{ tag: string; when: number }>;
  };
  const baseline = journal.entries?.[0];
  if (!baseline) {
    return false;
  }

  const baselineSql = fs.readFileSync(
    path.join(migrationsFolder, `${baseline.tag}.sql`),
    'utf8',
  );
  const hash = crypto.createHash('sha256').update(baselineSql).digest('hex');

  await executor.query('CREATE SCHEMA IF NOT EXISTS "drizzle";');
  await executor.query(`
    CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at bigint
    );
  `);
  await executor.query(
    `INSERT INTO "drizzle"."__drizzle_migrations" ("hash", "created_at")
     SELECT $1, $2
     WHERE NOT EXISTS (SELECT 1 FROM "drizzle"."__drizzle_migrations");`,
    [hash, baseline.when],
  );

  return true;
}

export async function runMigrations(options?: {
  connectionString?: string;
  migrationsFolder?: string;
  env?: Record<string, string | undefined>;
}): Promise<void> {
  const connectionString =
    options?.connectionString ?? resolveMigrationDatabaseUrl(options?.env);
  const migrationsFolder =
    options?.migrationsFolder ?? path.resolve(process.cwd(), 'drizzle');

  const handle = createDb(connectionString);
  try {
    await ensureRequiredExtensions(handle.pool);
    await adoptBaselineIfNeeded(handle.pool, migrationsFolder);
    await migrate(handle.db, { migrationsFolder });
  } finally {
    await handle.pool.end();
  }
}

async function main() {
  if (!process.env.DATABASE_URL_UNPOOLED && !process.env.DATABASE_URL) {
    dotenv.config({ path: '.env.local', quiet: true });
  }

  const usingUnpooled = Boolean(process.env.DATABASE_URL_UNPOOLED?.trim());
  await runMigrations();
  console.log(
    `Database migrations applied cleanly (${usingUnpooled ? 'DATABASE_URL_UNPOOLED' : 'DATABASE_URL'}).`,
  );
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isDirectExecution =
  entryPath === path.resolve(process.cwd(), 'src', 'db', 'migrate.ts');

if (isDirectExecution) {
  main().catch((err) => {
    console.error('Failed to run database migrations:', err);
    process.exit(1);
  });
}
