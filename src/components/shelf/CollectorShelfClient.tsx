'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Select } from '@base-ui/react/select';
import { Tabs } from '@base-ui/react/tabs';
import { Toast } from '@base-ui/react/toast';
import {
  ArrowLeft,
  ArrowRight,
  CaretDown,
  Check,
  Clock,
  ImageSquare,
  LockSimple,
  MapPin,
  PencilSimple,
  Plus,
  ShareNetwork,
} from '@phosphor-icons/react';
import { LazyShelfEntrySheet } from '@/components/shelf/LazyShelfEntrySheet';
import { ShelfArtifact } from '@/components/shelf/ShelfArtifact';
import { LazySubmitFragranceSheet } from '@/components/submissions/LazySubmitFragranceSheet';
import type { CatalogSubmissionSuccessPayload } from '@/components/submissions/SubmitFragranceSheet';
import { ScoreRing } from '@/components/ui/ScoreRing';
import { getFlatTopNotes } from '@/domain/catalog';
import {
  BOTTLE_FORMATS,
  SHELF_STATUSES,
  WALL_CLIMATE_OPTIONS,
  buildCollectorOgImagePath,
  buildPublicShelfHref,
  computeOwnedShelfBreakdown,
  countShelfEntriesByStatus,
  formatCollectorHandle,
  getWallMood,
  selectOgShowcaseEntries,
  type BottleFormat,
  type OwnerShelfEntryDetail,
  type PublicCollectorProfile,
  type PublicShelfEntry,
  type ShelfStatus,
  type ShelfViewMode,
  type WallClimateFilter,
} from '@/domain/shelf';

type CollectorShelfClientProps = {
  collector: PublicCollectorProfile;
  entries: PublicShelfEntry[];
  initialMode: ShelfViewMode;
  initialTab: ShelfStatus;
  initialFormat: BottleFormat | 'All';
  initialClimate: WallClimateFilter;
  initialEntrySlug: string | null;
  isOwner?: boolean;
  ownerPrivateNotes?: Record<string, string>;
};

type FormatFilter = BottleFormat | 'All';

const FORMAT_FILTERS: readonly FormatFilter[] = ['All', ...BOTTLE_FORMATS];

const SHELF_MODE_OPTIONS: readonly { value: ShelfViewMode; label: string }[] = [
  { value: 'wall', label: 'Wall' },
  { value: 'tray', label: 'Tray' },
  { value: 'spotlight', label: 'Spotlight' },
];

function formatCaptionLabel(entry: PublicShelfEntry): string {
  if (entry.bottleFormat === 'Decant') {
    return `${entry.fragrance.name} 10ml`;
  }
  if (entry.bottleFormat === 'Sample') {
    return `${entry.fragrance.name} 2ml`;
  }
  return `${entry.fragrance.house.name} · ${entry.fragrance.name}`;
}

export function CollectorShelfClient({
  collector,
  entries,
  initialMode,
  initialTab,
  initialFormat,
  initialClimate,
  initialEntrySlug,
  isOwner = false,
  ownerPrivateNotes,
}: CollectorShelfClientProps) {
  const router = useRouter();
  const toastManager = Toast.useToastManager();
  const [prevEntriesProp, setPrevEntriesProp] = useState<PublicShelfEntry[]>(entries);
  const [localEntries, setLocalEntries] = useState<PublicShelfEntry[]>(entries);
  const [prevNotesProp, setPrevNotesProp] = useState<Record<string, string> | undefined>(
    ownerPrivateNotes,
  );
  const [localPrivateNotes, setLocalPrivateNotes] = useState<Record<string, string>>(
    () => (isOwner && ownerPrivateNotes ? ownerPrivateNotes : {}),
  );
  const [activeTab, setActiveTab] = useState<ShelfStatus>(initialTab);
  const [activeMode, setActiveMode] = useState<ShelfViewMode>(initialMode);
  const [formatFilter, setFormatFilter] = useState<FormatFilter>(initialFormat);
  const [climateFilter, setClimateFilter] = useState<WallClimateFilter>(initialClimate);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(initialEntrySlug);
  const [editingEntry, setEditingEntry] = useState<PublicShelfEntry | null>(null);
  const [editSheetOpen, setEditSheetOpen] = useState(false);
  const [submitSheetOpen, setSubmitSheetOpen] = useState(false);
  const [submitSheetMounted, setSubmitSheetMounted] = useState(false);
  const [justCopied, setJustCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (prevEntriesProp !== entries) {
    setPrevEntriesProp(entries);
    setLocalEntries(entries);
  }
  if (prevNotesProp !== ownerPrivateNotes) {
    setPrevNotesProp(ownerPrivateNotes);
    setLocalPrivateNotes(isOwner && ownerPrivateNotes ? ownerPrivateNotes : {});
  }

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const activeSpotlightEntries = useMemo(() => {
    const tabEntries = localEntries.filter((entry) => entry.status === activeTab);
    return formatFilter === 'All'
      ? tabEntries
      : tabEntries.filter((entry) => entry.bottleFormat === formatFilter);
  }, [localEntries, activeTab, formatFilter]);

  useEffect(() => {
    if (activeMode !== 'spotlight' || editSheetOpen || submitSheetOpen) return;
    if (activeSpotlightEntries.length <= 1) return;

    function isEditableTarget(target: EventTarget | null): boolean {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (target.isContentEditable) return true;
      if (
        target.closest(
          '[contenteditable="true"], [role="listbox"], [role="menu"], [role="dialog"], [role="combobox"], [role="tablist"]',
        )
      ) {
        return true;
      }
      return false;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey
      ) {
        return;
      }
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if (isEditableTarget(event.target) || isEditableTarget(document.activeElement)) {
        return;
      }

      const currentIndex = Math.max(
        0,
        activeSpotlightEntries.findIndex((entry) => entry.fragrance.slug === selectedSlug),
      );
      const nextIndex =
        event.key === 'ArrowLeft' ? currentIndex - 1 : currentIndex + 1;
      const nextItem = activeSpotlightEntries[nextIndex];
      if (!nextItem) return;

      event.preventDefault();
      const nextSlug = nextItem.fragrance.slug;
      setSelectedSlug(nextSlug);
      if (typeof window !== 'undefined') {
        const href = buildPublicShelfHref(collector.handle, {
          mode: 'spotlight',
          tab: activeTab,
          format: formatFilter,
          climate: climateFilter,
          entry: nextSlug,
        });
        window.history.replaceState(null, '', href);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeMode,
    activeSpotlightEntries,
    activeTab,
    climateFilter,
    collector.handle,
    editSheetOpen,
    formatFilter,
    selectedSlug,
    submitSheetOpen,
  ]);

  const displayHandle = formatCollectorHandle(collector.handle);

  const liveCounts = useMemo(
    () => countShelfEntriesByStatus(localEntries),
    [localEntries],
  );
  const liveBreakdown = useMemo(
    () => computeOwnedShelfBreakdown(localEntries),
    [localEntries],
  );
  const topSignatureEntries = useMemo(
    () => selectOgShowcaseEntries(localEntries, 4),
    [localEntries],
  );
  const ogCardHref = buildCollectorOgImagePath(collector.handle);

  const entryBySlug = useMemo(() => {
    const map = new Map<string, PublicShelfEntry>();
    for (const entry of localEntries) {
      map.set(entry.fragrance.slug, entry);
    }
    return map;
  }, [localEntries]);

  const distinctFormats = useMemo(() => {
    const set = new Set<BottleFormat>();
    for (const entry of localEntries) {
      set.add(entry.bottleFormat);
    }
    return set;
  }, [localEntries]);
  const showFormatFilter = distinctFormats.size > 1 || formatFilter !== 'All';

  function syncUrl(next: {
    mode?: ShelfViewMode;
    tab?: ShelfStatus;
    format?: FormatFilter;
    climate?: WallClimateFilter;
    entry?: string | null;
  }) {
    if (typeof window === 'undefined') return;
    const href = buildPublicShelfHref(collector.handle, {
      mode: next.mode ?? activeMode,
      tab: next.tab ?? activeTab,
      format: next.format ?? formatFilter,
      climate: next.climate ?? climateFilter,
      entry: next.entry !== undefined ? next.entry : selectedSlug,
    });
    window.history.replaceState(null, '', href);
  }

  function handleTabChange(nextTab: ShelfStatus) {
    setActiveTab(nextTab);
    setSelectedSlug(null);
    syncUrl({ tab: nextTab, entry: null });
  }

  function handleModeChange(nextMode: ShelfViewMode) {
    setActiveMode(nextMode);
    syncUrl({ mode: nextMode });
  }

  function handleFormatChange(nextFormat: FormatFilter) {
    setFormatFilter(nextFormat);
    syncUrl({ format: nextFormat, entry: null });
  }

  function handleClimateChange(nextClimate: WallClimateFilter) {
    setClimateFilter(nextClimate);
    syncUrl({ climate: nextClimate });
  }

  function jumpToSpotlight(slug: string, statusOverride?: ShelfStatus) {
    const nextTab = statusOverride ?? activeTab;
    const needsFormatReset =
      formatFilter !== 'All' &&
      entryBySlug.get(slug)?.bottleFormat !== formatFilter;
    const nextFormat = needsFormatReset ? 'All' : formatFilter;

    if (statusOverride) setActiveTab(nextTab);
    if (needsFormatReset) setFormatFilter('All');
    setSelectedSlug(slug);
    setActiveMode('spotlight');
    syncUrl({
      tab: nextTab,
      format: nextFormat,
      mode: 'spotlight',
      entry: slug,
    });
  }

  function selectSpotlightEntry(slug: string) {
    setSelectedSlug(slug);
    syncUrl({ mode: 'spotlight', entry: slug });
  }

  async function handleShareClick() {
    const path = `/@${collector.handle}`;
    const fullUrl =
      typeof window !== 'undefined' ? `${window.location.origin}${path}` : path;

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullUrl);
      }
    } catch {
      // Clipboard API may be blocked in non-HTTPS or headless environments;
      // still confirm the shareable /@[handle] link cleanly via Toast.
    }

    setJustCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setJustCopied(false), 2200);

    toastManager.add({
      id: `share-${collector.handle}`,
      title: `Copied ${displayHandle}`,
      description: fullUrl,
      timeout: 3200,
    });
  }

  function openEditSheet(entry: PublicShelfEntry) {
    if (!isOwner) return;
    setEditingEntry(entry);
    setEditSheetOpen(true);
  }

  function openSubmitSheet() {
    if (!isOwner) return;
    setSubmitSheetMounted(true);
    setSubmitSheetOpen(true);
  }

  function handleSubmissionCreated(result: CatalogSubmissionSuccessPayload) {
    setLocalEntries((prev) => {
      if (prev.some((item) => item.id === result.entry.id)) return prev;
      return [...prev, result.entry];
    });
    const nextFormat =
      formatFilter !== 'All' && formatFilter !== result.entry.bottleFormat
        ? 'All'
        : formatFilter;
    setActiveTab(result.entry.status);
    setFormatFilter(nextFormat);
    setActiveMode('spotlight');
    setSelectedSlug(result.entry.fragrance.slug);
    syncUrl({
      tab: result.entry.status,
      format: nextFormat,
      mode: 'spotlight',
      entry: result.entry.fragrance.slug,
    });
    router.refresh();
  }

  function handleEntrySaved(saved: OwnerShelfEntryDetail) {
    const updatedTarget = localEntries.find(
      (item) => item.fragrance.id === saved.fragranceId,
    );

    setLocalEntries((prev) =>
      prev.map((item) =>
        item.fragrance.id === saved.fragranceId
          ? {
              ...item,
              status: saved.status,
              bottleFormat: saved.bottleFormat,
              personalRating: saved.personalRating,
              isSignatureTray: saved.isSignatureTray,
              displayOrder: saved.displayOrder,
            }
          : item,
      ),
    );

    setLocalPrivateNotes((prev) => {
      const next = { ...prev };
      if (saved.privateNote && saved.privateNote.trim().length > 0) {
        next[saved.id] = saved.privateNote;
      } else {
        delete next[saved.id];
      }
      return next;
    });

    const nextFormat =
      formatFilter !== 'All' && formatFilter !== saved.bottleFormat
        ? 'All'
        : formatFilter;
    const nextSlug = updatedTarget?.fragrance.slug ?? selectedSlug;

    setActiveTab(saved.status);
    setFormatFilter(nextFormat);
    setSelectedSlug(nextSlug);
    syncUrl({
      tab: saved.status,
      format: nextFormat,
      entry: nextSlug,
    });
    router.refresh();
  }

  function handleEntryRemoved(fragranceId: string) {
    const removed = localEntries.find((item) => item.fragrance.id === fragranceId);

    setLocalEntries((prev) =>
      prev.filter((item) => item.fragrance.id !== fragranceId),
    );

    if (removed) {
      setLocalPrivateNotes((prev) => {
        if (!(removed.id in prev)) return prev;
        const next = { ...prev };
        delete next[removed.id];
        return next;
      });
      if (selectedSlug === removed.fragrance.slug) {
        setSelectedSlug(null);
        syncUrl({ entry: null });
      }
    }

    router.refresh();
  }

  function renderPanelContent(tab: ShelfStatus) {
    const tabEntries = localEntries.filter((entry) => entry.status === tab);
    const filteredEntries =
      formatFilter === 'All'
        ? tabEntries
        : tabEntries.filter((entry) => entry.bottleFormat === formatFilter);

    if (filteredEntries.length === 0) {
      return (
        <div className="shelf-empty-stage">
          <div className="empty-telemetry">
            {tabEntries.length === 0
              ? `No Fragrances logged under ${tab} yet.`
              : `No ${formatFilter} entries under ${tab} yet.`}
          </div>
          {formatFilter !== 'All' && tabEntries.length > 0 ? (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => handleFormatChange('All')}
            >
              Show all formats
            </button>
          ) : null}
        </div>
      );
    }

    if (activeMode === 'wall') {
      const fullBottles = filteredEntries.filter(
        (entry) => entry.bottleFormat === 'Full Bottle',
      );
      const decantsAndSamples = filteredEntries.filter(
        (entry) => entry.bottleFormat !== 'Full Bottle',
      );

      const tiers: Array<{ title: string; items: PublicShelfEntry[]; slim: boolean }> = [];
      if (fullBottles.length > 3) {
        tiers.push({
          title: 'Daily Rotation',
          items: fullBottles.slice(0, 3),
          slim: false,
        });
        tiers.push({
          title: 'Full Bottles',
          items: fullBottles.slice(3),
          slim: false,
        });
      } else if (fullBottles.length > 0) {
        tiers.push({
          title: 'Daily Rotation',
          items: fullBottles,
          slim: false,
        });
      }

      if (decantsAndSamples.length > 0) {
        tiers.push({
          title: 'Decants & Samples',
          items: decantsAndSamples,
          slim: true,
        });
      }

      const mood = getWallMood(climateFilter);
      const isSpotlightOn = climateFilter !== 'All';
      const matchCount = isSpotlightOn
        ? filteredEntries.filter((entry) =>
            entry.fragrance.inferredWearContexts.includes(climateFilter),
          ).length
        : filteredEntries.length;

      return (
        <section
          className="wall-canvas"
          data-mood={mood}
          data-shelf-mode="wall"
          aria-label="Floating Vanity Wall"
        >
          {tiers.map((tier) => (
            <div className="wall-tier" key={tier.title}>
              <h2 className="wall-tier-label">{tier.title}</h2>
              <div className="wall-scroll">
                <div className="wall-slab-wrap">
                  <div className="wall-bottles-row">
                    {tier.items.map((item, idx) => {
                      const matchesClimate =
                        !isSpotlightOn ||
                        item.fragrance.inferredWearContexts.includes(climateFilter);
                      const formatClass =
                        item.bottleFormat === 'Decant'
                          ? 'is-decant'
                          : item.bottleFormat === 'Sample'
                            ? 'is-sample'
                            : '';

                      const isPending = item.fragrance.catalogStatus === 'pending';

                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`wall-unit ${formatClass} ${matchesClimate ? '' : 'is-dimmed'}`.trim()}
                          data-shelf-entry={item.fragrance.slug}
                          data-bottle-format={item.bottleFormat}
                          data-climate-match={matchesClimate ? 'true' : 'false'}
                          data-catalog-status={isPending ? 'pending' : 'published'}
                          onClick={() => jumpToSpotlight(item.fragrance.slug)}
                          title={`Spotlight ${item.fragrance.name}`}
                          aria-label={`Spotlight ${item.fragrance.house.name} ${item.fragrance.name} (${item.bottleFormat}${isPending ? ', Pending' : ''})`}
                        >
                          <ShelfArtifact
                            entry={item}
                            variant="wall"
                            goldCap={idx % 2 === 1}
                          />
                        </button>
                      );
                    })}
                  </div>
                  <div className={`stone-slab ${tier.slim ? 'is-slim' : ''}`.trim()}>
                    {tier.items.map((item) => {
                      const matchesClimate =
                        !isSpotlightOn ||
                        item.fragrance.inferredWearContexts.includes(climateFilter);
                      const isPending = item.fragrance.catalogStatus === 'pending';
                      return (
                        <div
                          key={`${item.id}-caption`}
                          className={`slab-caption ${isPending ? 'has-pending' : ''} ${matchesClimate ? '' : 'is-dimmed'}`.trim()}
                        >
                          {isPending ? (
                            <span className="pending-pill is-slab" data-pending-badge="true">
                              Pending
                            </span>
                          ) : null}
                          <span className="slab-caption-text">
                            {formatCaptionLabel(item)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          ))}

          <div className="wall-climate-dock">
            <div
              className="wall-climate-pill"
              role="group"
              aria-label="Tropical climate spotlight"
            >
              {WALL_CLIMATE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="climate-pill-btn"
                  aria-pressed={climateFilter === opt.value}
                  data-climate-value={opt.value}
                  onClick={() => handleClimateChange(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <span
              className={`climate-dock-note tabular ${isSpotlightOn && matchCount === 0 ? 'is-gap' : ''}`.trim()}
            >
              {climateFilter === 'All'
                ? 'Tap any artifact for Spotlight · select Night for backlit vitrine'
                : matchCount === 0
                  ? `0 of ${filteredEntries.length} fit ${climateFilter} — Shelf gap`
                  : `${matchCount} of ${filteredEntries.length} fit ${climateFilter}`}
            </span>
          </div>
        </section>
      );
    }

    if (activeMode === 'tray') {
      const signatureCandidates =
        tab === 'Owned' && formatFilter === 'All'
          ? filteredEntries.filter((entry) => entry.isSignatureTray)
          : [];
      const trayItems =
        signatureCandidates.length > 0
          ? signatureCandidates.slice(0, 4)
          : filteredEntries.slice(0, 4);

      const tickColors = liveBreakdown.dominantAccords
        .slice(0, 4)
        .map((item) => item.color);
      while (tickColors.length < 4) {
        tickColors.push('#9B958B');
      }

      const wearCountFor = (context: string) =>
        liveBreakdown.wearContextCoverage.find((item) => item.context === context)?.count ?? 0;
      const heatCount = wearCountFor('Commute / Heat');
      const officeCount = wearCountFor('Aircon / Office');
      const nightCount = wearCountFor('Night Out / Date');

      return (
        <section
          className="tray-canvas"
          data-shelf-mode="tray"
          aria-label="Sculpted Vanity Tray"
        >
          <div className="tray-hero-stage">
            <div className="sculpted-tray-wrap">
              <div className="tray-cluster">
                {trayItems.map((item, idx) => {
                  const formatClass =
                    item.bottleFormat === 'Decant'
                      ? 'is-decant'
                      : item.bottleFormat === 'Sample'
                        ? 'is-sample'
                        : '';
                  const isPending = item.fragrance.catalogStatus === 'pending';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`wall-unit ${formatClass}`.trim()}
                      data-shelf-entry={item.fragrance.slug}
                      data-bottle-format={item.bottleFormat}
                      data-catalog-status={isPending ? 'pending' : 'published'}
                      onClick={() => jumpToSpotlight(item.fragrance.slug)}
                      title={`Spotlight ${item.fragrance.name}`}
                      aria-label={`Spotlight ${item.fragrance.house.name} ${item.fragrance.name} (${item.bottleFormat}${isPending ? ', Pending' : ''})`}
                    >
                      <ShelfArtifact
                        entry={item}
                        variant="tray"
                        goldCap={idx % 2 === 1}
                      />
                      {isPending ? (
                        <span className="pending-pill is-tray" data-pending-badge="true">
                          Pending
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
              <div className="sculpted-tray-dish" aria-hidden="true" />
            </div>

            <div className="tray-curve-block">
              <svg
                className="tray-curve-svg"
                viewBox="0 0 320 40"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M 16 6 Q 160 40 304 6"
                  stroke="#CBD7D9"
                  strokeWidth="1.25"
                  fill="none"
                />
                <line
                  x1="52"
                  y1="12"
                  x2="48"
                  y2="21"
                  stroke={tickColors[0]}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <line
                  x1="122"
                  y1="20"
                  x2="120"
                  y2="29"
                  stroke={tickColors[1]}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <line
                  x1="198"
                  y1="20"
                  x2="200"
                  y2="29"
                  stroke={tickColors[2]}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <line
                  x1="268"
                  y1="12"
                  x2="272"
                  y2="21"
                  stroke={tickColors[3]}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </svg>
              <span className="tray-curve-label">
                Signature Tray · {trayItems.length} of {filteredEntries.length} {tab}
              </span>
            </div>
          </div>

          <div className="tray-archive-drawer">
            <div className="archive-head">
              <strong>Full Archive</strong>
              <span className="tabular">
                · Owned {liveCounts.Owned} · Wishlist {liveCounts.Wishlist} · Tried {liveCounts.Tried}
              </span>
            </div>

            <div className="archive-rail">
              {localEntries.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className="archive-card"
                  data-archive-entry={entry.fragrance.slug}
                  onClick={() => jumpToSpotlight(entry.fragrance.slug, entry.status)}
                >
                  <div className="archive-thumb">
                    <ShelfArtifact entry={entry} variant="archive" />
                  </div>
                  <div className="archive-house">{entry.fragrance.house.name}</div>
                  <div className="archive-title">{entry.fragrance.name}</div>
                  <div className="archive-status">
                    {entry.fragrance.catalogStatus === 'pending' ? (
                      <>
                        <span className="pending-pill is-inline" data-pending-badge="true">
                          Pending
                        </span>{' '}
                        ·{' '}
                      </>
                    ) : null}
                    {entry.status} · {entry.bottleFormat}
                  </div>
                </button>
              ))}
            </div>

            <div className="tray-balance-bar">
              <div className="balance-track" aria-hidden="true">
                <span style={{ flex: Math.max(0.5, heatCount), backgroundColor: '#C2572A' }} />
                <span style={{ flex: Math.max(0.5, officeCount), backgroundColor: '#0E5B63' }} />
                <span style={{ flex: Math.max(0.5, nightCount), backgroundColor: '#4B3D5C' }} />
              </div>
              <span className="balance-legend mono-num">
                Owned PH balance · Heat {heatCount} · Office {officeCount} · Night {nightCount}
              </span>
            </div>
          </div>
        </section>
      );
    }

    // SPOTLIGHT MODE
    const activeIndex = Math.max(
      0,
      filteredEntries.findIndex((entry) => entry.fragrance.slug === selectedSlug),
    );
    const activeEntry = filteredEntries[activeIndex] ?? filteredEntries[0];
    const heroAura =
      activeEntry.fragrance.accords.length > 0
        ? liveBreakdown.dominantAccords.find((a) => a.accord === activeEntry.fragrance.accords[0])
            ?.color ?? '#9B8566'
        : '#9B8566';
    const activePrivateNote = isOwner ? (localPrivateNotes[activeEntry.id] ?? null) : null;
    const topNotes = getFlatTopNotes(activeEntry.fragrance.notes, 4).join(' · ');
    const pairedEntries = activeEntry.pairedShelfSlugs
      .map((slug) => entryBySlug.get(slug))
      .filter((item): item is PublicShelfEntry => Boolean(item));
    const prevEntry = activeIndex > 0 ? filteredEntries[activeIndex - 1] : null;
    const nextEntry =
      activeIndex < filteredEntries.length - 1 ? filteredEntries[activeIndex + 1] : null;

    return (
      <section
        className="spotlight-canvas"
        data-shelf-mode="spotlight"
        aria-label="Hero Spotlight Shelf"
      >
        <div className="spotlight-main-wrap">
          <div
            className="c-hero-stage"
            style={{ '--hero-aura': heroAura } as React.CSSProperties}
          >
            <div className="c-hero-figure">
              <ShelfArtifact entry={activeEntry} variant="hero" />
            </div>
            <div className="c-floating-plinth" aria-hidden="true" />
          </div>

          <div className="c-dossier">
            <div className="c-house-header-row">
              {activeEntry.fragrance.house.catalogStatus === 'pending' ? (
                <span className="c-house-link is-pending-house">
                  {activeEntry.fragrance.house.name}
                </span>
              ) : (
                <Link
                  href={`/houses/${activeEntry.fragrance.house.slug}`}
                  className="c-house-link"
                  prefetch={false}
                >
                  {activeEntry.fragrance.house.name}
                </Link>
              )}
              {activeEntry.fragrance.catalogStatus === 'pending' ? (
                <span className="pending-pill is-spotlight" data-pending-badge="true">
                  <Clock size={11} weight="light" aria-hidden="true" />
                  <span>Pending</span>
                </span>
              ) : null}
            </div>
            <div className="c-title-row">
              <h2 className="c-title">{activeEntry.fragrance.name}</h2>
              {activeEntry.personalRating ? (
                <ScoreRing
                  score={activeEntry.personalRating}
                  scale="5"
                  size="sm"
                  ariaLabel={`Personal rating ${activeEntry.personalRating} out of 5`}
                />
              ) : null}
            </div>
            <div className="c-meta mono-num">
              {activeEntry.status} · {activeEntry.bottleFormat}
              {activeEntry.personalRating ? ` · ${activeEntry.personalRating}/5` : ''} ·{' '}
              {activeEntry.fragrance.concentration}
              {activeEntry.fragrance.priceTier ? ` · ${activeEntry.fragrance.priceTier}` : ''}
            </div>

            {activeEntry.fragrance.catalogStatus === 'pending' ? (
              <div className="c-pending-notice" data-pending-notice="true">
                Pending moderation — visible only on your Shelf until approved. Public catalog
                search and other visitors cannot view this entry yet.
              </div>
            ) : null}

            <div className="c-tags">
              {activeEntry.fragrance.inferredWearContexts.map((ctx) => (
                <span key={ctx} className="c-tag">
                  {ctx}
                </span>
              ))}
            </div>

            {/* Public catalog editorial description & notes only (never privateNote). */}
            <div className="c-catalog-desc">
              <p>{activeEntry.fragrance.description}</p>
              {topNotes ? <span className="c-catalog-notes-line">Notes: {topNotes}</span> : null}
            </div>

            {activePrivateNote ? (
              <div className="c-private-note" data-owner-private-note="true">
                <div className="c-private-note-head">
                  <LockSimple size={12} weight="light" aria-hidden="true" />
                  <span>Private note · only you</span>
                </div>
                <p className="c-private-note-text">{activePrivateNote}</p>
              </div>
            ) : null}

            {pairedEntries.length > 0 ? (
              <div className="paired-strip">
                <span>Dupe pair on this Shelf:</span>
                {pairedEntries.map((paired) => (
                  <button
                    key={paired.id}
                    type="button"
                    className="paired-jump"
                    onClick={() => jumpToSpotlight(paired.fragrance.slug, paired.status)}
                  >
                    {paired.fragrance.house.name} {paired.fragrance.name}
                  </button>
                ))}
              </div>
            ) : null}

            <div className="c-actions">
              <div className="reorder-group" role="group" aria-label="Step through Shelf rail">
                <button
                  type="button"
                  className="reorder-btn"
                  disabled={!prevEntry}
                  onClick={() => prevEntry && selectSpotlightEntry(prevEntry.fragrance.slug)}
                  aria-label="Previous fragrance on Shelf"
                >
                  <ArrowLeft size={14} weight="light" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="reorder-btn"
                  disabled={!nextEntry}
                  onClick={() => nextEntry && selectSpotlightEntry(nextEntry.fragrance.slug)}
                  aria-label="Next fragrance on Shelf"
                >
                  <ArrowRight size={14} weight="light" aria-hidden="true" />
                </button>
              </div>
              {isOwner ? (
                <button
                  type="button"
                  className="btn-secondary c-edit-btn"
                  onClick={() => openEditSheet(activeEntry)}
                >
                  <PencilSimple size={14} weight="light" aria-hidden="true" />
                  <span>Edit Entry</span>
                </button>
              ) : null}
              {activeEntry.fragrance.catalogStatus !== 'pending' ? (
                <Link
                  href={`/fragrances/${activeEntry.fragrance.slug}`}
                  className="btn-primary"
                  prefetch={false}
                >
                  Full Detail →
                </Link>
              ) : null}
            </div>
          </div>
        </div>

        <div className="c-rail-section" aria-label="Shelf rail">
          <div className="c-rail-inner">
            <div className="c-rail-bottles">
              {filteredEntries.map((item) => {
                const isActive = item.fragrance.slug === activeEntry.fragrance.slug;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="c-rail-btn"
                    data-rail-entry={item.fragrance.slug}
                    aria-current={isActive ? 'true' : undefined}
                    onClick={() => selectSpotlightEntry(item.fragrance.slug)}
                    title={item.fragrance.name}
                    aria-label={`Inspect ${item.fragrance.house.name} ${item.fragrance.name}`}
                  >
                    <ShelfArtifact entry={item} variant="rail" />
                  </button>
                );
              })}
            </div>
            <div className="c-rail-plank" aria-hidden="true">
              {filteredEntries.map((item) => (
                <div
                  key={`${item.id}-line`}
                  className={`c-rail-underline ${
                    item.fragrance.slug === activeEntry.fragrance.slug ? 'is-active' : ''
                  }`.trim()}
                />
              ))}
            </div>
            <div className="c-rail-labels">
              {filteredEntries.map((item, idx) => {
                const isActive = item.fragrance.slug === activeEntry.fragrance.slug;
                return (
                  <button
                    key={`${item.id}-lbl`}
                    type="button"
                    className={`c-rail-lbl ${isActive ? 'is-active' : ''}`.trim()}
                    onClick={() => selectSpotlightEntry(item.fragrance.slug)}
                  >
                    <span className="c-rail-num tabular">
                      {String(idx + 1).padStart(2, '0')}.
                    </span>
                    <span className="c-rail-name">{item.fragrance.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <Tabs.Root
      value={activeTab}
      onValueChange={(value) => {
        if (typeof value === 'string' && (SHELF_STATUSES as readonly string[]).includes(value)) {
          handleTabChange(value as ShelfStatus);
        }
      }}
      className="shelf-shell"
    >
      <header className="shelf-abc-header">
        <div className="shelf-abc-top">
          <div className="shelf-profile-identity">
            <div className="shelf-handle-group">
              <h1 className="shelf-handle-title">{displayHandle}</h1>
              <span className="shelf-display-inline">{collector.displayName}</span>
            </div>
            <div className="shelf-header-meta-row">
              {collector.location ? (
                <span className="shelf-header-location">
                  <MapPin size={13} weight="light" aria-hidden="true" />
                  <span>{collector.location}</span>
                </span>
              ) : null}
              <div className="shelf-stats-strip" aria-label="Collector Shelf totals">
                <span className="shelf-stat-chip is-owned">
                  <span className="shelf-stat-val">{liveCounts.Owned}</span>
                  <span>Owned</span>
                </span>
                <span className="shelf-stat-chip">
                  <span className="shelf-stat-val">{liveCounts.Wishlist}</span>
                  <span>Wishlist</span>
                </span>
                <span className="shelf-stat-chip">
                  <span className="shelf-stat-val">{liveCounts.Tried}</span>
                  <span>Tried</span>
                </span>
              </div>
            </div>
          </div>

          <div className="shelf-top-right">
            <span className="shelf-counts-inline tabular">
              {liveCounts.Owned} Owned · {liveCounts.Wishlist} Wishlist · {liveCounts.Tried} Tried
            </span>
            {isOwner ? (
              <>
                <Link href="/catalog" className="share-pill-btn is-accent shelf-add-link" prefetch={false}>
                  <Plus size={14} weight="light" aria-hidden="true" />
                  <span>Add</span>
                </Link>
                <button
                  type="button"
                  className="share-pill-btn"
                  data-submit-fragrance-trigger="true"
                  onClick={openSubmitSheet}
                >
                  <span>Submit missing</span>
                </button>
              </>
            ) : null}
            <a
              href={ogCardHref}
              target="_blank"
              rel="noopener noreferrer"
              className="share-pill-btn"
            >
              <ImageSquare size={14} weight="light" aria-hidden="true" />
              <span>Share Card</span>
            </a>
            <button
              type="button"
              className={`share-pill-btn ${isOwner ? '' : 'is-accent'}`.trim()}
              onClick={handleShareClick}
            >
              {justCopied ? (
                <Check size={14} weight="light" aria-hidden="true" />
              ) : (
                <ShareNetwork size={14} weight="light" aria-hidden="true" />
              )}
              <span>{justCopied ? 'Copied' : 'Share'}</span>
            </button>
          </div>
        </div>

        <div className="shelf-abc-navrow">
          <Tabs.List className="pill-tabs" aria-label="Shelf status">
            {SHELF_STATUSES.map((status) => (
              <Tabs.Tab key={status} value={status} className="pill-tab">
                {status} <span className="pill-tab-count tabular">{liveCounts[status]}</span>
              </Tabs.Tab>
            ))}
          </Tabs.List>

          <div className="shelf-controls-right">
            {showFormatFilter ? (
              <>
                <div className="format-filter-group" role="group" aria-label="Bottle Format filter">
                  {FORMAT_FILTERS.map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      className="format-filter-btn"
                      aria-pressed={formatFilter === fmt}
                      onClick={() => handleFormatChange(fmt)}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>

                <div className="format-filter-select-wrap">
                  <Select.Root
                    value={formatFilter}
                    onValueChange={(nextValue) => {
                      if (
                        typeof nextValue === 'string' &&
                        (FORMAT_FILTERS as readonly string[]).includes(nextValue)
                      ) {
                        handleFormatChange(nextValue as FormatFilter);
                      }
                    }}
                  >
                    <Select.Trigger
                      className="facet-select-trigger shelf-format-select-trigger"
                      aria-label="Bottle Format filter"
                      data-shelf-format-select="true"
                    >
                      <Select.Value>
                        {() => (formatFilter === 'All' ? 'All Formats' : formatFilter)}
                      </Select.Value>
                      <Select.Icon aria-hidden="true">
                        <CaretDown size={12} weight="light" />
                      </Select.Icon>
                    </Select.Trigger>
                    <Select.Portal>
                      <Select.Positioner
                        className="facet-select-positioner"
                        sideOffset={4}
                        align="start"
                      >
                        <Select.Popup className="facet-select-popup">
                          <Select.List>
                            {FORMAT_FILTERS.map((fmt) => (
                              <Select.Item
                                key={fmt}
                                value={fmt}
                                className="facet-select-item"
                              >
                                <Select.ItemText>
                                  {fmt === 'All' ? 'All Formats' : fmt}
                                </Select.ItemText>
                                <Select.ItemIndicator>
                                  <Check size={13} weight="light" />
                                </Select.ItemIndicator>
                              </Select.Item>
                            ))}
                          </Select.List>
                        </Select.Popup>
                      </Select.Positioner>
                    </Select.Portal>
                  </Select.Root>
                </div>
              </>
            ) : null}

            <div className="mode-switch" role="group" aria-label="Shelf layout">
              {SHELF_MODE_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className="mode-btn"
                  aria-pressed={activeMode === option.value}
                  onClick={() => handleModeChange(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      {topSignatureEntries.length > 0 ? (
        <section
          className="shelf-signature-showcase"
          aria-label="Top-4 Signature Rotation"
        >
          <div className="shelf-signature-head">
            <h2 className="shelf-signature-title">Signature Rotation</h2>
            <span className="shelf-signature-sub mono-num">
              Top {topSignatureEntries.length}
            </span>
          </div>
          <div className="shelf-signature-grid">
            {topSignatureEntries.map((entry, idx) => (
              <button
                key={`sig-${entry.id}`}
                type="button"
                className="shelf-signature-card"
                onClick={() => jumpToSpotlight(entry.fragrance.slug, entry.status)}
                aria-label={`Open ${entry.fragrance.house.name} ${entry.fragrance.name} in Spotlight`}
              >
                <div className="shelf-signature-plinth">
                  <ShelfArtifact
                    entry={entry}
                    variant="archive"
                    goldCap={idx % 2 === 1}
                  />
                </div>
                <div className="shelf-signature-info">
                  <span className="shelf-signature-house">{entry.fragrance.house.name}</span>
                  <span className="shelf-signature-name">{entry.fragrance.name}</span>
                  <div className="shelf-signature-format-row">
                    <span className="shelf-format-tag">{entry.bottleFormat}</span>
                    {entry.personalRating ? (
                      <span className="shelf-signature-rating">
                        {entry.personalRating}/5
                      </span>
                    ) : null}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {SHELF_STATUSES.map((status) => (
        <Tabs.Panel key={status} value={status} className="shelf-tab-panel">
          {renderPanelContent(status)}
        </Tabs.Panel>
      ))}

      {isOwner && editingEntry ? (
        <LazyShelfEntrySheet
          open={editSheetOpen}
          onOpenChange={setEditSheetOpen}
          fragrance={{
            id: editingEntry.fragrance.id,
            slug: editingEntry.fragrance.slug,
            name: editingEntry.fragrance.name,
            houseName: editingEntry.fragrance.house.name,
          }}
          existingEntry={{
            id: editingEntry.id,
            fragranceId: editingEntry.fragrance.id,
            status: editingEntry.status,
            bottleFormat: editingEntry.bottleFormat,
            personalRating: editingEntry.personalRating,
          }}
          initialPrivateNote={localPrivateNotes[editingEntry.id] ?? null}
          initialPrivateNoteLoaded
          onSaved={handleEntrySaved}
          onRemoved={handleEntryRemoved}
        />
      ) : null}
      {isOwner && submitSheetMounted ? (
        <LazySubmitFragranceSheet
          open={submitSheetOpen}
          onOpenChange={setSubmitSheetOpen}
          onSubmitted={handleSubmissionCreated}
        />
      ) : null}
    </Tabs.Root>
  );
}
