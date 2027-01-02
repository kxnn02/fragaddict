import { describe, expect, it } from 'vitest';
import {
  DISCOVER_SEARCH_PLACEHOLDER,
  FILIPINO_SPOTLIGHT_PRIORITY_SLUGS,
  buildDiscoverFilterHref,
  selectFilipinoSpotlightHouses,
  selectPopularAlternatives,
  toggleWearContextFilter,
} from '@/domain/discover';
import type { HouseOriginTier } from '@/domain/catalog';

describe('Discover editorial domain helpers (#75)', () => {
  it('exposes the concrete PH search placeholder', () => {
    expect(DISCOVER_SEARCH_PLACEHOLDER).toBe(
      'Try "Aventus", "BR540", "Lattafa", or "Symmetry Lab"…',
    );
  });

  it('prioritizes curated Filipino houses and excludes non-Filipino or empty houses', () => {
    const candidates: Array<{
      slug: string;
      name: string;
      originTier: HouseOriginTier;
      fragranceCount: number;
    }> = [
      { slug: 'lattafa', name: 'Lattafa', originTier: 'Middle Eastern', fragranceCount: 5 },
      {
        slug: 'parfums-astraux',
        name: 'Parfums Astraux',
        originTier: 'Filipino Artisan',
        fragranceCount: 3,
      },
      {
        slug: 'simoy-ng-haraya',
        name: 'Simoy ng Haraya',
        originTier: 'Filipino Artisan',
        fragranceCount: 1,
      },
      {
        slug: 'symmetry-lab',
        name: 'Symmetry Lab',
        originTier: 'Filipino Inspired-By',
        fragranceCount: 2,
      },
      {
        slug: 'wren-atelier',
        name: 'Wren Atelier',
        originTier: 'Filipino Artisan',
        fragranceCount: 1,
      },
      {
        slug: 'empty-local',
        name: 'Empty Local',
        originTier: 'Filipino Artisan',
        fragranceCount: 0,
      },
    ];

    const selected = selectFilipinoSpotlightHouses(candidates, 3);
    expect(selected.map((h) => h.slug)).toEqual(FILIPINO_SPOTLIGHT_PRIORITY_SLUGS);
  });

  it('fills remaining spotlight slots with highest-count Filipino houses when priority houses are absent', () => {
    const candidates: Array<{
      slug: string;
      name: string;
      originTier: HouseOriginTier;
      fragranceCount: number;
    }> = [
      {
        slug: 'scent-therapy-ph',
        name: 'Scent Therapy PH',
        originTier: 'Filipino Inspired-By',
        fragranceCount: 2,
      },
      {
        slug: 'labondance',
        name: "L'Abondance",
        originTier: 'Filipino Artisan',
        fragranceCount: 4,
      },
      {
        slug: 'wren-atelier',
        name: 'Wren Atelier',
        originTier: 'Filipino Artisan',
        fragranceCount: 1,
      },
      {
        slug: 'father-and-son',
        name: 'Father & Son',
        originTier: 'Filipino Inspired-By',
        fragranceCount: 2,
      },
    ];

    const selected = selectFilipinoSpotlightHouses(candidates, 3);
    expect(selected.map((h) => h.slug)).toEqual([
      'wren-atelier',
      'labondance',
      'father-and-son',
    ]);
  });

  it('sorts popular alternatives by rating count, closeness score, and name', () => {
    const candidates = [
      { id: '1', inspiredName: 'Debonair', closenessScore: 84, ratingCount: 42 },
      { id: '2', inspiredName: 'Liquid Brun', closenessScore: 93, ratingCount: 115 },
      { id: '3', inspiredName: 'Club de Nuit Intense Man', closenessScore: 88, ratingCount: 168 },
      { id: '4', inspiredName: 'Ecstatic Rouge', closenessScore: 86, ratingCount: 79 },
      { id: '5', inspiredName: 'Woody Sage', closenessScore: 89, ratingCount: 64 },
      { id: '6', inspiredName: 'Unrated Alt', closenessScore: null, ratingCount: 0 },
    ];

    const selected = selectPopularAlternatives(candidates, 4);
    expect(selected.map((item) => item.id)).toEqual(['3', '2', '4', '5']);
  });

  it('toggles Best for chips on and off cleanly', () => {
    expect(toggleWearContextFilter('', 'Hot & Humid')).toBe('Hot & Humid');
    expect(toggleWearContextFilter('Hot & Humid', 'Hot & Humid')).toBe('');
    expect(toggleWearContextFilter('Hot & Humid', 'Office & Aircon')).toBe('Office & Aircon');
  });

  it('builds clean Discover filter URLs omitting empty or All values', () => {
    expect(buildDiscoverFilterHref({})).toBe('/');
    expect(buildDiscoverFilterHref({ wear: 'All', q: '   ' })).toBe('/');
    expect(buildDiscoverFilterHref({ wear: 'Hot & Humid' })).toBe('/?wear=Hot+%26+Humid');
    expect(buildDiscoverFilterHref({ wear: 'Rainy Days', q: 'Ulan' })).toBe(
      '/?q=Ulan&wear=Rainy+Days',
    );
  });
});
