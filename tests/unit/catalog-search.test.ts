import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONCENTRATIONS } from '@/domain/catalog';
import {
  CATALOG_SEARCH_MAX_QUERY_LENGTH,
  STARTER_FRAGRANCE_ALIASES,
  buildCatalogHref,
  buildCatalogMetaDescription,
  buildCatalogPageTitle,
  countActiveCatalogFilters,
  escapeLikePattern,
  findMatchedAlias,
  formatAliasesText,
  formatDupeFilterLabel,
  hasActiveCatalogFilters,
  isValidConcentration,
  normalizeSearchQuery,
  parseCatalogSearchParams,
  parseDupeFilter,
} from '@/domain/catalog-search';

const REPO_ROOT = process.cwd();

describe('catalog search domain helpers', () => {
  it('normalizes whitespace and enforces max query length', () => {
    expect(normalizeSearchQuery(undefined)).toBe('');
    expect(normalizeSearchQuery(null)).toBe('');
    expect(normalizeSearchQuery('   lattafa   kamrah \n edp  ')).toBe('lattafa kamrah edp');
    const oversized = 'a'.repeat(CATALOG_SEARCH_MAX_QUERY_LENGTH + 40);
    expect(normalizeSearchQuery(oversized)).toHaveLength(CATALOG_SEARCH_MAX_QUERY_LENGTH);
  });

  it('escapes LIKE wildcards using exclamation mark', () => {
    expect(escapeLikePattern('100%_!test')).toBe('100!%!_!!test');
    expect(escapeLikePattern('plain query')).toBe('plain query');
  });

  it('formats aliases text with trimmed, case-insensitively deduplicated values', () => {
    expect(formatAliasesText(['  CDNIM ', 'cdnim', '', 'Club de Nuit', '  '])).toBe(
      'CDNIM Club de Nuit',
    );
  });

  it('validates canonical concentrations and dupe filter values', () => {
    for (const c of CONCENTRATIONS) {
      expect(isValidConcentration(c)).toBe(true);
    }
    expect(isValidConcentration('Parfum')).toBe(false);
    expect(isValidConcentration(undefined)).toBe(false);

    expect(parseDupeFilter('1')).toBe('any');
    expect(parseDupeFilter('true')).toBe('any');
    expect(parseDupeFilter('any')).toBe('any');
    expect(parseDupeFilter('has-dupes')).toBe('has-dupes');
    expect(parseDupeFilter('has_dupes')).toBe('has-dupes');
    expect(parseDupeFilter('is-dupe')).toBe('is-dupe');
    expect(parseDupeFilter('is_dupe')).toBe('is-dupe');
    expect(parseDupeFilter('unknown')).toBeUndefined();
    expect(parseDupeFilter(undefined)).toBeUndefined();
  });

  it('parses URL search params strictly and drops invalid entries', () => {
    const parsed = parseCatalogSearchParams({
      q: ['  kamrah  ', 'ignored'],
      wear: 'Commute / Heat',
      origin: 'Middle Eastern',
      price: '₱₱',
      concentration: 'EDP',
      dupe: 'is_dupe',
    });

    expect(parsed).toEqual({
      q: 'kamrah',
      wear: 'Commute / Heat',
      origin: 'Middle Eastern',
      price: '₱₱',
      concentration: 'EDP',
      dupe: 'is-dupe',
    });

    const invalid = parseCatalogSearchParams({
      q: '   ',
      wear: 'Winter',
      origin: 'Mars',
      price: '$',
      concentration: 'Splash',
      dupe: 'maybe',
    });
    expect(invalid).toEqual({});
    expect(countActiveCatalogFilters(parsed)).toBe(6);
    expect(hasActiveCatalogFilters(parsed)).toBe(true);
    expect(countActiveCatalogFilters(invalid)).toBe(0);
    expect(hasActiveCatalogFilters(invalid)).toBe(false);
  });

  it('builds deterministic /catalog hrefs omitting empty or invalid facets', () => {
    expect(buildCatalogHref({})).toBe('/catalog');
    expect(
      buildCatalogHref({
        dupe: 'has-dupes',
        concentration: 'Extrait',
        price: '₱₱₱₱',
        origin: 'Global Niche',
        wear: 'Night Out / Date',
        q: '  aventis  ',
      }),
    ).toBe(
      '/catalog?q=aventis&wear=Night+Out+%2F+Date&origin=Global+Niche&price=%E2%82%B1%E2%82%B1%E2%82%B1%E2%82%B1&concentration=Extrait&dupe=has-dupes',
    );
  });

  it('highlights matching aliases only when query does not directly match name or house', () => {
    expect(
      findMatchedAlias('CDNIM', ['CDNIM', 'Club de Nuit'], 'Club de Nuit Intense Man', 'Armaf'),
    ).toBe('CDNIM');
    expect(
      findMatchedAlias('BR540', ['BR540', 'MFK 540'], 'Baccarat Rouge 540 Extrait', 'Maison Francis Kurkdjian'),
    ).toBe('BR540');
    expect(
      findMatchedAlias('cdn', ['CDNIM', 'Club de Nuit'], 'Club de Nuit Intense Man', 'Armaf'),
    ).toBe('CDNIM');
    expect(
      findMatchedAlias('Club', ['CDNIM', 'Club de Nuit'], 'Club de Nuit Intense Man', 'Armaf'),
    ).toBeNull();
    expect(
      findMatchedAlias('Armaf', ['CDNIM'], 'Club de Nuit Intense Man', 'Armaf'),
    ).toBeNull();
    expect(findMatchedAlias('kamrah', ['Lattafa Khamrah EDP'], 'Khamrah', 'Lattafa')).toBeNull();
  });

  it('formats dupe labels and SEO metadata cleanly', () => {
    expect(formatDupeFilterLabel('has-dupes')).toBe('Has Dupes');
    expect(formatDupeFilterLabel('is-dupe')).toBe('Is Dupe Of');
    expect(formatDupeFilterLabel('any')).toBe('Has or Is Dupe');

    expect(buildCatalogPageTitle({})).toBe('Catalog Search & Filters');
    expect(buildCatalogPageTitle({ q: 'kamrah' })).toBe('Search “kamrah” — Catalog');
    expect(
      buildCatalogPageTitle({ origin: 'Middle Eastern', price: '₱₱', concentration: 'EDP' }),
    ).toBe('Middle Eastern · EDP · ₱₱ — Catalog');

    expect(buildCatalogMetaDescription({ q: 'aventis' })).toContain('aventis');
    expect(buildCatalogMetaDescription({ origin: 'Filipino Artisan' })).toContain(
      'Filipino Artisan',
    );
    expect(buildCatalogMetaDescription({}).length).toBeLessThanOrEqual(155);
  });

  it('covers valid starter seed slugs and practical FragCom PH aliases without hardcoded typos', () => {
    const seedRaw = fs.readFileSync(path.join(REPO_ROOT, 'data', 'prototype-seed.json'), 'utf8');
    const seed = JSON.parse(seedRaw) as {
      fragrances: Array<{ slug: string }>;
    };
    const validSlugs = new Set(seed.fragrances.map((f) => f.slug));

    for (const [slug, aliases] of Object.entries(STARTER_FRAGRANCE_ALIASES)) {
      expect(validSlugs.has(slug), `unknown slug in aliases map: ${slug}`).toBe(true);
      expect(aliases.length).toBeGreaterThan(0);
      const lowered = aliases.map((a) => a.toLowerCase());
      expect(lowered).not.toContain('kamrah');
      expect(lowered).not.toContain('aventis');
    }

    const allAliases = Object.values(STARTER_FRAGRANCE_ALIASES).flat();
    for (const required of ['CDNIM', 'BR540', 'SNOI', 'BDC']) {
      expect(allAliases).toContain(required);
    }
  });
});
