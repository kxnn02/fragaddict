import path from 'node:path';
import dotenv from 'dotenv';
import { defineConfig, devices } from '@playwright/test';

dotenv.config({ path: path.resolve(__dirname, '.env.local'), quiet: true });

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const devDatabaseUrl = process.env.DATABASE_URL;

if (!testDatabaseUrl) {
  throw new Error('TEST_DATABASE_URL is required in .env.local or the environment for E2E tests.');
}

if (devDatabaseUrl && testDatabaseUrl === devDatabaseUrl) {
  throw new Error('TEST_DATABASE_URL must point to an isolated test branch, not DATABASE_URL.');
}

const parsedPort = Number(process.env.PLAYWRIGHT_PORT || 3100);
if (!Number.isInteger(parsedPort) || parsedPort < 1024 || parsedPort > 65535) {
  throw new Error(`Invalid PLAYWRIGHT_PORT "${process.env.PLAYWRIGHT_PORT}". Expected an integer between 1024 and 65535.`);
}

const PORT = parsedPort;
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: './tests/e2e',
  // GitHub Actions runners (US) talk to Neon Postgres in aws-ap-southeast-1;
  // multi-step full-journey specs (shelf-writes, reviews-signals) need >30s under cross-region RTT.
  timeout: process.env.CI ? 120_000 : 60_000,
  expect: {
    timeout: process.env.CI ? 15_000 : 10_000,
  },
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: (process.env.PLAYWRIGHT_REPORTER as 'list' | 'dot' | 'line') || 'list',
  globalSetup: './tests/e2e/global-setup.ts',
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'mobile',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
  webServer: {
    command: `npm run start -- -p ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      ...process.env,
      APP_ENV: process.env.APP_ENV || 'test',
      DATABASE_URL: testDatabaseUrl,
      BETTER_AUTH_SECRET:
        process.env.BETTER_AUTH_SECRET ||
        'fragaddict-e2e-test-secret-do-not-use-in-production-32bytes',
      BETTER_AUTH_URL: BASE_URL,
      FRAGADDICT_TEST_AUTH_ENABLED: '1',
      FRAGADDICT_TEST_AUTH_SECRET:
        process.env.FRAGADDICT_TEST_AUTH_SECRET || 'fragaddict-e2e-seam-secret',
      FRAGADDICT_TEST_STORAGE_STUB: '1',
      FRAGADDICT_TEST_AI_MOCK: '1',
      // Keep Playwright E2E offline-deterministic against local public/bottles/
      // even when R2_PUBLIC_BASE_URL is configured in .env.local (#76).
      R2_PUBLIC_BASE_URL: '',
    },
  },
});
