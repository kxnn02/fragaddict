import { describe, expect, it } from 'vitest';
import type { HouseOriginTier, ImageFraming, WearContext } from '@/domain/catalog';
import {
  OG_CARD_HEIGHT,
  OG_CARD_WIDTH,
  buildCollectorOgImagePath,
  buildPublicShelfHref,
  computeOwnedShelfBreakdown,
  countShelfEntriesByStatus,
  formatCollectorHandle,
  formatOgBottleFormatSummary,
  isValidCollectorHandle,
  normalizeCollectorHandle,
  parseBottleFormatFilter,
  parseShelfStatus,
  parseShelfViewMode,
  parseWallClimateFilter,
  resolveSiteOriginFromHeaders,
  selectOgShowcaseEntries,
  truncateOgLabel,
  type BottleFormat,
  type PublicShelfEntry,
  type ShelfStatus,
} from '@/domain/shelf';

function makeEntry(overrides: {
  id: string;
  slug: string;
  name: string;
  houseId: string;
  houseSlug: string;
  houseName: string;
  originTier: HouseOriginTier;
  status: ShelfStatus;
  bottleFormat: BottleFormat;
  accords: string[];
  inferredWearContexts: WearContext[];
  isSignatureTray?: boolean;
  imageUrl?: string | null;
  imageFraming?: ImageFraming;
}): PublicShelfEntry {
  return {
    id: overrides.id,
    status: overrides.status,
    bottleFormat: overrides.bottleFormat,
    personalRating: 5,
    displayOrder: 0,
    isSignatureTray: overrides.isSignatureTray ?? false,
    pairedShelfSlugs: [],
    fragrance: {
      id: `frag-${overrides.id}`,
      slug: overrides.slug,
      name: overrides.name,
      concentration: 'EDP',
      launchYear: 2024,
      priceTier: '₱₱',
      accords: overrides.accords,
      notes: { top: ['Bergamot'], heart: ['Sage'], base: ['Musk'] },
      description: 'Public editorial catalog description.',
      imageUrl: overrides.imageUrl ?? null,
      imageFraming: overrides.imageFraming ?? 'typographic',
      imageWidePad: false,
      imageSoftBg: false,
      inferredWearContexts: overrides.inferredWearContexts,
      house: {
        id: overrides.houseId,
        slug: overrides.houseSlug,
        name: overrides.houseName,
        originTier: overrides.originTier,
      },
    },
  };
}

describe('Collector handle normalization & URL parsing', () => {
  it('normalizes handles without @ and lowercases them', () => {
    expect(normalizeCollectorHandle('  @MikoScent  ')).toBe('mikoscent');
    expect(normalizeCollectorHandle('@@@Claire.Sniffs')).toBe('claire.sniffs');
    expect(formatCollectorHandle('@MikoScent')).toBe('@mikoscent');
  });

  it('validates allowed handle formats and rejects invalid ones', () => {
    expect(isValidCollectorHandle('@mikoscent')).toBe(true);
    expect(isValidCollectorHandle('jelo.fragcom')).toBe(true);
    expect(isValidCollectorHandle('ph_scent-01')).toBe(true);
    expect(isValidCollectorHandle('a')).toBe(false);
    expect(isValidCollectorHandle('')).toBe(false);
    expect(isValidCollectorHandle('-badstart')).toBe(false);
    expect(isValidCollectorHandle('bad space')).toBe(false);
    expect(isValidCollectorHandle('bad/path')).toBe(false);
  });

  it('parses status, bottle format, mode, and climate query parameters safely', () => {
    expect(parseShelfStatus('wishlist')).toBe('Wishlist');
    expect(parseShelfStatus('TRIED')).toBe('Tried');
    expect(parseShelfStatus('unknown')).toBe('Owned');

    expect(parseBottleFormatFilter('decant')).toBe('Decant');
    expect(parseBottleFormatFilter('Full Bottle')).toBe('Full Bottle');
    expect(parseBottleFormatFilter('sample')).toBe('Sample');
    expect(parseBottleFormatFilter('vial')).toBe('All');

    expect(parseShelfViewMode('tray')).toBe('tray');
    expect(parseShelfViewMode('SPOTLIGHT')).toBe('spotlight');
    expect(parseShelfViewMode('grid')).toBe('wall');

    expect(parseWallClimateFilter('night')).toBe('Date & Night');
    expect(parseWallClimateFilter('Date & Night')).toBe('Date & Night');
    expect(parseWallClimateFilter('Night Out / Date')).toBe('Date & Night');
    expect(parseWallClimateFilter('heat')).toBe('Hot & Humid');
    expect(parseWallClimateFilter('Hot & Humid')).toBe('Hot & Humid');
    expect(parseWallClimateFilter('office')).toBe('Office & Aircon');
    expect(parseWallClimateFilter('rain')).toBe('Rainy Days');
    expect(parseWallClimateFilter('everyday')).toBe('Everyday');
    expect(parseWallClimateFilter('bogus')).toBe('All');
  });

  it('builds canonical /@[handle] hrefs omitting default params', () => {
    expect(buildPublicShelfHref('@MikoScent', { mode: 'wall', tab: 'Owned', format: 'All', climate: 'All' })).toBe(
      '/@mikoscent',
    );
    expect(
      buildPublicShelfHref('jelo.fragcom', {
        mode: 'wall',
        climate: 'Date & Night',
      }),
    ).toBe('/@jelo.fragcom?climate=night');
    expect(
      buildPublicShelfHref('mikoscent', {
        mode: 'spotlight',
        tab: 'Wishlist',
        format: 'Decant',
        entry: 'parfums-de-marly-althair',
      }),
    ).toBe('/@mikoscent?mode=spotlight&tab=Wishlist&format=Decant&entry=parfums-de-marly-althair');
  });
});

describe('Deterministic Owned Shelf breakdown', () => {
  it('computes dominant accords, Wear Context coverage/gaps, format mix, and House distribution strictly from Owned entries', () => {
    const entries: PublicShelfEntry[] = [
      makeEntry({
        id: '1',
        slug: 'frag-1',
        name: 'One',
        houseId: 'h-armaf',
        houseSlug: 'armaf',
        houseName: 'Armaf',
        originTier: 'Middle Eastern',
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        accords: ['Citrus', 'Smoky', 'Fruity', 'Leather'],
        inferredWearContexts: ['Hot & Humid', 'Office & Aircon'],
      }),
      makeEntry({
        id: '2',
        slug: 'frag-2',
        name: 'Two',
        houseId: 'h-armaf',
        houseSlug: 'armaf',
        houseName: 'Armaf',
        originTier: 'Middle Eastern',
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        accords: ['Smoky', 'Amber', 'Woody'],
        inferredWearContexts: ['Office & Aircon', 'Date & Night'],
      }),
      makeEntry({
        id: '3',
        slug: 'frag-3',
        name: 'Three',
        houseId: 'h-wren',
        houseSlug: 'wren-atelier',
        houseName: 'Wren Atelier',
        originTier: 'Filipino Artisan',
        status: 'Owned',
        bottleFormat: 'Decant',
        accords: ['Smoky', 'Gourmand', 'Sweet'],
        inferredWearContexts: ['Office & Aircon', 'Date & Night'],
      }),
      makeEntry({
        id: '4',
        slug: 'frag-4',
        name: 'Four',
        houseId: 'h-simoy',
        houseSlug: 'simoy-ng-haraya',
        houseName: 'Simoy ng Haraya',
        originTier: 'Filipino Artisan',
        status: 'Owned',
        bottleFormat: 'Sample',
        accords: ['Green', 'Ozonic', 'Smoky'],
        inferredWearContexts: ['Hot & Humid'],
      }),
      // Non-Owned entries must NOT affect the Owned breakdown
      makeEntry({
        id: '5',
        slug: 'frag-5',
        name: 'Wish Rain',
        houseId: 'h-wish',
        houseSlug: 'wish-house',
        houseName: 'Wish House',
        originTier: 'Global Niche',
        status: 'Wishlist',
        bottleFormat: 'Full Bottle',
        accords: ['Vanilla', 'Tobacco', 'Oud'],
        inferredWearContexts: ['Rainy Days', 'Everyday'],
      }),
      makeEntry({
        id: '6',
        slug: 'frag-6',
        name: 'Tried Daily',
        houseId: 'h-tried',
        houseSlug: 'tried-house',
        houseName: 'Tried House',
        originTier: 'Global Designer',
        status: 'Tried',
        bottleFormat: 'Sample',
        accords: ['Aquatic', 'Fresh', 'Musky'],
        inferredWearContexts: ['Everyday'],
      }),
    ];

    expect(countShelfEntriesByStatus(entries)).toEqual({
      Owned: 4,
      Wishlist: 1,
      Tried: 1,
    });

    const breakdown = computeOwnedShelfBreakdown(entries);

    expect(breakdown.totalOwned).toBe(4);
    expect(breakdown.formatCounts).toEqual({
      'Full Bottle': 2,
      Decant: 1,
      Sample: 1,
    });
    expect(breakdown.formatMix).toEqual([
      { format: 'Full Bottle', count: 2, sharePct: 50 },
      { format: 'Decant', count: 1, sharePct: 25 },
      { format: 'Sample', count: 1, sharePct: 25 },
    ]);

    // Dominant accords consider only top 3 accords per Owned bottle (ignores Wishlist/Tried & 4th accord 'Leather')
    expect(breakdown.dominantAccords[0]).toEqual({
      accord: 'Smoky',
      count: 4,
      sharePct: 100,
      color: '#554E48',
    });
    expect(breakdown.dominantAccords.some((a) => a.accord === 'Leather')).toBe(false);
    expect(breakdown.dominantAccords.some((a) => a.accord === 'Vanilla')).toBe(false);

    // Explicit Wear Context gaps ignore Wishlist/Tried
    expect(breakdown.wearContextGaps).toEqual(['Rainy Days', 'Everyday']);
    expect(breakdown.lightestWearContext).toBe('Rainy Days');
    expect(breakdown.wearContextCoverage).toEqual([
      { context: 'Hot & Humid', count: 2, sharePct: 50, isGap: false },
      { context: 'Office & Aircon', count: 3, sharePct: 75, isGap: false },
      { context: 'Rainy Days', count: 0, sharePct: 0, isGap: true },
      { context: 'Date & Night', count: 2, sharePct: 50, isGap: false },
      { context: 'Everyday', count: 0, sharePct: 0, isGap: true },
    ]);

    // House distribution sorted count desc then name asc
    expect(breakdown.houseDistribution).toEqual([
      {
        houseId: 'h-armaf',
        houseSlug: 'armaf',
        houseName: 'Armaf',
        originTier: 'Middle Eastern',
        count: 2,
        sharePct: 50,
      },
      {
        houseId: 'h-simoy',
        houseSlug: 'simoy-ng-haraya',
        houseName: 'Simoy ng Haraya',
        originTier: 'Filipino Artisan',
        count: 1,
        sharePct: 25,
      },
      {
        houseId: 'h-wren',
        houseSlug: 'wren-atelier',
        houseName: 'Wren Atelier',
        originTier: 'Filipino Artisan',
        count: 1,
        sharePct: 25,
      },
    ]);

    expect(breakdown.originTierDistribution).toEqual([
      { originTier: 'Filipino Artisan', count: 2, sharePct: 50 },
      { originTier: 'Middle Eastern', count: 2, sharePct: 50 },
    ]);
  });

  it('handles empty Owned shelves without dividing by zero and reports all 5 contexts as gaps', () => {
    const breakdown = computeOwnedShelfBreakdown([]);

    expect(breakdown.totalOwned).toBe(0);
    expect(breakdown.dominantAccords).toEqual([]);
    expect(breakdown.houseDistribution).toEqual([]);
    expect(breakdown.originTierDistribution).toEqual([]);
    expect(breakdown.lightestWearContext).toBeNull();
    expect(breakdown.wearContextGaps).toHaveLength(5);
    expect(breakdown.formatCounts).toEqual({
      'Full Bottle': 0,
      Decant: 0,
      Sample: 0,
    });
    expect(breakdown.formatMix.every((item) => item.sharePct === 0)).toBe(true);
  });

  it('reports zero gaps and identifies the lightest context when all 5 contexts are covered', () => {
    const entries: PublicShelfEntry[] = [
      makeEntry({
        id: '1',
        slug: 'a',
        name: 'All-Rounder',
        houseId: 'h-1',
        houseSlug: 'house-one',
        houseName: 'House One',
        originTier: 'Filipino Artisan',
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        accords: ['Citrus', 'Woody'],
        inferredWearContexts: [
          'Hot & Humid',
          'Office & Aircon',
          'Rainy Days',
          'Date & Night',
          'Everyday',
        ],
      }),
      makeEntry({
        id: '2',
        slug: 'b',
        name: 'Daily Fresh',
        houseId: 'h-1',
        houseSlug: 'house-one',
        houseName: 'House One',
        originTier: 'Filipino Artisan',
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        accords: ['Marine'],
        inferredWearContexts: ['Hot & Humid', 'Office & Aircon', 'Everyday'],
      }),
    ];

    const breakdown = computeOwnedShelfBreakdown(entries);
    expect(breakdown.wearContextGaps).toEqual([]);
    expect(breakdown.lightestWearContext).toBe('Rainy Days');
  });
});

describe('Shelf Open Graph card helpers', () => {
  const baseMeta = {
    houseId: 'h-1',
    houseSlug: 'house-one',
    houseName: 'House One',
    originTier: 'Filipino Artisan' as const,
    accords: ['Citrus', 'Woody'],
    inferredWearContexts: ['Hot & Humid'] as WearContext[],
  };

  it('exports exact 1200x630 dimensions and builds canonical /@[handle] OG image paths', () => {
    expect(OG_CARD_WIDTH).toBe(1200);
    expect(OG_CARD_HEIGHT).toBe(630);
    expect(buildCollectorOgImagePath('@MikoScent')).toBe('/@mikoscent/opengraph-image');
    expect(buildCollectorOgImagePath('jelo.fragcom')).toBe('/@jelo.fragcom/opengraph-image');
  });

  it('promotes unrepresented Decant and Sample into trailing typographic Full Bottle slots without displacing slot 0 or photos', () => {
    const entries: PublicShelfEntry[] = [
      makeEntry({
        ...baseMeta,
        id: 'slot-0',
        slug: 'chanel',
        name: 'Bleu de Chanel',
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        isSignatureTray: true,
        imageUrl: null,
        imageFraming: 'typographic',
      }),
      makeEntry({
        ...baseMeta,
        id: 'slot-1',
        slug: 'armaf',
        name: 'Club de Nuit',
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        isSignatureTray: true,
        imageUrl: '/bottles/armaf-club-de-nuit-intense-man-edt.png',
        imageFraming: 'png',
      }),
      makeEntry({
        ...baseMeta,
        id: 'slot-2',
        slug: 'debonair',
        name: 'Debonair',
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        isSignatureTray: true,
        imageUrl: null,
        imageFraming: 'typographic',
      }),
      makeEntry({
        ...baseMeta,
        id: 'slot-3',
        slug: 'hawas',
        name: 'Hawas',
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        isSignatureTray: true,
        imageUrl: null,
        imageFraming: 'typographic',
      }),
      makeEntry({
        ...baseMeta,
        id: 'decant-1',
        slug: 'aventus',
        name: 'Aventus',
        status: 'Owned',
        bottleFormat: 'Decant',
      }),
      makeEntry({
        ...baseMeta,
        id: 'sample-1',
        slug: 'smoky-gourmand',
        name: 'Smoky Gourmand',
        status: 'Owned',
        bottleFormat: 'Sample',
      }),
    ];

    const showcase = selectOgShowcaseEntries(entries, 4);
    expect(showcase.map((item) => item.fragrance.slug)).toEqual([
      'chanel',
      'armaf',
      'smoky-gourmand',
      'aventus',
    ]);
  });

  it('keeps all 4 signature entries when Owned has only Full Bottles, and handles small/empty Shelves', () => {
    const fullOnly: PublicShelfEntry[] = [
      makeEntry({
        ...baseMeta,
        id: '1',
        slug: 'khamrah',
        name: 'Khamrah',
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        isSignatureTray: true,
        imageUrl: '/bottles/lattafa-khamrah.png',
        imageFraming: 'png',
      }),
      makeEntry({
        ...baseMeta,
        id: '2',
        slug: 'liquid-brun',
        name: 'Liquid Brun',
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        isSignatureTray: true,
        imageUrl: '/bottles/french-avenue-liquid-brun.png',
        imageFraming: 'png',
      }),
      makeEntry({
        ...baseMeta,
        id: '3',
        slug: 'snoi',
        name: 'SNOI',
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        isSignatureTray: true,
        imageUrl: '/bottles/afnan-supremacy-not-only-intense.png',
        imageFraming: 'png',
      }),
      makeEntry({
        ...baseMeta,
        id: '4',
        slug: 'yosi-break',
        name: 'Yosi Break',
        status: 'Owned',
        bottleFormat: 'Full Bottle',
        isSignatureTray: true,
        imageUrl: null,
        imageFraming: 'typographic',
      }),
      makeEntry({
        ...baseMeta,
        id: '5',
        slug: 'extra',
        name: 'Extra',
        status: 'Owned',
        bottleFormat: 'Full Bottle',
      }),
    ];

    expect(selectOgShowcaseEntries(fullOnly, 4).map((e) => e.fragrance.slug)).toEqual([
      'khamrah',
      'liquid-brun',
      'snoi',
      'yosi-break',
    ]);

    const shortList = fullOnly.slice(0, 2);
    expect(selectOgShowcaseEntries(shortList, 4)).toHaveLength(2);

    const wishlistFallback = [
      makeEntry({
        ...baseMeta,
        id: 'w-1',
        slug: 'wish',
        name: 'Wishlist Pick',
        status: 'Wishlist',
        bottleFormat: 'Full Bottle',
      }),
    ];
    expect(selectOgShowcaseEntries(wishlistFallback, 4).map((e) => e.fragrance.slug)).toEqual([
      'wish',
    ]);

    expect(selectOgShowcaseEntries([], 4)).toEqual([]);
  });

  it('formats Bottle Format summaries cleanly for mixed, single, and empty counts', () => {
    expect(
      formatOgBottleFormatSummary({ 'Full Bottle': 4, Decant: 1, Sample: 1 }),
    ).toBe('4 Full Bottle · 1 Decant · 1 Sample');
    expect(
      formatOgBottleFormatSummary({ 'Full Bottle': 7, Decant: 0, Sample: 0 }),
    ).toBe('7 Full Bottle');
    expect(
      formatOgBottleFormatSummary({ 'Full Bottle': 0, Decant: 0, Sample: 0 }),
    ).toBe('No bottles yet');
  });

  it('truncates long labels cleanly on word boundaries when past threshold', () => {
    expect(truncateOgLabel('Short', 10)).toBe('Short');
    expect(truncateOgLabel('ExactTenCh', 10)).toBe('ExactTenCh');
    expect(truncateOgLabel('  Club   de   Nuit  Intense  Man  ', 18)).toBe('Club de Nuit…');
    expect(truncateOgLabel('Supercalifragilistic', 10)).toBe('Supercali…');
  });

  it('resolves site origin from configured URL, forwarded headers, host header, or fallback port', () => {
    expect(
      resolveSiteOriginFromHeaders(
        new Headers({ host: '127.0.0.1:3100' }),
        'https://fragaddict.ph/shelf',
        '3100',
      ),
    ).toBe('https://fragaddict.ph');

    expect(
      resolveSiteOriginFromHeaders(
        new Headers({
          'x-forwarded-proto': 'https',
          'x-forwarded-host': 'preview.fragaddict.ph, proxy.internal',
          host: '127.0.0.1:3000',
        }),
        '',
      ),
    ).toBe('https://preview.fragaddict.ph');

    expect(
      resolveSiteOriginFromHeaders(new Headers({ host: '127.0.0.1:3100' })),
    ).toBe('http://127.0.0.1:3100');

    expect(
      resolveSiteOriginFromHeaders(new Headers({ host: 'fragaddict.ph' })),
    ).toBe('https://fragaddict.ph');

    expect(resolveSiteOriginFromHeaders(new Headers(), 'not-a-url', '3101')).toBe(
      'http://localhost:3101',
    );
  });
});
