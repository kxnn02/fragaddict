import path from 'node:path';
import dotenv from 'dotenv';
import { createDb } from '@/db';
import { seedCatalog } from '@/db/seed';

export default async function globalSetup() {
  dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

  const testDatabaseUrl = process.env.TEST_DATABASE_URL;
  if (!testDatabaseUrl) {
    throw new Error('TEST_DATABASE_URL is required for Playwright globalSetup.');
  }

  if (process.env.DATABASE_URL && testDatabaseUrl === process.env.DATABASE_URL) {
    throw new Error('TEST_DATABASE_URL must not match DATABASE_URL.');
  }

  const handle = createDb(testDatabaseUrl);
  try {
    const first = await seedCatalog(handle.db);
    const second = await seedCatalog(handle.db);

    if (
      first.houses !== 20 ||
      first.fragrances !== 20 ||
      first.inspiredByLinks !== 6 ||
      first.similarityVotes !== 4 ||
      first.collectors !== 3 ||
      first.shelfEntries !== 30 ||
      second.houses !== first.houses ||
      second.fragrances !== first.fragrances ||
      second.inspiredByLinks !== first.inspiredByLinks ||
      second.similarityVotes !== first.similarityVotes ||
      second.collectors !== first.collectors ||
      second.shelfEntries !== first.shelfEntries
    ) {
      throw new Error(
        `Seed idempotency check failed: first=${JSON.stringify(first)} second=${JSON.stringify(second)}`,
      );
    }
  } finally {
    await handle.pool.end();
  }
}
