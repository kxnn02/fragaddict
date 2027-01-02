import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONCENTRATIONS } from '@/domain/catalog';
import {
  CATALOG_PAGE_SIZE,
  CATALOG_SEARCH_MAX_QUERY_LENGTH,
  DISCOVER_CURATED_LIMIT,
  STARTER_FRAGRANCE_ALIASES,
  buildCatalogHref,
  buildCatalogMetaDescription,
  buildCatalogPageTitle,
  computeCatalogPagination,
  countActiveCatalogFilters,
  escapeLikePattern,
  findMatchedAlias,
  formatAliasesText,
  formatDupeFilterLabel,
  getPaginationWindow,
  hasActiveCatalogFilters,
  isValidConcentration,
  normalizeSearchQuery,
  parseCatalogSearchParams,
  parseDupeFilter,
  parsePageParam,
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
      wear: 'Hot & Humid',
      origin: 'Middle Eastern',
      price: '₱₱',
      concentration: 'EDP',
      dupe: 'is_dupe',
    });

    expect(parsed).toEqual({
      q: 'kamrah',
      wear: 'Hot & Humid',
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
        wear: 'Date & Night',
        q: '  aventis  ',
      }),
    ).toBe(
      '/catalog?q=aventis&wear=Date+%26+Night&origin=Global+Niche&price=%E2%82%B1%E2%82%B1%E2%82%B1%E2%82%B1&concentration=Extrait&dupe=has-dupes',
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
    expect(formatDupeFilterLabel('has-dupes')).toBe('Has alternatives');
    expect(formatDupeFilterLabel('is-dupe')).toBe('Inspired by another');
    expect(formatDupeFilterLabel('any')).toBe('Any alternative link');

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

  it('parses and clamps catalog page params cleanly', () => {
    expect(DISCOVER_CURATED_LIMIT).toBe(24);
    expect(CATALOG_PAGE_SIZE).toBeGreaterThanOrEqual(24);
    expect(CATALOG_PAGE_SIZE).toBeLessThanOrEqual(32);

    expect(parsePageParam(undefined)).toBe(1);
    expect(parsePageParam('')).toBe(1);
    expect(parsePageParam('0')).toBe(1);
    expect(parsePageParam('-5')).toBe(1);
    expect(parsePageParam('abc')).toBe(1);
    expect(parsePageParam('2.7')).toBe(1);
    expect(parsePageParam('1')).toBe(1);
    expect(parsePageParam('3')).toBe(3);
    expect(parsePageParam(['4', '9'])).toBe(4);
  });

  it('computes pagination metadata and clamps out-of-range pages', () => {
    expect(computeCatalogPagination(0, 1, 24)).toEqual({
      page: 1,
      pageSize: 24,
      totalItems: 0,
      totalPages: 1,
      startItem: 0,
      endItem: 0,
      hasPrev: false,
      hasNext: false,
    });

    expect(computeCatalogPagination(1041, 1, 24)).toEqual({
      page: 1,
      pageSize: 24,
      totalItems: 1041,
      totalPages: 44,
      startItem: 1,
      endItem: 24,
      hasPrev: false,
      hasNext: true,
    });

    expect(computeCatalogPagination(1041, 999, 24)).toEqual({
      page: 44,
      pageSize: 24,
      totalItems: 1041,
      totalPages: 44,
      startItem: 1033,
      endItem: 1041,
      hasPrev: true,
      hasNext: false,
    });

    expect(computeCatalogPagination(50, -3, 24)).toEqual({
      page: 1,
      pageSize: 24,
      totalItems: 50,
      totalPages: 3,
      startItem: 1,
      endItem: 24,
      hasPrev: false,
      hasNext: true,
    });
  });

  it('builds compact pagination windows with ellipses', () => {
    expect(getPaginationWindow(1, 1)).toEqual([1]);
    expect(getPaginationWindow(2, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(getPaginationWindow(1, 44)).toEqual([1, 2, 'ellipsis', 44]);
    expect(getPaginationWindow(22, 44)).toEqual([1, 'ellipsis', 21, 22, 23, 'ellipsis', 44]);
    expect(getPaginationWindow(44, 44)).toEqual([1, 'ellipsis', 43, 44]);
  });

  it('preserves active filters and page number in buildCatalogHref while omitting page 1', () => {
    expect(buildCatalogHref({ q: 'aventis', origin: 'Middle Eastern' }, { page: 1 })).toBe(
      '/catalog?q=aventis&origin=Middle+Eastern',
    );
    expect(buildCatalogHref({ q: 'aventis', origin: 'Middle Eastern' }, { page: 0 })).toBe(
      '/catalog?q=aventis&origin=Middle+Eastern',
    );
    expect(
      buildCatalogHref(
        {
          q: 'aventis',
          wear: 'Hot & Humid',
          origin: 'Middle Eastern',
          price: '₱₱',
          concentration: 'EDP',
          dupe: 'is-dupe',
        },
        { page: 3 },
      ),
    ).toBe(
      '/catalog?q=aventis&wear=Hot+%26+Humid&origin=Middle+Eastern&price=%E2%82%B1%E2%82%B1&concentration=EDP&dupe=is-dupe&page=3',
    );
    expect(buildCatalogHref({}, { page: 2 })).toBe('/catalog?page=2');
  });
});
