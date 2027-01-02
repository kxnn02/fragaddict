import { z } from 'zod';
import { sanitizeCallbackUrl } from '@/domain/auth';
import {
  WEAR_CONTEXTS,
  getAccordColor,
  type CatalogStatus,
  type Concentration,
  type FragranceNotes,
  type HouseOriginTier,
  type ImageFraming,
  type PriceTier,
  type WearContext,
} from '@/domain/catalog';

/**
 * Canonical Collector & Shelf vocabulary matching GLOSSARY.md and AGENTS.md.
 */

export const COLLECTOR_ROLES = ['collector', 'admin'] as const;
export type CollectorRole = (typeof COLLECTOR_ROLES)[number];

export const SHELF_STATUSES = ['Owned', 'Wishlist', 'Tried'] as const;
export type ShelfStatus = (typeof SHELF_STATUSES)[number];

export const BOTTLE_FORMATS = ['Full Bottle', 'Decant', 'Sample'] as const;
export type BottleFormat = (typeof BOTTLE_FORMATS)[number];

export const SHELF_VIEW_MODES = ['wall', 'tray', 'spotlight'] as const;
export type ShelfViewMode = (typeof SHELF_VIEW_MODES)[number];

export const WALL_CLIMATE_FILTERS = [
  'All',
  'Hot & Humid',
  'Office & Aircon',
  'Rainy Days',
  'Date & Night',
  'Everyday',
] as const;
export type WallClimateFilter = (typeof WALL_CLIMATE_FILTERS)[number];

export type WallMood = 'day' | 'heat' | 'office' | 'night' | 'rain';

export type WallClimateOption = {
  value: WallClimateFilter;
  label: string;
  querySlug: string | null;
  mood: WallMood;
};

export const WALL_CLIMATE_OPTIONS: readonly WallClimateOption[] = [
  { value: 'All', label: 'All', querySlug: null, mood: 'day' },
  { value: 'Hot & Humid', label: 'Hot & Humid', querySlug: 'heat', mood: 'heat' },
  { value: 'Office & Aircon', label: 'Office & Aircon', querySlug: 'office', mood: 'office' },
  { value: 'Rainy Days', label: 'Rainy Days', querySlug: 'rain', mood: 'rain' },
  { value: 'Date & Night', label: 'Date & Night', querySlug: 'night', mood: 'night' },
  { value: 'Everyday', label: 'Everyday', querySlug: 'everyday', mood: 'day' },
];

export function getWallClimateOption(filter: WallClimateFilter): WallClimateOption {
  return WALL_CLIMATE_OPTIONS.find((opt) => opt.value === filter) ?? WALL_CLIMATE_OPTIONS[0];
}

export function getWallMood(filter: WallClimateFilter): WallMood {
  return getWallClimateOption(filter).mood;
}

const COLLECTOR_HANDLE_PATTERN = /^[a-z0-9][a-z0-9._-]{1,29}$/;

export function normalizeCollectorHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function isValidCollectorHandle(raw: string): boolean {
  const normalized = normalizeCollectorHandle(raw);
  return COLLECTOR_HANDLE_PATTERN.test(normalized);
}

export function formatCollectorHandle(raw: string): string {
  return `@${normalizeCollectorHandle(raw)}`;
}

export function parseShelfStatus(raw?: string | null): ShelfStatus {
  if (!raw) return 'Owned';
  const normalized = raw.trim().toLowerCase();
  const matched = SHELF_STATUSES.find((status) => status.toLowerCase() === normalized);
  return matched ?? 'Owned';
}

export function parseBottleFormatFilter(raw?: string | null): BottleFormat | 'All' {
  if (!raw) return 'All';
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'all') return 'All';
  const matched = BOTTLE_FORMATS.find((fmt) => fmt.toLowerCase() === normalized);
  return matched ?? 'All';
}

export function parseShelfViewMode(raw?: string | null): ShelfViewMode {
  if (!raw) return 'wall';
  const normalized = raw.trim().toLowerCase();
  const matched = SHELF_VIEW_MODES.find((mode) => mode === normalized);
  return matched ?? 'wall';
}

const CLIMATE_ALIASES: Record<string, WallClimateFilter> = {
  all: 'All',
  heat: 'Hot & Humid',
  'hot & humid': 'Hot & Humid',
  'commute / heat': 'Hot & Humid',
  commute: 'Hot & Humid',
  office: 'Office & Aircon',
  'office & aircon': 'Office & Aircon',
  'aircon / office': 'Office & Aircon',
  aircon: 'Office & Aircon',
  rain: 'Rainy Days',
  'rainy days': 'Rainy Days',
  'rainy / cool': 'Rainy Days',
  rainy: 'Rainy Days',
  night: 'Date & Night',
  'date & night': 'Date & Night',
  'night out / date': 'Date & Night',
  everyday: 'Everyday',
  casual: 'Everyday',
  'casual / everyday': 'Everyday',
};

export function parseWallClimateFilter(raw?: string | null): WallClimateFilter {
  if (!raw) return 'All';
  const normalized = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  return CLIMATE_ALIASES[normalized] ?? 'All';
}

export type PublicShelfUrlState = {
  mode?: ShelfViewMode;
  tab?: ShelfStatus;
  format?: BottleFormat | 'All';
  climate?: WallClimateFilter;
  entry?: string | null;
};

export function buildPublicShelfHref(handle: string, state: PublicShelfUrlState = {}): string {
  const basePath = `/@${normalizeCollectorHandle(handle)}`;
  const params = new URLSearchParams();

  if (state.mode && state.mode !== 'wall') {
    params.set('mode', state.mode);
  }
  if (state.tab && state.tab !== 'Owned') {
    params.set('tab', state.tab);
  }
  if (state.format && state.format !== 'All') {
    params.set('format', state.format);
  }
  if (state.climate && state.climate !== 'All') {
    const slug = getWallClimateOption(state.climate).querySlug;
    params.set('climate', slug ?? state.climate);
  }
  if (state.entry && state.entry.trim()) {
    params.set('entry', state.entry.trim());
  }

  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

/**
 * Cross-ticket contract #4: Strict DTO split separating public Shelf reads
 * (explicitly omitting `privateNote`) from owner-authenticated Shelf DTOs (#21).
 */
export type PublicCollectorProfile = {
  id: string;
  handle: string;
  displayName: string;
  location: string | null;
  bio: string | null;
  role: CollectorRole;
};

export type PublicShelfFragrance = {
  id: string;
  slug: string;
  name: string;
  concentration: Concentration;
  launchYear: number | null;
  priceTier: PriceTier | null;
  accords: string[];
  notes: FragranceNotes;
  description: string;
  imageUrl: string | null;
  imageFraming: ImageFraming;
  imageWidePad: boolean;
  imageSoftBg: boolean;
  catalogStatus?: CatalogStatus;
  inferredWearContexts: WearContext[];
  house: {
    id: string;
    slug: string;
    name: string;
    originTier: HouseOriginTier;
    catalogStatus?: CatalogStatus;
  };
};

export type PublicShelfEntry = {
  id: string;
  status: ShelfStatus;
  bottleFormat: BottleFormat;
  personalRating: number | null;
  displayOrder: number;
  isSignatureTray: boolean;
  fragrance: PublicShelfFragrance;
  pairedShelfSlugs: string[];
};

export type OwnerShelfEntry = PublicShelfEntry & {
  privateNote: string | null;
};

export const PRIVATE_NOTE_MAX_LENGTH = 500;

export const ShelfEntryUpsertSchema = z.object({
  fragranceId: z.string().uuid('Select a valid Fragrance.'),
  status: z.enum(SHELF_STATUSES),
  bottleFormat: z.enum(BOTTLE_FORMATS),
  personalRating: z
    .number()
    .int('Personal rating must be a whole number from 1 to 5.')
    .min(1, 'Personal rating must be between 1 and 5.')
    .max(5, 'Personal rating must be between 1 and 5.')
    .nullable()
    .optional(),
  privateNote: z
    .string()
    .max(
      PRIVATE_NOTE_MAX_LENGTH,
      `Private note must be ${PRIVATE_NOTE_MAX_LENGTH} characters or fewer.`,
    )
    .nullable()
    .optional(),
  /** When true, never overwrites an existing Shelf Entry (used by 1-click Wishlist saves). */
  createOnly: z.boolean().optional(),
});

export type ShelfEntryUpsertInput = z.infer<typeof ShelfEntryUpsertSchema>;

export function normalizePrivateNote(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function buildLoginRedirectHref(returnPath: string): string {
  const safePath = sanitizeCallbackUrl(returnPath, '/collection');
  return `/login?next=${encodeURIComponent(safePath)}`;
}

/**
 * Cross-ticket contract #4: strict badge DTO omitting `privateNote` so
 * catalog, detail, and house views never receive or serialize private notes.
 */
export type ViewerShelfEntryBadge = {
  id: string;
  fragranceId: string;
  status: ShelfStatus;
  bottleFormat: BottleFormat;
  personalRating: number | null;
};

/**
 * Owner-authenticated Shelf Entry detail DTO used exclusively by owner API
 * endpoints and the edit sheet.
 */
export type OwnerShelfEntryDetail = ViewerShelfEntryBadge & {
  privateNote: string | null;
  isSignatureTray: boolean;
  displayOrder: number;
};

export type ShelfSheetFragranceTarget = {
  id: string;
  slug: string;
  name: string;
  houseName: string;
};

export type ViewerShelfAuthState =
  | { kind: 'signed-out' }
  | { kind: 'needs-onboarding' }
  | { kind: 'collector'; handle: string };

export function toViewerShelfAuthState(viewer: {
  session: unknown | null;
  collector: { handle: string } | null;
}): ViewerShelfAuthState {
  if (!viewer.session) {
    return { kind: 'signed-out' };
  }
  if (!viewer.collector) {
    return { kind: 'needs-onboarding' };
  }
  return { kind: 'collector', handle: viewer.collector.handle };
}

export function toViewerShelfEntryBadge(
  entry: ViewerShelfEntryBadge & { privateNote?: string | null },
): ViewerShelfEntryBadge {
  return {
    id: entry.id,
    fragranceId: entry.fragranceId,
    status: entry.status,
    bottleFormat: entry.bottleFormat,
    personalRating: entry.personalRating,
  };
}

export type ShelfStatusCounts = Record<ShelfStatus, number>;

export function countShelfEntriesByStatus(
  entries: readonly Pick<PublicShelfEntry, 'status'>[],
): ShelfStatusCounts {
  const counts: ShelfStatusCounts = {
    Owned: 0,
    Wishlist: 0,
    Tried: 0,
  };

  for (const entry of entries) {
    counts[entry.status] += 1;
  }

  return counts;
}

export type DominantAccordStat = {
  accord: string;
  count: number;
  sharePct: number;
  color: string;
};

export type WearContextCoverageStat = {
  context: WearContext;
  count: number;
  sharePct: number;
  isGap: boolean;
};

export type BottleFormatStat = {
  format: BottleFormat;
  count: number;
  sharePct: number;
};

export type HouseDistributionStat = {
  houseId: string;
  houseSlug: string;
  houseName: string;
  originTier: HouseOriginTier;
  houseStatus?: CatalogStatus;
  count: number;
  sharePct: number;
};

export type OriginTierDistributionStat = {
  originTier: HouseOriginTier;
  count: number;
  sharePct: number;
};

export type OwnedShelfBreakdown = {
  totalOwned: number;
  dominantAccords: DominantAccordStat[];
  wearContextCoverage: WearContextCoverageStat[];
  wearContextGaps: WearContext[];
  lightestWearContext: WearContext | null;
  formatCounts: Record<BottleFormat, number>;
  formatMix: BottleFormatStat[];
  houseDistribution: HouseDistributionStat[];
  originTierDistribution: OriginTierDistributionStat[];
};

export function computeOwnedShelfBreakdown(
  entries: readonly PublicShelfEntry[],
): OwnedShelfBreakdown {
  const owned = entries.filter((entry) => entry.status === 'Owned');
  const totalOwned = owned.length;

  const accordCounts = new Map<string, number>();
  const wearCounts = new Map<WearContext, number>(
    WEAR_CONTEXTS.map((context) => [context, 0]),
  );
  const formatCounts: Record<BottleFormat, number> = {
    'Full Bottle': 0,
    Decant: 0,
    Sample: 0,
  };
  const houseMap = new Map<
    string,
    {
      houseId: string;
      houseSlug: string;
      houseName: string;
      originTier: HouseOriginTier;
      houseStatus?: CatalogStatus;
      count: number;
    }
  >();
  const originMap = new Map<HouseOriginTier, number>();

  for (const entry of owned) {
    formatCounts[entry.bottleFormat] += 1;

    const topUniqueAccords = Array.from(new Set(entry.fragrance.accords.slice(0, 3)));
    for (const accord of topUniqueAccords) {
      accordCounts.set(accord, (accordCounts.get(accord) ?? 0) + 1);
    }

    const uniqueWearContexts = new Set(entry.fragrance.inferredWearContexts);
    for (const context of uniqueWearContexts) {
      if (wearCounts.has(context)) {
        wearCounts.set(context, (wearCounts.get(context) ?? 0) + 1);
      }
    }

    const { house } = entry.fragrance;
    const existingHouse = houseMap.get(house.id);
    if (existingHouse) {
      existingHouse.count += 1;
    } else {
      houseMap.set(house.id, {
        houseId: house.id,
        houseSlug: house.slug,
        houseName: house.name,
        originTier: house.originTier,
        houseStatus: house.catalogStatus,
        count: 1,
      });
    }

    originMap.set(house.originTier, (originMap.get(house.originTier) ?? 0) + 1);
  }

  const pctOf = (count: number) => (totalOwned > 0 ? Math.round((count / totalOwned) * 100) : 0);

  const dominantAccords: DominantAccordStat[] = Array.from(accordCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([accord, count]) => ({
      accord,
      count,
      sharePct: pctOf(count),
      color: getAccordColor(accord),
    }));

  const wearContextCoverage: WearContextCoverageStat[] = WEAR_CONTEXTS.map((context) => {
    const count = wearCounts.get(context) ?? 0;
    return {
      context,
      count,
      sharePct: pctOf(count),
      isGap: count === 0,
    };
  });

  const wearContextGaps = wearContextCoverage
    .filter((item) => item.isGap)
    .map((item) => item.context);

  let lightestWearContext: WearContext | null = null;
  if (totalOwned > 0) {
    let minCount = Number.POSITIVE_INFINITY;
    for (const item of wearContextCoverage) {
      if (item.count < minCount) {
        minCount = item.count;
        lightestWearContext = item.context;
      }
    }
  }

  const formatMix: BottleFormatStat[] = BOTTLE_FORMATS.map((format) => ({
    format,
    count: formatCounts[format],
    sharePct: pctOf(formatCounts[format]),
  }));

  const houseDistribution: HouseDistributionStat[] = Array.from(houseMap.values())
    .sort((a, b) => b.count - a.count || a.houseName.localeCompare(b.houseName))
    .map((item) => ({
      ...item,
      sharePct: pctOf(item.count),
    }));

  const originTierDistribution: OriginTierDistributionStat[] = Array.from(originMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([originTier, count]) => ({
      originTier,
      count,
      sharePct: pctOf(count),
    }));

  return {
    totalOwned,
    dominantAccords,
    wearContextCoverage,
    wearContextGaps,
    lightestWearContext,
    formatCounts,
    formatMix,
    houseDistribution,
    originTierDistribution,
  };
}

export const OG_CARD_WIDTH = 1200;
export const OG_CARD_HEIGHT = 630;

export function buildCollectorOgImagePath(handle: string): string {
  return `/@${normalizeCollectorHandle(handle)}/opengraph-image`;
}

function isTypographicFullBottle(entry: PublicShelfEntry): boolean {
  return (
    entry.bottleFormat === 'Full Bottle' &&
    (!entry.fragrance.imageUrl || entry.fragrance.imageFraming === 'typographic')
  );
}

/**
 * Selects up to `maxItems` showcase entries for the 1200x630 Shelf OG card.
 * Prefers Owned entries (falling back to all entries if Owned is empty) and
 * promotes one unrepresented Decant / Sample into trailing typographic Full
 * Bottle slots so mixed Shelves showcase artifact variety without displacing
 * slot 0 or photographed bottles.
 */
export function selectOgShowcaseEntries(
  entries: readonly PublicShelfEntry[],
  maxItems = 4,
): PublicShelfEntry[] {
  if (maxItems <= 0 || entries.length === 0) {
    return [];
  }

  const owned = entries.filter((entry) => entry.status === 'Owned');
  const pool = owned.length > 0 ? owned : entries;

  if (pool.length <= maxItems) {
    return [...pool];
  }

  const signature = pool.filter((entry) => entry.isSignatureTray);
  const selected: PublicShelfEntry[] =
    signature.length > 0 ? signature.slice(0, maxItems) : pool.slice(0, maxItems);

  if (selected.length < maxItems) {
    const selectedIds = new Set(selected.map((item) => item.id));
    for (const candidate of pool) {
      if (selected.length >= maxItems) break;
      if (selectedIds.has(candidate.id)) continue;
      selected.push(candidate);
      selectedIds.add(candidate.id);
    }
  }

  for (const format of ['Decant', 'Sample'] as const) {
    if (selected.some((item) => item.bottleFormat === format)) continue;

    const selectedIds = new Set(selected.map((item) => item.id));
    const candidate = pool.find(
      (item) => item.bottleFormat === format && !selectedIds.has(item.id),
    );
    if (!candidate) continue;

    let replaceIndex = -1;
    for (let i = selected.length - 1; i >= 1; i -= 1) {
      if (isTypographicFullBottle(selected[i])) {
        replaceIndex = i;
        break;
      }
    }

    if (replaceIndex !== -1) {
      selected[replaceIndex] = candidate;
    }
  }

  return selected;
}

export function formatOgBottleFormatSummary(
  formatCounts: Record<BottleFormat, number>,
): string {
  const parts = BOTTLE_FORMATS.filter((format) => formatCounts[format] > 0).map(
    (format) => `${formatCounts[format]} ${format}`,
  );
  return parts.length > 0 ? parts.join(' · ') : 'No bottles yet';
}

export function truncateOgLabel(value: string, maxLength: number): string {
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  const budget = Math.max(1, maxLength - 1);
  const sliced = normalized.slice(0, budget);
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed =
    lastSpace > Math.floor(budget * 0.55) ? sliced.slice(0, lastSpace) : sliced;
  return `${trimmed.replace(/[,:;.\s-]+$/, '')}…`;
}

export function resolveSiteOriginFromHeaders(
  headerList: Pick<Headers, 'get'>,
  configuredSiteUrl?: string,
  fallbackPort?: string,
): string {
  const trimmedConfigured = configuredSiteUrl?.trim();
  if (trimmedConfigured) {
    try {
      const parsed = new URL(trimmedConfigured);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // Fall through to request headers when configured URL is invalid.
    }
  }

  const forwardedHost = headerList.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || headerList.get('host')?.split(',')[0]?.trim();
  if (host) {
    const forwardedProto = headerList.get('x-forwarded-proto')?.split(',')[0]?.trim();
    const isLocalHost =
      /^localhost(?::\d+)?$/i.test(host) || /^127\.0\.0\.1(?::\d+)?$/.test(host);
    const proto =
      forwardedProto === 'http' || forwardedProto === 'https'
        ? forwardedProto
        : isLocalHost
          ? 'http'
          : 'https';
    return `${proto}://${host}`;
  }

  return `http://localhost:${fallbackPort || '3000'}`;
}
