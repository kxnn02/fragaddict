import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRAND } from '@/config/brand';
import { RESERVED_COLLECTOR_HANDLES } from '@/domain/auth';

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function walkFiles(dirPath: string, extensions: Set<string>): string[] {
  if (!fs.existsSync(dirPath)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath, extensions));
    } else if (extensions.has(path.extname(entry.name))) {
      results.push(fullPath);
    }
  }
  return results;
}

function rel(filePath: string): string {
  return path.relative(REPO_ROOT, filePath).replace(/\\/g, '/');
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

const TS_EXTS = new Set(['.ts', '.tsx']);

describe('FragAddict architectural & harness contracts (AGENTS.md)', () => {
  it('keeps src/domain/ pure (zero @/db or drizzle-orm imports)', () => {
    const domainFiles = walkFiles(path.join(REPO_ROOT, 'src', 'domain'), TS_EXTS);
    const violations: string[] = [];

    for (const file of domainFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (/from\s+['"](?:@\/db(?:\/[^'"]*)?|drizzle-orm(?:\/[^'"]*)?)['"]/.test(content)) {
        violations.push(rel(file));
      }
    }

    expect(
      violations,
      `Domain modules must stay pure and DB-free. Remove @/db or drizzle-orm imports from: ${violations.join(', ')}`,
    ).toEqual([]);
  });

  it('forbids runtime @/db or drizzle-orm imports in src/components/ (import type only)', () => {
    const componentFiles = walkFiles(path.join(REPO_ROOT, 'src', 'components'), TS_EXTS);
    const violations: string[] = [];

    // Match single static import statements targeting @/db* or drizzle-orm* that are NOT `import type`
    const importRegex =
      /^import\s+(?!type\b)[^;]*?\bfrom\s+['"](?:@\/db(?:\/[^'"]*)?|drizzle-orm(?:\/[^'"]*)?)['"]/gm;

    for (const file of componentFiles) {
      const content = stripComments(fs.readFileSync(file, 'utf8'));
      importRegex.lastIndex = 0;
      if (importRegex.test(content)) {
        violations.push(rel(file));
      }
    }

    expect(
      violations,
      `UI components must not import @/db or drizzle-orm at runtime (use "import type" for DTOs or call server query/API seams). Offending files: ${violations.join(', ')}`,
    ).toEqual([]);
  });

  it('enforces publishedFragrancesWhere() in every public query module reading fragrances (Contract #1)', () => {
    const queryFiles = walkFiles(path.join(REPO_ROOT, 'src', 'db', 'queries'), TS_EXTS);
    const violations: string[] = [];

    for (const file of queryFiles) {
      const content = fs.readFileSync(file, 'utf8');
      const queriesFragrances =
        /\.from\(\s*fragrances\s*\)/.test(content) ||
        /\.(?:inner|left)Join\(\s*fragrances\b/.test(content);
      const isExplicitAdminOrOwnerOnly = /@admin-query|@owner-only-query/.test(content);

      if (queriesFragrances && !isExplicitAdminOrOwnerOnly && !content.includes('publishedFragrancesWhere')) {
        violations.push(rel(file));
      }
    }

    expect(
      violations,
      `AGENTS.md Contract #1: Every public query module reading fragrances must apply publishedFragrancesWhere(). Fix: ${violations.join(', ')}`,
    ).toEqual([]);
  });

  it('enforces publishedHousesWhere() in public query modules reading houses (Contract #1)', () => {
    const queryFiles = walkFiles(path.join(REPO_ROOT, 'src', 'db', 'queries'), TS_EXTS);
    const violations: string[] = [];

    for (const file of queryFiles) {
      const relativePath = rel(file);
      // shelf.ts intentionally shows a collector's own pending submissions on their shelf
      if (relativePath === 'src/db/queries/shelf.ts') continue;
      const content = fs.readFileSync(file, 'utf8');
      const queriesHouses =
        /\.from\(\s*houses\s*\)/.test(content) ||
        /\.(?:inner|left)Join\(\s*houses\b/.test(content);
      const isExplicitAdminOrOwnerOnly = /@admin-query|@owner-only-query/.test(content);

      if (queriesHouses && !isExplicitAdminOrOwnerOnly && !content.includes('publishedHousesWhere')) {
        violations.push(relativePath);
      }
    }

    expect(
      violations,
      `AGENTS.md Contract #1: Every public query module reading houses must apply publishedHousesWhere(). Fix: ${violations.join(', ')}`,
    ).toEqual([]);
  });

  it('centralizes user-facing brand copy in src/config/brand.ts (#29)', () => {
    const srcFiles = walkFiles(path.join(REPO_ROOT, 'src'), TS_EXTS);
    const violations: string[] = [];

    for (const file of srcFiles) {
      const relativePath = rel(file);
      if (
        relativePath === 'src/config/brand.ts' ||
        relativePath.startsWith('src/app/api/test/')
      ) {
        continue;
      }

      const content = stripComments(fs.readFileSync(file, 'utf8'));
      const lines = content.split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (/\bFragAddict\b/.test(line)) {
          violations.push(`${relativePath}:${idx + 1}`);
        }
      });
    }

    expect(
      violations,
      `Use BRAND.name from src/config/brand.ts instead of hardcoding "FragAddict" in user-facing copy/prompts (#29). Violations: ${violations.join(', ')}`,
    ).toEqual([]);

    // Active BRAND names must always be reserved as /@[handle] slugs
    expect(
      RESERVED_COLLECTOR_HANDLES.has(BRAND.name.toLowerCase()),
      `RESERVED_COLLECTOR_HANDLES must reserve BRAND.name ("${BRAND.name.toLowerCase()}").`,
    ).toBe(true);
    expect(
      RESERVED_COLLECTOR_HANDLES.has(BRAND.shortName.toLowerCase()),
      `RESERVED_COLLECTOR_HANDLES must reserve BRAND.shortName ("${BRAND.shortName.toLowerCase()}").`,
    ).toBe(true);

    // E2E assertions must use BRAND.name rather than hardcoding "FragAddict" in UI/manifest expectations
    const e2eFiles = walkFiles(path.join(REPO_ROOT, 'tests', 'e2e'), TS_EXTS);
    const e2eBrandViolations: string[] = [];
    for (const file of e2eFiles) {
      const lines = stripComments(fs.readFileSync(file, 'utf8')).split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (/expect\([^)]*\)\.(?:toBe|toContain|toContainText|toHaveTitle)\([^)]*['"`]FragAddict['"`]/i.test(line)) {
          e2eBrandViolations.push(`${rel(file)}:${idx + 1}`);
        }
      });
    }
    expect(
      e2eBrandViolations,
      `E2E UI/manifest assertions must reference BRAND.name instead of hardcoding "FragAddict": ${e2eBrandViolations.join(', ')}`,
    ).toEqual([]);
  });

  it('keeps E2E starter-seed expectations synced with data/prototype-seed.json', () => {
    const proto = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'data', 'prototype-seed.json'), 'utf8'),
    ) as { fragrances: Array<{ slug: string; needsSpotCheck: boolean }> };
    const yosi = proto.fragrances.find((f) => f.slug === 'parfums-astraux-yosi-break');
    expect(yosi).toBeDefined();

    const detailSpec = fs.readFileSync(
      path.join(REPO_ROOT, 'tests', 'e2e', 'fragrance-house-detail.spec.ts'),
      'utf8',
    );
    if (yosi && !yosi.needsSpotCheck) {
      expect(
        detailSpec,
        'parfums-astraux-yosi-break has needsSpotCheck=false; fragrance-house-detail.spec.ts must not assert a visible .spotcheck-note.',
      ).not.toContain('Primary-source spot check flagged');
    }
  });

  it('guards every /api/admin/** route with requireAdminCollector (#24)', () => {
    const adminApiDir = path.join(REPO_ROOT, 'src', 'app', 'api', 'admin');
    const routeFiles = walkFiles(adminApiDir, TS_EXTS).filter((f) =>
      f.endsWith('route.ts'),
    );
    expect(routeFiles.length).toBeGreaterThan(0);

    const violations = routeFiles
      .filter((file) => !stripComments(fs.readFileSync(file, 'utf8')).includes('requireAdminCollector'))
      .map(rel);

    expect(
      violations,
      `Every /api/admin/** route must guard access with requireAdminCollector(). Fix: ${violations.join(', ')}`,
    ).toEqual([]);
  });

  it('isolates privateNote from public shelf queries, OG card, and public shelf display components (Contract #4)', () => {
    const shelfQueryPath = path.join(REPO_ROOT, 'src', 'db', 'queries', 'shelf.ts');
    const shelfQueryContent = fs.readFileSync(shelfQueryPath, 'utf8');

    // Public functions live above the owner-authenticated section marked by getOwnerShelfPrivateNotes
    const ownerSectionStart = shelfQueryContent.indexOf('export async function getOwnerShelfPrivateNotes');
    expect(ownerSectionStart).toBeGreaterThan(0);

    const publicShelfSection = stripComments(shelfQueryContent.slice(0, ownerSectionStart));
    expect(
      publicShelfSection,
      'AGENTS.md Contract #4: Public shelf query functions in src/db/queries/shelf.ts must never select shelfEntries.privateNote.',
    ).not.toMatch(/shelfEntries\.privateNote/);

    const publicOnlyFiles = [
      ...walkFiles(path.join(REPO_ROOT, 'src', 'app', 'collectors', '[handle]', 'opengraph-image'), TS_EXTS),
      ...walkFiles(path.join(REPO_ROOT, 'src', 'lib', 'og'), TS_EXTS),
      path.join(REPO_ROOT, 'src', 'db', 'queries', 'reviews.ts'),
      path.join(REPO_ROOT, 'src', 'db', 'queries', 'recs.ts'),
      path.join(REPO_ROOT, 'src', 'db', 'queries', 'copilot.ts'),
      path.join(REPO_ROOT, 'src', 'lib', 'ai', 'copilot-model.ts'),
      path.join(REPO_ROOT, 'src', 'components', 'shelf', 'ShelfArtifact.tsx'),
      path.join(REPO_ROOT, 'src', 'components', 'shelf', 'OwnedShelfBreakdown.tsx'),
      ...walkFiles(path.join(REPO_ROOT, 'src', 'components', 'reviews'), TS_EXTS),
      ...walkFiles(path.join(REPO_ROOT, 'src', 'components', 'recs'), TS_EXTS),
      ...walkFiles(path.join(REPO_ROOT, 'src', 'components', 'copilot'), TS_EXTS),
      ...walkFiles(path.join(REPO_ROOT, 'src', 'components', 'detail'), TS_EXTS),
    ].filter((f) => fs.existsSync(f));

    const leakedFiles = publicOnlyFiles
      .filter((file) => /\bprivateNote\b/.test(stripComments(fs.readFileSync(file, 'utf8'))))
      .map(rel);

    expect(
      leakedFiles,
      `AGENTS.md Contract #4: Public shelf display / OG card files must never reference privateNote. Fix: ${leakedFiles.join(', ')}`,
    ).toEqual([]);
  });

  it('preserves cutout mix-blend-mode wrapper discipline in bottle specimen components (Contract #6)', () => {
    const plinthFiles = [
      path.join(REPO_ROOT, 'src', 'components', 'discover', 'SpecimenPlinth.tsx'),
      path.join(REPO_ROOT, 'src', 'components', 'detail', 'FragranceHeroVisual.tsx'),
      path.join(REPO_ROOT, 'src', 'components', 'ui', 'BeliPlinth.tsx'),
    ];

    for (const file of plinthFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(
        content,
        `AGENTS.md Contract #6: Never add inline transform/opacity/zIndex on a wrapper containing a mix-blend-mode bottle <img> (${rel(file)}).`,
      ).not.toMatch(/\b(transform|zIndex|opacity)\s*:/);
    }
  });

  it('forbids weight="bold" on all @phosphor-icons/react icons (Contract #7, F15)', () => {
    const srcFiles = walkFiles(path.join(REPO_ROOT, 'src'), TS_EXTS);
    const violations: string[] = [];

    for (const file of srcFiles) {
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (line.includes('weight="bold"')) {
          violations.push(`${rel(file)}:${idx + 1}`);
        }
      });
    }

    expect(
      violations,
      `AGENTS.md Contract #7 (ADR-0006, F15): Use weight="light" (default) or weight="fill" (active) on Phosphor icons, never weight="bold". Violations: ${violations.join(', ')}`,
    ).toEqual([]);
  });

  it('keeps AGENTS.md Repository Map paths accurate (doc-gardening guard)', () => {
    const agentsPath = path.join(REPO_ROOT, 'AGENTS.md');
    const content = fs.readFileSync(agentsPath, 'utf8');
    const mapSectionMatch = content.match(/## Repository Map([\s\S]*?)(?:\r?\n## |\s*$)/);
    expect(mapSectionMatch, 'AGENTS.md must contain a "## Repository Map" section').not.toBeNull();

    const mapLines = mapSectionMatch![1].split(/\r?\n/);
    const missingPaths: string[] = [];

    for (const line of mapLines) {
      const bulletMatch = line.match(/^\s*-\s+`([^`]+)`/);
      if (!bulletMatch) continue;
      const entryPath = bulletMatch[1];
      if (entryPath.includes('*') || entryPath.startsWith('http')) continue;
      const resolved = path.join(REPO_ROOT, entryPath);
      if (!fs.existsSync(resolved)) {
        missingPaths.push(entryPath);
      }
    }

    expect(
      missingPaths,
      `AGENTS.md Repository Map references paths that do not exist on disk. Update AGENTS.md: ${missingPaths.join(', ')}`,
    ).toEqual([]);
  });

  it('enforces Peso (U+20B1) font fallback, 11px functional label floor, Copilot contrast/error tokens, reading measure, and skip link (#49)', () => {
    const globalsCss = fs.readFileSync(
      path.join(REPO_ROOT, 'src', 'app', 'globals.css'),
      'utf8',
    );
    const strippedCss = stripComments(globalsCss);

    // F3: Dedicated U+20B1 @font-face rules for both UI sans and display serif stacks
    expect(
      strippedCss,
      'globals.css must declare a U+20B1 @font-face for Peso Sans',
    ).toMatch(/@font-face\s*\{[^}]*font-family:\s*['"]Peso Sans['"][^}]*unicode-range:\s*U\+20B1/i);
    expect(
      strippedCss,
      'globals.css must declare a U+20B1 @font-face for Peso Serif',
    ).toMatch(/@font-face\s*\{[^}]*font-family:\s*['"]Peso Serif['"][^}]*unicode-range:\s*U\+20B1/i);
    expect(strippedCss).toMatch(/--font-ui:\s*['"]Peso Sans['"]/);
    expect(strippedCss).toMatch(/--font-title:\s*['"]Peso Sans['"]/);
    expect(strippedCss).toMatch(/--font-mono:\s*['"]Peso Sans['"]/);
    expect(strippedCss).toMatch(/--font-sans:\s*['"]Peso Sans['"]/);
    expect(strippedCss).toMatch(/--font-serif:\s*['"]Peso Serif['"]/);

    for (const fontFile of ['peso-sans.woff2', 'peso-serif.woff2', 'peso-serif-italic.woff2']) {
      const resolvedFont = path.join(REPO_ROOT, 'public', 'fonts', fontFile);
      expect(
        fs.existsSync(resolvedFont),
        `Missing self-hosted U+20B1 font asset: public/fonts/${fontFile}`,
      ).toBe(true);
    }

    // F19: 11px (0.6875rem) floor on functional card labels (.typo-house, .origin-tag)
    const getRuleBody = (selectorPattern: string): string => {
      const match = strippedCss.match(new RegExp(`${selectorPattern}\\s*\\{([^}]*)\\}`));
      expect(match, `Expected CSS rule matching ${selectorPattern}`).not.toBeNull();
      return match![1];
    };

    const parseFontSizePx = (ruleBody: string): number => {
      const pxMatch = ruleBody.match(/font-size:\s*([0-9.]+)px/);
      if (pxMatch) return Number.parseFloat(pxMatch[1]);
      const remMatch = ruleBody.match(/font-size:\s*([0-9.]+)rem/);
      if (remMatch) return Number.parseFloat(remMatch[1]) * 16;
      return Number.NaN;
    };

    expect(parseFontSizePx(getRuleBody('\\.typo-house'))).toBeGreaterThanOrEqual(11);
    expect(parseFontSizePx(getRuleBody('\\.origin-tag'))).toBeGreaterThanOrEqual(11);

    // F20: Copilot textarea placeholder must use standard muted ink token (--ink-3)
    const copilotPlaceholder = getRuleBody('\\.copilot-textarea::placeholder');
    expect(copilotPlaceholder).toMatch(/color:\s*var\(--ink-3\)/);

    // F22: Empty telemetry reading measure <= 64ch and performance scale caption >= 12px
    const emptyTelemetry = getRuleBody('\\.empty-telemetry');
    const measureMatch = emptyTelemetry.match(/max-width:\s*([0-9.]+)ch/);
    expect(measureMatch, '.empty-telemetry must constrain max-width in ch').not.toBeNull();
    expect(Number.parseFloat(measureMatch![1])).toBeLessThanOrEqual(64);
    expect(parseFontSizePx(getRuleBody('\\.perf-box-scale'))).toBeGreaterThanOrEqual(12);

    // F23: Tokenized Copilot error banner ink & text-wrap balancing/pretty
    const copilotErrorBanner = getRuleBody('\\.copilot-banner\\.is-error');
    expect(
      copilotErrorBanner,
      '.copilot-banner.is-error must use design tokens instead of hardcoded hex colors',
    ).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    expect(copilotErrorBanner).toMatch(/color:\s*var\(--error-ink\)/);
    expect(getRuleBody('\\.rec-card-prompt')).toMatch(/text-wrap:\s*balance/);
    expect(getRuleBody('\\.sniff-list\\s+li')).toMatch(/text-wrap:\s*pretty/);

    // F12: Global shell renders skip-to-main-content link before <header>
    const appShellSource = fs.readFileSync(
      path.join(REPO_ROOT, 'src', 'components', 'shell', 'AppShell.tsx'),
      'utf8',
    );
    const skipIdx = appShellSource.indexOf('href="#app-main"');
    const headerIdx = appShellSource.indexOf('<header');
    expect(skipIdx, 'AppShell must render a skip link targeting #app-main').toBeGreaterThan(-1);
    expect(skipIdx).toBeLessThan(headerIdx);
  });

  it('enforces Night vitrine transparent cutouts, no /shelf eyebrow, sans Spotlight copy, and no side-tab borders (#53)', () => {
    const globalsCss = stripComments(
      fs.readFileSync(path.join(REPO_ROOT, 'src', 'app', 'globals.css'), 'utf8'),
    );

    const getRuleBody = (selectorPattern: string): string => {
      const match = globalsCss.match(new RegExp(`${selectorPattern}\\s*\\{([^}]*)\\}`));
      expect(match, `Expected CSS rule matching ${selectorPattern}`).not.toBeNull();
      return match![1];
    };

    // F2: Night vitrine bottles must use transparent background + warm rim backlight, never opaque white box
    const nightBottleRule = getRuleBody(
      "\\.wall-canvas\\[data-mood='night'\\]\\s+\\.wall-bottle-img",
    );
    expect(nightBottleRule).toMatch(/background:\s*transparent/);
    expect(nightBottleRule).not.toMatch(/#f4f2ec/i);
    expect(nightBottleRule).toMatch(/drop-shadow\(/);

    // F2: All non-cover bottle assets in public/bottles/ must be transparent PNG/WebP cutouts
    const bottlesDir = path.join(REPO_ROOT, 'public', 'bottles');
    const bottleFiles = fs.readdirSync(bottlesDir);
    const studioJpgs = bottleFiles.filter(
      (name) => name.endsWith('.jpg') && name !== 'scent-therapy-woody-sage.jpg',
    );
    expect(
      studioJpgs,
      `Studio bottle assets must be transparent PNG/WebP cutouts (F2). Found JPGs: ${studioJpgs.join(', ')}`,
    ).toEqual([]);
    expect(bottleFiles.length).toBe(12);

    // F15: Signed-out /collection must not render a marketing eyebrow above "Your Collection"
    const collectionPageSource = fs.readFileSync(
      path.join(REPO_ROOT, 'src', 'app', 'collection', 'page.tsx'),
      'utf8',
    );
    expect(collectionPageSource).not.toContain('placeholder-label');

    // F17: Spotlight public catalog description must use regular UI sans, not italic serif blockquote
    const shelfClientSource = fs.readFileSync(
      path.join(REPO_ROOT, 'src', 'components', 'shelf', 'CollectorShelfClient.tsx'),
      'utf8',
    );
    expect(shelfClientSource).not.toContain('<blockquote');
    expect(shelfClientSource).not.toContain('c-quote-note');
    const catalogDescRule = getRuleBody('\\.c-catalog-desc');
    expect(catalogDescRule).toMatch(/font-family:\s*var\(--font-ui\)/);
    expect(catalogDescRule).toMatch(/font-style:\s*normal/);
    expect(catalogDescRule).not.toMatch(/border-left:/);

    // F21: Already-bordered rounded alerts and private-note box must not add redundant border-left side-tabs
    for (const selector of [
      '\\.auth-alert',
      '\\.handle-status\\.is-error',
      '\\.rsheet-alert',
      '\\.c-private-note',
    ]) {
      const ruleBody = getRuleBody(selector);
      expect(
        ruleBody,
        `F21: ${selector} must not declare a redundant border-left side-tab.`,
      ).not.toMatch(/border-left:/);
    }
  });

  it('forbids direct VERCEL_ENV checks outside src/domain/env.ts (#56)', () => {
    const srcFiles = walkFiles(path.join(REPO_ROOT, 'src'), TS_EXTS);
    const violations: string[] = [];

    for (const file of srcFiles) {
      const relativePath = rel(file);
      if (relativePath === 'src/domain/env.ts') {
        continue;
      }

      const content = stripComments(fs.readFileSync(file, 'utf8'));
      const lines = content.split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (/\bVERCEL_ENV\b/.test(line)) {
          violations.push(`${relativePath}:${idx + 1}`);
        }
      });
    }

    expect(
      violations,
      `#56: Runtime security guards must route through src/domain/env.ts (resolveAppEnv / isDeployedAppEnv) instead of checking VERCEL_ENV directly. Violations: ${violations.join(', ')}`,
    ).toEqual([]);
  });

  it('configures permanent 308 redirects for /recs, /recs/:id, /copilot, /shelf without shadowing route dirs (#73)', async () => {
    const { default: nextConfig } = await import('../../next.config');
    expect(typeof nextConfig.redirects).toBe('function');
    const redirects = await nextConfig.redirects!();

    expect(redirects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: '/recs', destination: '/ask', permanent: true }),
        expect.objectContaining({ source: '/recs/:id', destination: '/ask/:id', permanent: true }),
        expect.objectContaining({ source: '/copilot', destination: '/guide', permanent: true }),
        expect.objectContaining({ source: '/shelf', destination: '/collection', permanent: true }),
      ]),
    );

    for (const legacyDir of ['recs', 'copilot', 'shelf']) {
      expect(
        fs.existsSync(path.join(REPO_ROOT, 'src', 'app', legacyDir)),
        `Legacy route dir src/app/${legacyDir} must be removed so it does not shadow the 308 redirect.`,
      ).toBe(false);
    }

    const journal = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'drizzle', 'meta', '_journal.json'), 'utf8'),
    ) as { entries: Array<{ tag: string }> };
    const migrationEntry = journal.entries.find((e) =>
      e.tag.includes('unify_ph_weather_taxonomy'),
    );
    expect(migrationEntry).toBeDefined();
    expect(
      fs.existsSync(path.join(REPO_ROOT, 'drizzle', `${migrationEntry!.tag}.sql`)),
    ).toBe(true);
  });

  it('forbids engineering, AI-infra, QA, and museum jargon in public UI and metadata (#74)', () => {
    const publicUiDirs = [
      path.join(REPO_ROOT, 'src', 'app'),
      path.join(REPO_ROOT, 'src', 'components'),
      path.join(REPO_ROOT, 'src', 'lib', 'og'),
    ];
    const forbiddenPatterns: ReadonlyArray<{ label: string; regex: RegExp }> = [
      { label: 'pgvector', regex: /\bpgvector\b/i },
      { label: 'Hybrid pgvector + FTS', regex: /Hybrid\s+pgvector\s*\+\s*FTS/i },
      { label: 'deterministic summary', regex: /\bdeterministic\s+(?:summary|Owned\s+Shelf)/i },
      { label: 'shelfHash-cached', regex: /\bshelfHash-cached\b/i },
      { label: 'Served from Shelf cache', regex: /Served from Shelf cache/i },
      { label: 'daily calls', regex: /\bdaily calls\b/i },
      { label: 'published Fragrances', regex: /\bpublished Fragrances\b/ },
      { label: 'published Houses', regex: /\bpublished Houses\b/ },
      { label: 'Spot-check badge', regex: />Spot-check</ },
      { label: 'vitrine', regex: /\bvitrine\b/i },
      { label: 'Open Fragrance Dossier', regex: /Open Fragrance Dossier/ },
      { label: 'All Dupe Status', regex: /All Dupe Status/ },
      { label: 'Sample Public Collector', regex: /Sample Public Collector/ },
      { label: 'Owned PH balance', regex: /Owned PH balance/ },
      { label: 'Zero AI auto-replies', regex: /Zero AI auto-replies/i },
      { label: 'Reference only · non-ecommerce', regex: /Reference only\s*·\s*non-ecommerce/i },
      { label: 'View House Lineup', regex: /View House Lineup/ },
      { label: '0 community Reviews yet', regex: /0 community Reviews yet/ },
      { label: 'Origin Classification', regex: /Origin Classification/ },
      { label: 'Published Lineup', regex: /Published Lineup/ },
      { label: 'Unverified Recommendation Rejected', regex: /Unverified Recommendation Rejected/ },
      { label: "We won't guess uncataloged bottles", regex: /uncataloged bottles/i },
    ];

    const violations: string[] = [];

    for (const dir of publicUiDirs) {
      for (const file of walkFiles(dir, TS_EXTS)) {
        const relativePath = rel(file);
        if (
          relativePath.startsWith('src/app/api/') ||
          relativePath.startsWith('src/app/admin/') ||
          relativePath.startsWith('src/components/admin/') ||
          relativePath === 'src/app/page.tsx' ||
          relativePath === 'src/components/discover/DiscoverControls.tsx'
        ) {
          continue;
        }

        const content = stripComments(fs.readFileSync(file, 'utf8'));
        for (const { label, regex } of forbiddenPatterns) {
          if (regex.test(content)) {
            violations.push(`${relativePath} matched "${label}"`);
          }
        }
      }
    }

    expect(
      violations,
      `#74: Public UI and metadata must not contain internal engineering, AI-infra, QA, or museum jargon. Violations:\n${violations.join('\n')}`,
    ).toEqual([]);
  });
});
