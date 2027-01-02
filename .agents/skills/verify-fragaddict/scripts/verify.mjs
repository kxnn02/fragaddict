#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { chromium } from 'playwright';

const REPO_ROOT = process.cwd();
const SKILL_DIR = path.join(REPO_ROOT, '.agents', 'skills', 'verify-fragaddict');
const JOURNEYS_PATH = path.join(SKILL_DIR, 'features', 'journeys.json');
const parsedScreenshotPort = Number(process.env.VERIFY_SCREENSHOT_PORT || 3101);
if (
  !Number.isInteger(parsedScreenshotPort) ||
  parsedScreenshotPort < 1024 ||
  parsedScreenshotPort > 65535
) {
  throw new Error(
    `Invalid VERIFY_SCREENSHOT_PORT "${process.env.VERIFY_SCREENSHOT_PORT}". Expected an integer between 1024 and 65535.`,
  );
}
const SCREENSHOT_PORT = parsedScreenshotPort;
const SCREENSHOT_BASE_URL = `http://127.0.0.1:${SCREENSHOT_PORT}`;

const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: 'desktop', width: 1440, height: 900, isMobile: false, hasTouch: false },
];

function parseArgs(argv) {
  const args = {
    journey: null,
    skipBuild: false,
    skipChecks: false,
    outDir: path.join(REPO_ROOT, '.verification-artifacts', 'latest'),
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--journey') {
      const value = argv[i + 1];
      if (!value) throw new Error('--journey requires a journey id.');
      args.journey = value;
      i += 1;
    } else if (token === '--skip-build') {
      args.skipBuild = true;
    } else if (token === '--skip-checks') {
      args.skipChecks = true;
    } else if (token === '--out') {
      const value = argv[i + 1];
      if (!value) throw new Error('--out requires a directory path.');
      args.outDir = path.resolve(REPO_ROOT, value);
      i += 1;
    } else {
      throw new Error(`Unknown flag: ${token}`);
    }
  }

  return args;
}

function runCommand(label, command, args, envOverrides = {}) {
  const startedAt = Date.now();
  console.log(`\n==> ${label}`);
  const isWin = process.platform === 'win32';
  const result = isWin
    ? spawnSync(`${command} ${args.join(' ')}`, {
        cwd: REPO_ROOT,
        env: { ...process.env, ...envOverrides },
        stdio: 'inherit',
        shell: true,
      })
    : spawnSync(command, args, {
        cwd: REPO_ROOT,
        env: { ...process.env, ...envOverrides },
        stdio: 'inherit',
      });

  const durationMs = Date.now() - startedAt;
  const passed = result.status === 0;
  if (!passed) {
    console.error(`FAIL: ${label} (exit ${result.status ?? 'null'})`);
  }
  return {
    name: label,
    status: passed ? 'passed' : 'failed',
    exitCode: result.status ?? 1,
    durationMs,
  };
}

async function waitForServer(url, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status === 200) return;
    } catch {
      // Server still booting
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${url} to return HTTP 200.`);
}

async function stopChildProcess(child) {
  if (!child || child.exitCode !== null || child.killed) return;

  if (process.platform === 'win32' && child.pid) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
    });
    return;
  }

  child.kill('SIGTERM');
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore already exited process
      }
      resolve();
    }, 3000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function captureScreenshots(selectedJourneys, outDir, testDatabaseUrl) {
  const nextBin = path.join(REPO_ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');
  if (!fs.existsSync(nextBin)) {
    throw new Error(`Next.js CLI not found at ${nextBin}`);
  }

  const startedAt = Date.now();
  console.log(`\n==> Proof screenshot capture (${SCREENSHOT_BASE_URL})`);

  const server = spawn(
    process.execPath,
    [nextBin, 'start', '-p', String(SCREENSHOT_PORT), '-H', '127.0.0.1'],
    {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        APP_ENV: process.env.APP_ENV || 'test',
        DATABASE_URL: testDatabaseUrl,
        DATABASE_URL_UNPOOLED: testDatabaseUrl,
        // Keep proof screenshots offline-deterministic against local public/bottles/
        // even when R2_PUBLIC_BASE_URL is configured in .env.local (#76).
        R2_PUBLIC_BASE_URL: '',
      },
      stdio: 'pipe',
    },
  );

  let serverStderr = '';
  server.stderr?.on('data', (chunk) => {
    serverStderr += chunk.toString();
  });

  const captures = [];
  let browser;
  try {
    await waitForServer(`${SCREENSHOT_BASE_URL}/`);
    browser = await chromium.launch();

    for (const journey of selectedJourneys) {
      for (const capture of journey.captures ?? []) {
        for (const vp of VIEWPORTS) {
          const context = await browser.newContext({
            viewport: { width: vp.width, height: vp.height },
            isMobile: vp.isMobile,
            hasTouch: vp.hasTouch,
          });
          const page = await context.newPage();
          const consoleErrors = [];
          const pageErrors = [];

          page.on('console', (msg) => {
            if (msg.type() === 'error') consoleErrors.push(msg.text());
          });
          page.on('pageerror', (err) => {
            pageErrors.push(String(err));
          });

          const url = `${SCREENSHOT_BASE_URL}${capture.path}`;
          const response = await page.goto(url, { waitUntil: 'load' });
          const status = response?.status() ?? 0;

          await page.evaluate(async () => {
            await document.fonts.ready;
            window.scrollTo(0, document.body.scrollHeight);
            await new Promise((r) => setTimeout(r, 150));
            window.scrollTo(0, 0);
            await new Promise((r) => setTimeout(r, 100));
          });

          const diagnostics = await page.evaluate(async () => {
            const imgs = Array.from(document.querySelectorAll('img'));
            await Promise.all(
              imgs.map((img) => {
                if (img.complete) return Promise.resolve();
                return new Promise((resolve) => {
                  img.addEventListener('load', resolve, { once: true });
                  img.addEventListener('error', resolve, { once: true });
                });
              }),
            );
            const brokenImages = imgs
              .filter((img) => !img.complete || img.naturalWidth === 0)
              .map((img) => img.getAttribute('src') ?? '<missing>');

            return {
              overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
              imageCount: imgs.length,
              brokenImages,
            };
          });

          const filename = `${capture.name}-${vp.name}-${vp.width}x${vp.height}.png`;
          const screenshotPath = path.join(outDir, filename);
          await page.screenshot({
            path: screenshotPath,
            fullPage: Boolean(capture.fullPage),
          });
          await context.close();

          const passed =
            status === 200 &&
            !diagnostics.overflow &&
            diagnostics.brokenImages.length === 0 &&
            consoleErrors.length === 0 &&
            pageErrors.length === 0;

          captures.push({
            journeyId: journey.id,
            name: capture.name,
            path: capture.path,
            viewport: `${vp.width}x${vp.height}`,
            device: vp.name,
            status,
            overflow: diagnostics.overflow,
            imageCount: diagnostics.imageCount,
            brokenImages: diagnostics.brokenImages,
            consoleErrors,
            pageErrors,
            screenshotPath: path.relative(REPO_ROOT, screenshotPath).replace(/\\/g, '/'),
            passed,
          });

          console.log(
            `  ${passed ? 'OK' : 'FAIL'} ${filename} (HTTP ${status}, imgs=${diagnostics.imageCount}, broken=${diagnostics.brokenImages.length}, overflow=${diagnostics.overflow}, consoleErrors=${consoleErrors.length})`,
          );
        }
      }
    }
  } finally {
    if (browser) await browser.close();
    await stopChildProcess(server);
  }

  const allPassed = captures.length > 0 && captures.every((c) => c.passed);
  if (!allPassed && serverStderr.trim()) {
    console.error('Server stderr:\n', serverStderr.trim());
  }

  return {
    step: {
      name: 'proof-screenshots',
      status: allPassed ? 'passed' : 'failed',
      exitCode: allPassed ? 0 : 1,
      durationMs: Date.now() - startedAt,
    },
    captures,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  dotenv.config({ path: path.join(REPO_ROOT, '.env.local'), quiet: true });

  const testDatabaseUrl = process.env.TEST_DATABASE_URL;
  const devDatabaseUrl = process.env.DATABASE_URL;
  if (!testDatabaseUrl) {
    throw new Error('TEST_DATABASE_URL is required in .env.local or the environment.');
  }
  if (devDatabaseUrl && testDatabaseUrl === devDatabaseUrl) {
    throw new Error('TEST_DATABASE_URL must point to the isolated test branch, not DATABASE_URL.');
  }

  const manifest = JSON.parse(fs.readFileSync(JOURNEYS_PATH, 'utf8'));
  const allJourneys = manifest.journeys ?? [];
  const selectedJourneys = args.journey
    ? allJourneys.filter((j) => j.id === args.journey)
    : allJourneys;

  if (selectedJourneys.length === 0) {
    const ids = allJourneys.map((j) => j.id).join(', ');
    throw new Error(`Unknown journey "${args.journey}". Available journeys: ${ids}`);
  }

  fs.mkdirSync(args.outDir, { recursive: true });

  const startedAt = new Date().toISOString();
  const steps = [];
  let captures = [];
  let overallPassed = true;

  const commandPlan = args.skipChecks
    ? []
    : [
        { label: 'typecheck', cmd: 'npm', cmdArgs: ['run', 'typecheck'] },
        { label: 'lint', cmd: 'npm', cmdArgs: ['run', 'lint'] },
        { label: 'unit-tests', cmd: 'npm', cmdArgs: ['run', 'test:unit'] },
      ];

  if (!args.skipBuild) {
    commandPlan.push({ label: 'build', cmd: 'npm', cmdArgs: ['run', 'build'] });
  }

  commandPlan.push({
    label: 'db-migrate-test',
    cmd: 'npm',
    cmdArgs: ['run', 'db:migrate'],
    env: {
      DATABASE_URL: testDatabaseUrl,
      DATABASE_URL_UNPOOLED: testDatabaseUrl,
    },
  });

  const playwrightArgs = ['playwright', 'test'];
  if (args.journey) {
    for (const j of selectedJourneys) {
      playwrightArgs.push(j.spec);
    }
  }
  commandPlan.push({
    label: 'playwright-e2e',
    cmd: 'npx',
    cmdArgs: playwrightArgs,
  });

  for (const item of commandPlan) {
    const step = runCommand(item.label, item.cmd, item.cmdArgs, item.env);
    steps.push(step);
    if (step.status !== 'passed') {
      overallPassed = false;
      break;
    }
  }

  if (overallPassed) {
    const result = await captureScreenshots(selectedJourneys, args.outDir, testDatabaseUrl);
    steps.push(result.step);
    captures = result.captures;
    if (result.step.status !== 'passed') {
      overallPassed = false;
    }
  }

  const summary = {
    startedAt,
    finishedAt: new Date().toISOString(),
    journeyFilter: args.journey,
    skipBuild: args.skipBuild,
    skipChecks: args.skipChecks,
    passed: overallPassed,
    steps,
    captures,
  };

  const summaryPath = path.join(args.outDir, 'summary.json');
  fs.writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');

  console.log(`\nSummary written to ${path.relative(REPO_ROOT, summaryPath).replace(/\\/g, '/')}`);
  console.log(`Overall status: ${overallPassed ? 'PASSED' : 'FAILED'}`);

  if (!overallPassed) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Verification harness failed:', err);
  process.exit(1);
});
