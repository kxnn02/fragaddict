import { BRAND } from '@/config/brand';
import {
  CONCENTRATIONS,
  isValidOriginFilter,
  isValidPriceTier,
  isValidWearContext,
  truncateMetaDescription,
  type Concentration,
  type HouseOriginTier,
  type PriceTier,
  type WearContext,
} from '@/domain/catalog';

export const CATALOG_SEARCH_MAX_QUERY_LENGTH = 100;
export const CATALOG_SEARCH_PLACEHOLDER =
  'Try "Aventus", "BR540", "Lattafa", or "Symmetry Lab"…';
export const DISCOVER_CURATED_LIMIT = 24;
export const CATALOG_PAGE_SIZE = 24;
export const CATALOG_MAX_PAGE_SIZE = 48;

export type CatalogPagination = {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startItem: number;
  endItem: number;
  hasPrev: boolean;
  hasNext: boolean;
};

export const DUPE_FILTERS = ['any', 'has-dupes', 'is-dupe'] as const;
export type DupeFilter = (typeof DUPE_FILTERS)[number];

export type CatalogSearchFilters = {
  q?: string;
  price?: PriceTier;
  concentration?: Concentration;
  wear?: WearContext;
  origin?: HouseOriginTier | 'Global';
  dupe?: DupeFilter;
};

/**
 * Practical FragCom PH aliases & shorthand names for the 20 starter Fragrances.
 * Deliberately excludes deliberate misspellings (e.g. "kamrah", "aventis") so
 * Postgres pg_trgm trigram search handles typos genuinely.
 */
export const STARTER_FRAGRANCE_ALIASES: Readonly<Record<string, readonly string[]>> = {
  'wren-atelier-smoky-gourmand': ['Wren Smoky Gourmand', 'Smoky Gourmand Parfum'],
  'parfums-astraux-yosi-break': ['Astraux Yosi Break', 'Yosi'],
  'labondance-creme-de-coco': ['Creme de Coco', 'Labondance Creme de Coco', 'Abondance'],
  'simoy-ng-haraya-ulan': ['SNH Ulan', 'Simoy Ulan'],
  'symmetry-lab-ecstatic-rouge': ['SymLab Ecstatic Rouge', 'Sym Lab Ecstatic Rouge'],
  'father-and-son-debonair': ['F&S Debonair', 'Father and Son Debonair'],
  'scent-therapy-woody-sage': ['Scent Therapy Woody Sage', 'ST Woody Sage'],
  'lattafa-khamrah': ['Lattafa Khamrah EDP'],
  'armaf-club-de-nuit-intense-man-edt': ['CDNIM', 'CDNIM EDT', 'Club de Nuit'],
  'afnan-supremacy-not-only-intense': ['SNOI', 'Afnan SNOI', 'Supremacy NOI'],
  'rasasi-hawas-for-him': ['Hawas', 'Hawas Pour Homme', 'Rasasi Hawas'],
  'french-avenue-liquid-brun': ['FA Liquid Brun', 'Fragrance World Liquid Brun'],
  'al-rehab-choco-musk-oil': ['Al Rehab Choco Musk', 'Chocomusk', 'Choco Musk Roll-On'],
  'creed-aventus': ['Creed Aventus EDP', 'Aventus Millesime'],
  'mfk-baccarat-rouge-540-extrait': ['BR540', 'BR 540', 'BR540 Extrait', 'MFK BR540', 'MFK 540'],
  'parfums-de-marly-althair': ['Althair', 'PDM Althair', 'PDM Althaïr'],
  'jo-malone-wood-sage-sea-salt': ['JML Wood Sage', 'JM WSSS', 'Wood Sage and Sea Salt'],
  'chanel-bleu-de-chanel-edp': ['BDC', 'BDC EDP', 'Bleu de Chanel EDP'],
  'versace-dylan-blue-pour-homme': ['Dylan Blue', 'VDB', 'Versace DB'],
  'sol-de-janeiro-cheirosa-62': ['SDJ 62', 'Cheirosa 62', 'Bum Bum Cream Mist', 'SDJ Cheirosa 62'],
};

export function normalizeSearchQuery(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, CATALOG_SEARCH_MAX_QUERY_LENGTH);
}

/**
 * Escapes LIKE/ILIKE wildcards using `!` so SQL queries pair with `ESCAPE '!'`.
 */
export function escapeLikePattern(query: string): string {
  return query.replace(/[!%_]/g, '!$&');
}

export function formatAliasesText(aliases: readonly string[]): string {
  const seen = new Set<string>();
  const unique: string[] = [];

  for (const raw of aliases) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(trimmed);
  }

  return unique.join(' ');
}

export function isValidConcentration(value: string | undefined): value is Concentration {
  return Boolean(value && (CONCENTRATIONS as readonly string[]).includes(value));
}

export function parseDupeFilter(value: string | undefined): DupeFilter | undefined {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase();
  if (normalized === '1' || normalized === 'true' || normalized === 'any') return 'any';
  if (normalized === 'has-dupes' || normalized === 'has_dupes') return 'has-dupes';
  if (normalized === 'is-dupe' || normalized === 'is_dupe') return 'is-dupe';
  return undefined;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function parsePageParam(value: string | string[] | undefined): number {
  const raw = firstParam(value)?.trim();
  if (!raw || !/^\d+$/.test(raw)) return 1;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return 1;
  return parsed;
}

export function computeCatalogPagination(
  totalItems: number,
  requestedPage: number,
  pageSize: number = CATALOG_PAGE_SIZE,
): CatalogPagination {
  const safeTotal = Number.isFinite(totalItems) ? Math.max(0, Math.trunc(totalItems)) : 0;
  const safePageSize = Number.isFinite(pageSize)
    ? Math.min(CATALOG_MAX_PAGE_SIZE, Math.max(1, Math.trunc(pageSize)))
    : CATALOG_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(safeTotal / safePageSize));
  const rawPage = Number.isFinite(requestedPage) ? Math.trunc(requestedPage) : 1;
  const page = Math.min(totalPages, Math.max(1, rawPage));
  const startItem = safeTotal === 0 ? 0 : (page - 1) * safePageSize + 1;
  const endItem = safeTotal === 0 ? 0 : Math.min(safeTotal, page * safePageSize);

  return {
    page,
    pageSize: safePageSize,
    totalItems: safeTotal,
    totalPages,
    startItem,
    endItem,
    hasPrev: page > 1,
    hasNext: page < totalPages,
  };
}

export function getPaginationWindow(
  currentPage: number,
  totalPages: number,
): Array<number | 'ellipsis'> {
  const safeTotal = Math.max(1, Math.trunc(totalPages));
  const safeCurrent = Math.min(safeTotal, Math.max(1, Math.trunc(currentPage)));

  if (safeTotal <= 5) {
    return Array.from({ length: safeTotal }, (_, i) => i + 1);
  }

  const pages = new Set<number>([1, safeTotal]);
  for (let p = safeCurrent - 1; p <= safeCurrent + 1; p += 1) {
    if (p >= 1 && p <= safeTotal) pages.add(p);
  }

  const sorted = Array.from(pages).sort((a, b) => a - b);
  const result: Array<number | 'ellipsis'> = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const num = sorted[i];
    if (i > 0 && num - sorted[i - 1] > 1) {
      result.push('ellipsis');
    }
    result.push(num);
  }
  return result;
}

export function parseCatalogSearchParams(
  raw: Record<string, string | string[] | undefined>,
): CatalogSearchFilters {
  const filters: CatalogSearchFilters = {};

  const q = normalizeSearchQuery(firstParam(raw.q));
  if (q) filters.q = q;

  const wear = firstParam(raw.wear)?.trim();
  if (isValidWearContext(wear)) filters.wear = wear;

  const origin = firstParam(raw.origin)?.trim();
  if (isValidOriginFilter(origin)) filters.origin = origin;

  const price = firstParam(raw.price)?.trim();
  if (isValidPriceTier(price)) filters.price = price;

  const concentration = firstParam(raw.concentration)?.trim();
  if (isValidConcentration(concentration)) filters.concentration = concentration;

  const dupe = parseDupeFilter(firstParam(raw.dupe));
  if (dupe) filters.dupe = dupe;

  return filters;
}

export function buildCatalogHref(
  filters: Partial<CatalogSearchFilters>,
  options?: { page?: number },
): string {
  const params = new URLSearchParams();

  const q = normalizeSearchQuery(filters.q);
  if (q) params.set('q', q);

  if (filters.wear && isValidWearContext(filters.wear)) {
    params.set('wear', filters.wear);
  }
  if (filters.origin && isValidOriginFilter(filters.origin)) {
    params.set('origin', filters.origin);
  }
  if (filters.price && isValidPriceTier(filters.price)) {
    params.set('price', filters.price);
  }
  if (filters.concentration && isValidConcentration(filters.concentration)) {
    params.set('concentration', filters.concentration);
  }
  if (filters.dupe) {
    const parsedDupe = parseDupeFilter(filters.dupe);
    if (parsedDupe) params.set('dupe', parsedDupe);
  }
  if (options?.page && Number.isFinite(options.page)) {
    const safePage = Math.trunc(options.page);
    if (safePage > 1) {
      params.set('page', String(safePage));
    }
  }

  const qs = params.toString();
  return qs ? `/catalog?${qs}` : '/catalog';
}

export function countActiveCatalogFilters(filters: CatalogSearchFilters): number {
  let count = 0;
  if (filters.q) count += 1;
  if (filters.wear) count += 1;
  if (filters.origin) count += 1;
  if (filters.price) count += 1;
  if (filters.concentration) count += 1;
  if (filters.dupe) count += 1;
  return count;
}

export function hasActiveCatalogFilters(filters: CatalogSearchFilters): boolean {
  return countActiveCatalogFilters(filters) > 0;
}

export function findMatchedAlias(
  query: string,
  aliases: readonly string[],
  fragranceName: string,
  houseName: string,
): string | null {
  const normalized = normalizeSearchQuery(query).toLowerCase();
  if (!normalized || aliases.length === 0) return null;

  if (
    fragranceName.toLowerCase().includes(normalized) ||
    houseName.toLowerCase().includes(normalized)
  ) {
    return null;
  }

  for (const alias of aliases) {
    const trimmed = alias.trim();
    if (trimmed && trimmed.toLowerCase() === normalized) {
      return trimmed;
    }
  }

  for (const alias of aliases) {
    const trimmed = alias.trim();
    if (trimmed && trimmed.toLowerCase().includes(normalized)) {
      return trimmed;
    }
  }

  return null;
}

export function formatDupeFilterLabel(dupe: DupeFilter): string {
  switch (dupe) {
    case 'has-dupes':
      return 'Has alternatives';
    case 'is-dupe':
      return 'Inspired by another';
    case 'any':
      return 'Any alternative link';
  }
}

export function buildCatalogPageTitle(filters: CatalogSearchFilters): string {
  if (filters.q) {
    return `Search “${filters.q}” — Catalog`;
  }

  const parts: string[] = [];
  if (filters.origin) parts.push(filters.origin);
  if (filters.concentration) parts.push(filters.concentration);
  if (filters.price) parts.push(filters.price);
  if (filters.wear) parts.push(filters.wear);
  if (filters.dupe) parts.push(formatDupeFilterLabel(filters.dupe));

  if (parts.length === 0) {
    return 'Catalog Search & Filters';
  }
  return `${parts.join(' · ')} — Catalog`;
}

export function buildCatalogMetaDescription(filters: CatalogSearchFilters): string {
  if (filters.q) {
    return truncateMetaDescription(
      `Search Philippine, Middle Eastern, and global fragrances matching “${filters.q}” by house, name, or nickname on ${BRAND.name}.`,
    );
  }

  const facets: string[] = [];
  if (filters.origin) facets.push(filters.origin);
  if (filters.concentration) facets.push(filters.concentration);
  if (filters.price) facets.push(`Price Tier ${filters.price}`);
  if (filters.wear) facets.push(filters.wear);
  if (filters.dupe) facets.push(formatDupeFilterLabel(filters.dupe));

  if (facets.length > 0) {
    return truncateMetaDescription(
      `Browse fragrances filtered by ${facets.join(', ')} on ${BRAND.name} — the Philippine fragrance catalog.`,
    );
  }

  return truncateMetaDescription(
    `Search and filter local, Middle Eastern, and global fragrances by price tier, concentration, Philippine weather, house category, and inspired-by matches on ${BRAND.name}.`,
  );
}
