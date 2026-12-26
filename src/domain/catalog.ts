/**
 * Canonical domain vocabulary & constants matching GLOSSARY.md.
 */

export const CONCENTRATIONS = [
  'Extrait',
  'EDP',
  'EDT',
  'Cologne',
  'Perfume Oil',
  'Body Mist',
] as const;
export type Concentration = (typeof CONCENTRATIONS)[number];

export const PRICE_TIERS = ['₱', '₱₱', '₱₱₱', '₱₱₱₱'] as const;
export type PriceTier = (typeof PRICE_TIERS)[number];

export const PRICE_TIER_BANDS: Record<PriceTier, string> = {
  '₱': '< ₱1,000',
  '₱₱': '₱1,000–₱3,000',
  '₱₱₱': '₱3,000–₱8,000',
  '₱₱₱₱': '₱8,000+',
};

export const HOUSE_ORIGIN_TIERS = [
  'Filipino Artisan',
  'Filipino Inspired-By',
  'Middle Eastern',
  'Global Niche',
  'Global Designer',
  'Mass-Market',
] as const;
export type HouseOriginTier = (typeof HOUSE_ORIGIN_TIERS)[number];

export const WEAR_CONTEXTS = [
  'Commute / Heat',
  'Aircon / Office',
  'Night Out / Date',
  'Rainy / Cool',
  'Casual / Everyday',
] as const;
export type WearContext = (typeof WEAR_CONTEXTS)[number];

export const CATALOG_STATUSES = ['published', 'pending', 'rejected', 'merged'] as const;
export type CatalogStatus = (typeof CATALOG_STATUSES)[number];

export const IMAGE_FRAMINGS = ['typographic', 'cutout', 'png', 'cover'] as const;
export type ImageFraming = (typeof IMAGE_FRAMINGS)[number];

export const ACCORD_COLORS: Record<string, string> = {
  Gourmand: '#9B6B43',
  Sweet: '#B67B4E',
  Smoky: '#554E48',
  Woody: '#6B5642',
  Amber: '#A66A2C',
  Spicy: '#8E4A2B',
  'Warm Spicy': '#9A4B2B',
  Citrus: '#B59438',
  Fresh: '#4E7D78',
  'Fresh Spicy': '#587A70',
  Aquatic: '#3B6F82',
  Marine: '#34697B',
  Aromatic: '#466E57',
  Green: '#3F6A4F',
  Fruity: '#A8624B',
  'Tropical Fruity': '#B88336',
  Tropical: '#B07D3B',
  Creamy: '#A69076',
  Coconut: '#9C8A70',
  Floral: '#8F6A7A',
  'White Floral': '#9E8D78',
  Musky: '#7C776F',
  Powdery: '#9C8F82',
  Vanilla: '#B9945B',
  Earthy: '#645A4D',
  Mossy: '#4A614A',
  Tobacco: '#6A4430',
  Oud: '#4E3B31',
  Leather: '#594235',
  Balsamic: '#7C513A',
  Ozonic: '#5B7F8A',
  Petrichor: '#4E6B6B',
  Salty: '#6F868C',
  Resinous: '#8A562C',
  Caramel: '#A56A33',
  Nutty: '#8B6B4A',
  Chocolate: '#54382A',
  Almond: '#9A7D62',
  Metallic: '#6E7378',
};

export function getAccordColor(accord: string): string {
  return ACCORD_COLORS[accord] ?? '#7A756D';
}

/**
 * Editorial interleaving order on Discover so photographed bottles and
 * typographic specimen fallback cards alternate evenly across 2-col and 4-col rows.
 */
export const DISCOVER_FEATURED_ORDER: readonly string[] = [
  'wren-atelier-smoky-gourmand',
  'symmetry-lab-ecstatic-rouge',
  'simoy-ng-haraya-ulan',
  'lattafa-khamrah',
  'scent-therapy-woody-sage',
  'parfums-astraux-yosi-break',
  'mfk-baccarat-rouge-540-extrait',
  'armaf-club-de-nuit-intense-man-edt',
  'creed-aventus',
  'father-and-son-debonair',
  'french-avenue-liquid-brun',
  'jo-malone-wood-sage-sea-salt',
  'parfums-de-marly-althair',
  'labondance-creme-de-coco',
  'afnan-supremacy-not-only-intense',
  'versace-dylan-blue-pour-homme',
  'sol-de-janeiro-cheirosa-62',
  'chanel-bleu-de-chanel-edp',
  'rasasi-hawas-for-him',
  'al-rehab-choco-musk-oil',
];

const HEAT_ACCORDS = new Set([
  'Aquatic',
  'Marine',
  'Salty',
  'Citrus',
  'Ozonic',
  'Fresh',
  'Green',
  'Petrichor',
]);

const OFFICE_ACCORDS = new Set([
  'Aromatic',
  'Citrus',
  'Woody',
  'Musky',
  'Salty',
  'Marine',
  'Powdery',
  'Fresh Spicy',
  'Green',
]);

const NIGHT_ACCORDS = new Set([
  'Amber',
  'Vanilla',
  'Tobacco',
  'Oud',
  'Smoky',
  'Leather',
  'Warm Spicy',
  'Gourmand',
  'Chocolate',
  'Caramel',
  'Almond',
]);

const RAIN_ACCORDS = new Set([
  'Ozonic',
  'Petrichor',
  'Earthy',
  'Mossy',
  'Vanilla',
  'Gourmand',
  'Tobacco',
  'Warm Spicy',
  'Chocolate',
  'Caramel',
  'Nutty',
  'Smoky',
  'Coconut',
  'Creamy',
]);

const CASUAL_ACCORDS = new Set([
  'Fruity',
  'Citrus',
  'Musky',
  'Fresh',
  'Aromatic',
  'Tropical',
  'Tropical Fruity',
  'Creamy',
  'Coconut',
  'Nutty',
  'Floral',
  'Marine',
  'Salty',
]);

/**
 * Deterministic profile-based Wear Context preset filter used on Discover
 * before live community Reviews (#22) supply consensus counts.
 */
export function inferWearContextsFromProfile(
  accords: readonly string[],
  concentration: string,
): WearContext[] {
  const matched = new Set<WearContext>();

  for (const accord of accords) {
    if (HEAT_ACCORDS.has(accord)) matched.add('Commute / Heat');
    if (OFFICE_ACCORDS.has(accord)) matched.add('Aircon / Office');
    if (NIGHT_ACCORDS.has(accord)) matched.add('Night Out / Date');
    if (RAIN_ACCORDS.has(accord)) matched.add('Rainy / Cool');
    if (CASUAL_ACCORDS.has(accord)) matched.add('Casual / Everyday');
  }

  if (concentration === 'Cologne' || concentration === 'Body Mist') {
    matched.add('Commute / Heat');
    matched.add('Casual / Everyday');
  }

  if (concentration === 'Perfume Oil') {
    matched.add('Rainy / Cool');
  }

  if (matched.size === 0) {
    matched.add('Casual / Everyday');
  }

  return WEAR_CONTEXTS.filter((ctx) => matched.has(ctx));
}

export type FragranceNotes = {
  top: string[];
  heart: string[];
  base: string[];
};

export function getFlatTopNotes(notes: FragranceNotes, limit = 3): string[] {
  return [...notes.top, ...notes.heart, ...notes.base].slice(0, limit);
}

export function isValidOriginFilter(value: string | undefined): value is HouseOriginTier | 'Global' {
  if (!value) return false;
  return (
    value === 'Global' ||
    (HOUSE_ORIGIN_TIERS as readonly string[]).includes(value)
  );
}

export function isValidPriceTier(value: string | undefined): value is PriceTier {
  return Boolean(value && (PRICE_TIERS as readonly string[]).includes(value));
}

export function isValidWearContext(value: string | undefined): value is WearContext {
  return Boolean(value && (WEAR_CONTEXTS as readonly string[]).includes(value));
}
