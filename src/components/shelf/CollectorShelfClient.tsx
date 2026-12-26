'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Tabs } from '@base-ui/react/tabs';
import { Toast } from '@base-ui/react/toast';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ShareNetwork,
  X,
} from '@phosphor-icons/react';
import { ShelfArtifact } from '@/components/shelf/ShelfArtifact';
import { getFlatTopNotes } from '@/domain/catalog';
import {
  BOTTLE_FORMATS,
  SHELF_STATUSES,
  WALL_CLIMATE_OPTIONS,
  buildPublicShelfHref,
  formatCollectorHandle,
  getWallMood,
  type BottleFormat,
  type OwnedShelfBreakdown,
  type PublicCollectorProfile,
  type PublicShelfEntry,
  type ShelfStatus,
  type ShelfStatusCounts,
  type ShelfViewMode,
  type WallClimateFilter,
} from '@/domain/shelf';

type CollectorShelfClientProps = {
  collector: PublicCollectorProfile;
  entries: PublicShelfEntry[];
  counts: ShelfStatusCounts;
  breakdown: OwnedShelfBreakdown;
  initialMode: ShelfViewMode;
  initialTab: ShelfStatus;
  initialFormat: BottleFormat | 'All';
  initialClimate: WallClimateFilter;
  initialEntrySlug: string | null;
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

function ShelfToastViewport() {
  const { toasts } = Toast.useToastManager();

  return (
    <Toast.Portal>
      <Toast.Viewport className="shelf-toast-viewport" aria-label="Notifications">
        {toasts.map((toast) => (
          <Toast.Root key={toast.id} toast={toast} className="shelf-toast-root">
            <Toast.Content className="shelf-toast-content">
              <div className="shelf-toast-text">
                {toast.title ? (
                  <Toast.Title className="shelf-toast-title">{toast.title}</Toast.Title>
                ) : null}
                {toast.description ? (
                  <Toast.Description className="shelf-toast-description">
                    {toast.description}
                  </Toast.Description>
                ) : null}
              </div>
              <Toast.Close className="shelf-toast-close" aria-label="Dismiss notification">
                <X size={14} weight="light" aria-hidden="true" />
              </Toast.Close>
            </Toast.Content>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  );
}

function CollectorShelfInner({
  collector,
  entries,
  counts,
  breakdown,
  initialMode,
  initialTab,
  initialFormat,
  initialClimate,
  initialEntrySlug,
}: CollectorShelfClientProps) {
  const toastManager = Toast.useToastManager();
  const [activeTab, setActiveTab] = useState<ShelfStatus>(initialTab);
  const [activeMode, setActiveMode] = useState<ShelfViewMode>(initialMode);
  const [formatFilter, setFormatFilter] = useState<FormatFilter>(initialFormat);
  const [climateFilter, setClimateFilter] = useState<WallClimateFilter>(initialClimate);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(initialEntrySlug);
  const [justCopied, setJustCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const displayHandle = formatCollectorHandle(collector.handle);

  const entryBySlug = useMemo(() => {
    const map = new Map<string, PublicShelfEntry>();
    for (const entry of entries) {
      map.set(entry.fragrance.slug, entry);
    }
    return map;
  }, [entries]);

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

  function renderPanelContent(tab: ShelfStatus) {
    const tabEntries = entries.filter((entry) => entry.status === tab);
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

                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`wall-unit ${formatClass} ${matchesClimate ? '' : 'is-dimmed'}`.trim()}
                          data-shelf-entry={item.fragrance.slug}
                          data-bottle-format={item.bottleFormat}
                          data-climate-match={matchesClimate ? 'true' : 'false'}
                          onClick={() => jumpToSpotlight(item.fragrance.slug)}
                          title={`Spotlight ${item.fragrance.name}`}
                          aria-label={`Spotlight ${item.fragrance.house.name} ${item.fragrance.name} (${item.bottleFormat})`}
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
                      return (
                        <div
                          key={`${item.id}-caption`}
                          className={`slab-caption ${matchesClimate ? '' : 'is-dimmed'}`.trim()}
                        >
                          {formatCaptionLabel(item)}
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

      const tickColors = breakdown.dominantAccords
        .slice(0, 4)
        .map((item) => item.color);
      while (tickColors.length < 4) {
        tickColors.push('#9B958B');
      }

      const wearCountFor = (context: string) =>
        breakdown.wearContextCoverage.find((item) => item.context === context)?.count ?? 0;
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
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`wall-unit ${formatClass}`.trim()}
                      data-shelf-entry={item.fragrance.slug}
                      data-bottle-format={item.bottleFormat}
                      onClick={() => jumpToSpotlight(item.fragrance.slug)}
                      title={`Spotlight ${item.fragrance.name}`}
                      aria-label={`Spotlight ${item.fragrance.house.name} ${item.fragrance.name} (${item.bottleFormat})`}
                    >
                      <ShelfArtifact
                        entry={item}
                        variant="tray"
                        goldCap={idx % 2 === 1}
                      />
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
                  stroke="#CFCBC2"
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
                · Owned {counts.Owned} · Wishlist {counts.Wishlist} · Tried {counts.Tried}
              </span>
            </div>

            <div className="archive-rail">
              {entries.map((entry) => (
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
                    {entry.status} · {entry.bottleFormat}
                  </div>
                </button>
              ))}
            </div>

            <div className="tray-balance-bar">
              <div className="balance-track" aria-hidden="true">
                <span style={{ flex: Math.max(0.5, heatCount), backgroundColor: '#8E4A2B' }} />
                <span style={{ flex: Math.max(0.5, officeCount), backgroundColor: '#2A5B63' }} />
                <span style={{ flex: Math.max(0.5, nightCount), backgroundColor: '#4B3D5C' }} />
              </div>
              <span className="balance-legend tabular">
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
        ? breakdown.dominantAccords.find((a) => a.accord === activeEntry.fragrance.accords[0])
            ?.color ?? '#9B8566'
        : '#9B8566';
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
            <Link
              href={`/houses/${activeEntry.fragrance.house.slug}`}
              className="c-house-link"
              prefetch={false}
            >
              {activeEntry.fragrance.house.name}
            </Link>
            <h2 className="c-title">{activeEntry.fragrance.name}</h2>
            <div className="c-meta tabular">
              {activeEntry.status} · {activeEntry.bottleFormat}
              {activeEntry.personalRating ? ` · ${activeEntry.personalRating}/5` : ''} ·{' '}
              {activeEntry.fragrance.concentration} · {activeEntry.fragrance.priceTier}
            </div>

            <div className="c-tags">
              {activeEntry.fragrance.inferredWearContexts.map((ctx) => (
                <span key={ctx} className="c-tag">
                  {ctx}
                </span>
              ))}
            </div>

            {/* Public catalog editorial description & notes only (never privateNote). */}
            <blockquote className="c-quote-note">
              <p>{activeEntry.fragrance.description}</p>
              {topNotes ? <span className="c-quote-notes-line">Notes: {topNotes}</span> : null}
            </blockquote>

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
              <Link
                href={`/fragrances/${activeEntry.fragrance.slug}`}
                className="btn-primary"
                prefetch={false}
              >
                Full Detail →
              </Link>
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
          <div className="shelf-handle-group">
            <h1 className="shelf-handle-title">{displayHandle}</h1>
            <span className="shelf-display-inline">{collector.displayName}</span>
          </div>

          <div className="shelf-top-right">
            <span className="shelf-counts-inline tabular">
              {counts.Owned} Owned · {counts.Wishlist} Wishlist · {counts.Tried} Tried
            </span>
            <button
              type="button"
              className="share-pill-btn"
              onClick={handleShareClick}
            >
              {justCopied ? (
                <Check size={13} weight="bold" aria-hidden="true" />
              ) : (
                <ShareNetwork size={13} weight="light" aria-hidden="true" />
              )}
              <span>{justCopied ? 'Copied' : 'Share'}</span>
            </button>
          </div>
        </div>

        <div className="shelf-abc-navrow">
          <Tabs.List className="pill-tabs" aria-label="Shelf status">
            {SHELF_STATUSES.map((status) => (
              <Tabs.Tab key={status} value={status} className="pill-tab">
                {status} <span className="pill-tab-count tabular">{counts[status]}</span>
              </Tabs.Tab>
            ))}
          </Tabs.List>

          <div className="shelf-controls-right">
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

      {SHELF_STATUSES.map((status) => (
        <Tabs.Panel key={status} value={status} className="shelf-tab-panel">
          {renderPanelContent(status)}
        </Tabs.Panel>
      ))}
    </Tabs.Root>
  );
}

export function CollectorShelfClient(props: CollectorShelfClientProps) {
  return (
    <Toast.Provider timeout={3200} limit={2}>
      <CollectorShelfInner {...props} />
      <ShelfToastViewport />
    </Toast.Provider>
  );
}
