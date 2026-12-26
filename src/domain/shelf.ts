import {
  WEAR_CONTEXTS,
  getAccordColor,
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
  'Commute / Heat',
  'Aircon / Office',
  'Night Out / Date',
  'Rainy / Cool',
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
  { value: 'Commute / Heat', label: 'Commute / Heat', querySlug: 'heat', mood: 'heat' },
  { value: 'Aircon / Office', label: 'Aircon / Office', querySlug: 'office', mood: 'office' },
  { value: 'Night Out / Date', label: 'Night', querySlug: 'night', mood: 'night' },
  { value: 'Rainy / Cool', label: 'Rain', querySlug: 'rain', mood: 'rain' },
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
  heat: 'Commute / Heat',
  'commute / heat': 'Commute / Heat',
  'commute': 'Commute / Heat',
  office: 'Aircon / Office',
  'aircon / office': 'Aircon / Office',
  aircon: 'Aircon / Office',
  night: 'Night Out / Date',
  'night out / date': 'Night Out / Date',
  rain: 'Rainy / Cool',
  'rainy / cool': 'Rainy / Cool',
  rainy: 'Rainy / Cool',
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
  priceTier: PriceTier;
  accords: string[];
  notes: FragranceNotes;
  description: string;
  imageUrl: string | null;
  imageFraming: ImageFraming;
  imageWidePad: boolean;
  imageSoftBg: boolean;
  inferredWearContexts: WearContext[];
  house: {
    id: string;
    slug: string;
    name: string;
    originTier: HouseOriginTier;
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
