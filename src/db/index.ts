import { attachDatabasePool } from '@vercel/functions';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export type AppDatabase = NodePgDatabase<typeof schema>;

type DbHandle = {
  db: AppDatabase;
  pool: Pool;
};

const globalForDb = globalThis as typeof globalThis & {
  __fragaddictDbHandle?: DbHandle;
};

export function createDb(connectionString?: string): DbHandle {
  const url = connectionString ?? process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL is not configured.');
  }

  const isLocal = url.includes('localhost') || url.includes('127.0.0.1');
  const pool = new Pool({
    connectionString: url,
    ssl: isLocal ? undefined : { rejectUnauthorized: true },
    max: 10,
    idleTimeoutMillis: 5_000,
  });

  const db = drizzle(pool, { schema });
  return { db, pool };
}

export function getDb(): AppDatabase {
  if (!globalForDb.__fragaddictDbHandle) {
    const handle = createDb();
    attachDatabasePool(handle.pool);
    globalForDb.__fragaddictDbHandle = handle;
  }
  return globalForDb.__fragaddictDbHandle.db;
}

export async function closeDb(): Promise<void> {
  if (globalForDb.__fragaddictDbHandle) {
    await globalForDb.__fragaddictDbHandle.pool.end();
    globalForDb.__fragaddictDbHandle = undefined;
  }
}
