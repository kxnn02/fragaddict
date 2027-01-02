import path from 'node:path';
import dotenv from 'dotenv';
import { inArray, notInArray } from 'drizzle-orm';
import { createDb } from '@/db';
import { account, collectors, session, user, verification } from '@/db/schema';
import { seedCatalog } from '@/db/seed';
import { SEEDED_COLLECTOR_HANDLES } from '@/domain/auth';

export default async function globalSetup() {
  dotenv.config({ path: path.resolve(process.cwd(), '.env.local'), quiet: true });
  // Keep test-branch seeding offline-deterministic against local public/bottles/
  // even when R2_PUBLIC_BASE_URL is configured in .env.local (#76).
  process.env.R2_PUBLIC_BASE_URL = '';

  const testDatabaseUrl = process.env.TEST_DATABASE_URL;
  if (!testDatabaseUrl) {
    throw new Error('TEST_DATABASE_URL is required for Playwright globalSetup.');
  }

  if (process.env.DATABASE_URL && testDatabaseUrl === process.env.DATABASE_URL) {
    throw new Error('TEST_DATABASE_URL must not match DATABASE_URL.');
  }

  const handle = createDb(testDatabaseUrl);
  try {
    // Clean ephemeral auth/onboarding state while preserving seeded public collectors.
    await handle.db.delete(session);
    await handle.db.delete(account);
    await handle.db.delete(verification);
    await handle.db
      .delete(collectors)
      .where(notInArray(collectors.handle, [...SEEDED_COLLECTOR_HANDLES]));
    await handle.db
      .update(collectors)
      .set({ authUserId: null })
      .where(inArray(collectors.handle, [...SEEDED_COLLECTOR_HANDLES]));
    await handle.db.delete(user);

    const first = await seedCatalog(handle.db);
    const second = await seedCatalog(handle.db);

    if (
      first.houses !== 20 ||
      first.fragrances !== 20 ||
      first.inspiredByLinks !== 6 ||
      first.similarityVotes !== 4 ||
      first.collectors !== 3 ||
      first.shelfEntries !== 30 ||
      first.recRequests < 3 ||
      first.recReplies < 2 ||
      second.houses !== first.houses ||
      second.fragrances !== first.fragrances ||
      second.inspiredByLinks !== first.inspiredByLinks ||
      second.similarityVotes !== first.similarityVotes ||
      second.collectors !== first.collectors ||
      second.shelfEntries !== first.shelfEntries ||
      second.recRequests !== first.recRequests ||
      second.recReplies !== first.recReplies
    ) {
      throw new Error(
        `Seed idempotency check failed: first=${JSON.stringify(first)} second=${JSON.stringify(second)}`,
      );
    }
  } finally {
    await handle.pool.end();
  }
}
