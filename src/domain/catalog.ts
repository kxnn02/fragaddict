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

export const PRICE_TIER_COMPACT_BANDS: Record<PriceTier, string> = {
  '₱': '<₱1k',
  '₱₱': '₱1k–₱3k',
  '₱₱₱': '₱3k–₱8k',
  '₱₱₱₱': '₱8k+',
};

export const PRICE_TIER_LEGEND_TEXT = PRICE_TIERS.map(
  (tier) => `${tier} ${PRICE_TIER_COMPACT_BANDS[tier]}`,
).join(' · ');

export const DOMAIN_HELP_COPY = {
  concentration: {
    title: 'Concentration',
    body: 'Perfume oil strength from lightest to richest: Body Mist & Cologne (lightest, 1–3h), EDT (crisp projection), EDP (balanced daily wear), Extrait & Perfume Oil (richest, closest to skin).',
  },
  inspiredByVsSimilarity: {
    title: 'Inspired-By Link vs. Similarity Vote',
    body: 'Inspired-By Links mark explicit clones or dupes of a specific original with closeness % and performance comparison. Similarity Votes are non-clone scents that share a similar vibe or accord lane.',
  },
  bottleFormat: {
    title: 'Bottle Format',
    body: 'Full Bottle is a retail flacon, Decant is a hand-poured travel atomizer (typically 5–10ml), and Sample is a 1–2ml discovery vial or card. Each displays as its own physical artifact on your Shelf.',
  },
} as const;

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

export const WEAR_CONTEXT_COLORS: Record<WearContext, string> = {
  'Commute / Heat': 'var(--heat-fill)',
  'Aircon / Office': 'var(--office-fill)',
  'Night Out / Date': 'var(--night-fill)',
  'Rainy / Cool': 'var(--rain-fill)',
  'Casual / Everyday': 'var(--casual-fill)',
};

export const LONGEVITY_STEPS = ['<2h', '2–4h', '4–6h', '6–8h', '8h+'] as const;
export type LongevityBand = (typeof LONGEVITY_STEPS)[number];

export const PROJECTION_STEPS = ['Skin Scent', 'Moderate', 'Strong', 'Beast Mode'] as const;
export type ProjectionBand = (typeof PROJECTION_STEPS)[number];

export const PERFORMANCE_VS_ORIGINAL_OPTIONS = [
  'Weaker',
  'Comparable',
  'Slightly Stronger',
  'Stronger',
] as const;
export type PerformanceVsOriginal = (typeof PERFORMANCE_VS_ORIGINAL_OPTIONS)[number];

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

export function getAccordBarWidth(index: number): number {
  return Math.max(36, 94 - Math.max(0, index) * 14);
}

export function formatPriceTierRange(
  tiers: readonly (PriceTier | null | undefined)[],
): string {
  if (tiers.length === 0) return '—';
  let minIdx = PRICE_TIERS.length - 1;
  let maxIdx = 0;

  for (const tier of tiers) {
    if (!tier) continue;
    const idx = PRICE_TIERS.indexOf(tier);
    if (idx === -1) continue;
    if (idx < minIdx) minIdx = idx;
    if (idx > maxIdx) maxIdx = idx;
  }

  if (minIdx > maxIdx) return '—';
  const minTier = PRICE_TIERS[minIdx];
  const maxTier = PRICE_TIERS[maxIdx];
  return minTier === maxTier ? minTier : `${minTier}–${maxTier}`;
}

export function canonicalizeUuidPair(idA: string, idB: string): [string, string] {
  if (idA === idB) {
    throw new Error(`Cannot create a self-referential fragrance pair for id "${idA}".`);
  }
  return idA < idB ? [idA, idB] : [idB, idA];
}

export type ReferenceLink = {
  href: string;
  label: string;
};

const EMBEDDED_URL_PATTERN = /https?:\/\/[^\s,);]+/gi;
const OFFICIAL_URL_WRAPPER_PATTERN = /^official\s+(?:website|storefront|site|link)s?:\s*/i;

function normalizeHttpUrl(raw: string): URL | null {
  const cleaned = raw.trim().replace(/[).,;]+$/, '');
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function normalizedUrlKey(url: URL): string {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const port = url.port ? `:${url.port}` : '';
  const path = url.pathname.replace(/\/+$/, '');
  return `${url.protocol}//${host}${port}${path}${url.search}`;
}

function formatLinkLabel(url: URL, includePath: boolean): string {
  const host = url.hostname.replace(/^www\./i, '');
  if (!includePath) return host;
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length === 0) return host;
  const tail = segments[segments.length - 1];
  const shortTail = tail.length > 26 ? `${tail.slice(0, 25)}…` : tail;
  return `${host}/${shortTail}`;
}

export function extractReferenceLinks(
  sources: readonly string[],
  whereToSniff?: readonly string[] | string | null,
): { sniffSpots: string[]; links: ReferenceLink[] } {
  const seenKeys = new Set<string>();
  const uniqueUrls: URL[] = [];

  const registerUrl = (raw: string): boolean => {
    const parsed = normalizeHttpUrl(raw);
    if (!parsed) return false;
    const key = normalizedUrlKey(parsed);
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      uniqueUrls.push(parsed);
    }
    return true;
  };

  for (const source of sources) {
    registerUrl(source);
  }

  const rawEntries = Array.isArray(whereToSniff)
    ? whereToSniff
    : typeof whereToSniff === 'string' && whereToSniff.trim()
      ? [whereToSniff]
      : [];

  const sniffSpots: string[] = [];

  for (const entry of rawEntries) {
    const trimmed = entry.trim();
    if (!trimmed) continue;

    const matches = trimmed.match(EMBEDDED_URL_PATTERN) ?? [];
    let hasValidUrl = false;
    for (const match of matches) {
      if (registerUrl(match)) {
        hasValidUrl = true;
      }
    }

    if (hasValidUrl) {
      const stripped = trimmed
        .replace(OFFICIAL_URL_WRAPPER_PATTERN, '')
        .replace(EMBEDDED_URL_PATTERN, '')
        .replace(/[\s/|,;.-]+/g, '')
        .trim();
      if (!stripped) {
        continue;
      }
    }

    sniffSpots.push(trimmed);
  }

  const hostCounts = new Map<string, number>();
  for (const url of uniqueUrls) {
    const host = url.hostname.replace(/^www\./i, '');
    hostCounts.set(host, (hostCounts.get(host) ?? 0) + 1);
  }

  const links: ReferenceLink[] = uniqueUrls.map((url) => {
    const host = url.hostname.replace(/^www\./i, '');
    const needsPath = (hostCounts.get(host) ?? 0) > 1;
    return {
      href: url.toString(),
      label: formatLinkLabel(url, needsPath),
    };
  });

  return { sniffSpots, links };
}

export function truncateMetaDescription(text: string, maxLength = 155): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) return normalized;
  const budget = Math.max(1, maxLength - 1);
  const sliced = normalized.slice(0, budget);
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = lastSpace > Math.floor(budget * 0.5) ? sliced.slice(0, lastSpace) : sliced;
  return `${trimmed.replace(/[,:;.\s-]+$/, '')}…`;
}
