/**
 * Centralized brand configuration & canonical Halimuyak public vocabulary (#73).
 */
export const BRAND = {
  name: 'Halimuyak',
  shortName: 'Halimuyak',
  regionLabel: 'PH',
  tagline: 'Fragrances rated for Philippine weather.',
  description:
    'A Philippines-first fragrance catalog, personal Collection showcase, and community Ask & Guide platform built for tropical weather.',
  vocab: {
    ask: 'Ask',
    guide: 'Guide',
    guideTools: {
      findMatch: 'Find a Match',
      collectionCheck: 'Collection Check',
      wearToday: 'Wear Today',
    },
    collection: 'Collection',
    house: 'House',
    inspiredBy: 'Inspired-by / Alternatives',
    bestFor: 'Best for',
    weather: 'Weather',
    plans: 'Plans',
  },
} as const;
