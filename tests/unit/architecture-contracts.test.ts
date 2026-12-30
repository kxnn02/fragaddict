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
    ];

    for (const file of plinthFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(
        content,
        `AGENTS.md Contract #6: Never add inline transform/opacity/zIndex on a wrapper containing a mix-blend-mode bottle <img> (${rel(file)}).`,
      ).not.toMatch(/\b(transform|zIndex|opacity)\s*:/);
    }
  });

  it('enforces @phosphor-icons/react weight discipline (no weight="bold" outside <=13px Check ticks, Contract #7)', () => {
    const srcFiles = walkFiles(path.join(REPO_ROOT, 'src'), TS_EXTS);
    const violations: string[] = [];

    for (const file of srcFiles) {
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (!line.includes('weight="bold"')) return;
        const isMicroSelectCheck = /<Check\b[^>]*size=\{(?:10|11|12|13)\}[^>]*weight="bold"/.test(line);
        if (!isMicroSelectCheck) {
          violations.push(`${rel(file)}:${idx + 1}`);
        }
      });
    }

    expect(
      violations,
      `AGENTS.md Contract #7 (ADR-0006): Use weight="light" (default) or weight="fill" (active) on Phosphor icons, never weight="bold". Violations: ${violations.join(', ')}`,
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
});
