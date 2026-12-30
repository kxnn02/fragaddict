import path from 'node:path';
import dotenv from 'dotenv';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb } from './index';

export const REQUIRED_POSTGRES_EXTENSIONS = ['pg_trgm', 'vector'] as const;

export type SqlExecutor = {
  query: (sqlText: string) => Promise<unknown>;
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
