import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { closeDb, createDb, getDb } from '@/db';
import {
  ensureRequiredExtensions,
  resolveMigrationDatabaseUrl,
} from '@/db/migrate';

const REPO_ROOT = path.resolve(__dirname, '..', '..');

describe('resolveMigrationDatabaseUrl', () => {
  it('prefers DATABASE_URL_UNPOOLED over DATABASE_URL when both are set', () => {
    const url = resolveMigrationDatabaseUrl({
      DATABASE_URL_UNPOOLED: 'postgresql://user:pass@ep-direct.aws.neon.tech/neondb?sslmode=require',
      DATABASE_URL: 'postgresql://user:pass@ep-pooler.aws.neon.tech/neondb?sslmode=require',
    });

    expect(url).toBe('postgresql://user:pass@ep-direct.aws.neon.tech/neondb?sslmode=require');
  });

  it('falls back to DATABASE_URL when DATABASE_URL_UNPOOLED is unset or blank', () => {
    expect(
      resolveMigrationDatabaseUrl({
        DATABASE_URL: 'postgresql://user:pass@ep-pooler.aws.neon.tech/neondb?sslmode=require',
      }),
    ).toBe('postgresql://user:pass@ep-pooler.aws.neon.tech/neondb?sslmode=require');

    expect(
      resolveMigrationDatabaseUrl({
        DATABASE_URL_UNPOOLED: '   ',
        DATABASE_URL: 'postgresql://user:pass@ep-pooler.aws.neon.tech/neondb?sslmode=require',
      }),
    ).toBe('postgresql://user:pass@ep-pooler.aws.neon.tech/neondb?sslmode=require');
  });

  it('throws a clear error when neither DATABASE_URL_UNPOOLED nor DATABASE_URL is configured', () => {
    expect(() => resolveMigrationDatabaseUrl({})).toThrow(
      /DATABASE_URL_UNPOOLED.*DATABASE_URL/i,
    );
  });
});

describe('ensureRequiredExtensions', () => {
  it('idempotently creates pg_trgm and vector extensions before running migrations', async () => {
    const executedSql: string[] = [];
    await ensureRequiredExtensions({
      query: async (sqlText: string) => {
        executedSql.push(sqlText);
      },
    });

    expect(executedSql).toEqual([
      'CREATE EXTENSION IF NOT EXISTS pg_trgm;',
      'CREATE EXTENSION IF NOT EXISTS vector;',
    ]);
  });
});

describe('Fluid Compute Postgres pool singleton (src/db/index.ts)', () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;

  afterEach(async () => {
    await closeDb();
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  it('configures explicit idleTimeoutMillis on created pools for Fluid Compute draining', async () => {
    const handle = createDb('postgresql://postgres:postgres@127.0.0.1:5432/fragaddict_test');
    try {
      expect(handle.pool.options.idleTimeoutMillis).toBeGreaterThan(0);
    } finally {
      await handle.pool.end();
    }
  });

  it('initializes and reuses the shared singleton safely in local Node with Fluid Compute attachment', async () => {
    process.env.DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:5432/fragaddict_test';
    const first = getDb();
    const second = getDb();
    expect(second).toBe(first);
  });
});

describe('Deployment, migration & CI configuration contracts (#57)', () => {
  it('commits baseline Drizzle SQL migration and journal covering pg_trgm and pgvector', () => {
    const journalPath = path.join(REPO_ROOT, 'drizzle', 'meta', '_journal.json');
    expect(fs.existsSync(journalPath)).toBe(true);

    const journal = JSON.parse(fs.readFileSync(journalPath, 'utf8')) as {
      entries: Array<{ tag: string }>;
    };
    expect(journal.entries.length).toBeGreaterThanOrEqual(1);

    const baselineTag = journal.entries[0]?.tag;
    const baselineSqlPath = path.join(REPO_ROOT, 'drizzle', `${baselineTag}.sql`);
    expect(fs.existsSync(baselineSqlPath)).toBe(true);

    const sqlContent = fs.readFileSync(baselineSqlPath, 'utf8');
    expect(sqlContent).toContain('CREATE TABLE "houses"');
    expect(sqlContent).toContain('CREATE TABLE "fragrances"');
    expect(sqlContent).toContain('CREATE TABLE "collectors"');
    expect(sqlContent).toContain('vector(768)');
    expect(sqlContent).toContain('gin_trgm_ops');
    expect(sqlContent).toContain('vector_cosine_ops');
  });

  it('pins Vercel serverless region to sin1 and executes db:migrate before next build', () => {
    const vercelConfigPath = path.join(REPO_ROOT, 'vercel.json');
    expect(fs.existsSync(vercelConfigPath)).toBe(true);

    const vercelConfig = JSON.parse(fs.readFileSync(vercelConfigPath, 'utf8')) as {
      regions?: string[];
      buildCommand?: string;
    };
    expect(vercelConfig.regions).toEqual(['sin1']);
    expect(vercelConfig.buildCommand).toBe('npm run db:migrate && npm run build');
  });

  it('triggers GitHub Actions CI on staging, master, and main and verifies migrations + full seed', () => {
    const ciPath = path.join(REPO_ROOT, '.github', 'workflows', 'ci.yml');
    const ciYaml = fs.readFileSync(ciPath, 'utf8');

    expect(ciYaml).toMatch(/pull_request:\s*\r?\n\s*branches:\s*\[staging,\s*master,\s*main\]/);
    expect(ciYaml).toMatch(/push:\s*\r?\n\s*branches:\s*\[staging,\s*master,\s*main\]/);
    expect(ciYaml).toContain('npm run db:migrate');
    expect(ciYaml).toContain('npm run db:seed:full');
  });

  it('documents APP_ENV, DATABASE_URL_UNPOOLED, and ADR-0007 non-commercial boundary in .env.example', () => {
    const envExamplePath = path.join(REPO_ROOT, '.env.example');
    const envExample = fs.readFileSync(envExamplePath, 'utf8');

    expect(envExample).toContain('APP_ENV=');
    expect(envExample).toContain('DATABASE_URL_UNPOOLED=');
    expect(envExample).toContain('ADR-0007');
    expect(envExample).toMatch(/non-commercial/i);
  });
});
