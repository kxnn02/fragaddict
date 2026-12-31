'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { Toast } from '@base-ui/react/toast';
import {
  ArrowSquareOut,
  Check,
  ClockCounterClockwise,
  EyeSlash,
  Flag,
  GitMerge,
  MagnifyingGlass,
  PencilSimple,
  ShieldCheck,
  UsersThree,
  X,
} from '@phosphor-icons/react';
import { AdminRolesPanel } from '@/components/admin/AdminRolesPanel';
import { BeliPlinth } from '@/components/ui/BeliPlinth';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import type { CatalogAutocompleteItem } from '@/db/queries/catalog';
import {
  MODERATION_ACTION_LABELS,
  type AdminCollectorSummary,
  type AdminFlaggedReportItem,
  type AdminPendingSubmissionItem,
  type AdminQueueSnapshot,
  type AdminReportAction,
  type AdminReportType,
  type ModerationAction,
} from '@/domain/admin';
import {
  CONCENTRATIONS,
  PRICE_TIERS,
  getFlatTopNotes,
  type Concentration,
  type PriceTier,
} from '@/domain/catalog';
import { normalizeSearchQuery } from '@/domain/catalog-search';
import type { PublishedHouseOption } from '@/domain/submissions';

export type AdminQueueClientProps = {
  adminCollectorId: string;
  adminHandle: string;
  initialQueue: AdminQueueSnapshot;
  initialAdmins: AdminCollectorSummary[];
  publishedHouses: PublishedHouseOption[];
  defaultCanonicalOptions: CatalogAutocompleteItem[];
};

type AdminTab = 'submissions' | 'reports' | 'roles' | 'audit';

const REPORT_TYPE_LABELS: Record<AdminReportType, string> = {
  review: 'Review',
  rec_request: 'Rec Request',
  rec_reply: 'Rec Reply',
};

function formatShortTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-PH', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function getAuditActionTone(action: ModerationAction): string {
  if (
    action === 'approve_submission' ||
    action === 'edit_approve_submission' ||
    action === 'grant_admin_role'
  ) {
    return 'is-approve';
  }
  if (action === 'merge_submission') {
    return 'is-merge';
  }
  if (
    action === 'reject_submission' ||
    action === 'hide_review' ||
    action === 'hide_rec_request' ||
    action === 'hide_rec_reply' ||
    action === 'revoke_admin_role'
  ) {
    return 'is-destructive';
  }
  return '';
}

export function AdminQueueClient({
  adminCollectorId,
  adminHandle,
  initialQueue,
  initialAdmins,
  publishedHouses,
  defaultCanonicalOptions,
}: AdminQueueClientProps) {
  const toastManager = Toast.useToastManager();
  const lastToastIdRef = useRef<string | null>(null);
  const showToast = (title: string) => {
    if (lastToastIdRef.current) {
      toastManager.close(lastToastIdRef.current);
    }
    lastToastIdRef.current = toastManager.add({ title, timeout: 2200 });
  };
  const formIdPrefix = useId().replace(/:/g, '');

  const [queue, setQueue] = useState<AdminQueueSnapshot>(initialQueue);
  const [prevInitialQueue, setPrevInitialQueue] =
    useState<AdminQueueSnapshot>(initialQueue);
  if (initialQueue !== prevInitialQueue) {
    setPrevInitialQueue(initialQueue);
    setQueue(initialQueue);
  }
  const [admins, setAdmins] = useState<AdminCollectorSummary[]>(initialAdmins);
  const [prevInitialAdmins, setPrevInitialAdmins] =
    useState<AdminCollectorSummary[]>(initialAdmins);
  if (initialAdmins !== prevInitialAdmins) {
    setPrevInitialAdmins(initialAdmins);
    setAdmins(initialAdmins);
  }
  const [activeTab, setActiveTab] = useState<AdminTab>('submissions');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  // Edit & Approve sheet state (Contract #7: never unmount ResponsiveSheet on close)
  const [editSheetOpen, setEditSheetOpen] = useState(false);
  const [editingSubmission, setEditingSubmission] =
    useState<AdminPendingSubmissionItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editHouseId, setEditHouseId] = useState('');
  const [editConcentration, setEditConcentration] = useState<Concentration>('EDP');
  const [editPriceTier, setEditPriceTier] = useState<PriceTier | ''>('');
  const [editLaunchYear, setEditLaunchYear] = useState('');
  const [editAccords, setEditAccords] = useState('');
  const [editAliases, setEditAliases] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editNeedsSpotCheck, setEditNeedsSpotCheck] = useState(false);
  const [editSpotCheckNote, setEditSpotCheckNote] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  // Merge sheet state
  const [mergeSheetOpen, setMergeSheetOpen] = useState(false);
  const [mergingSubmission, setMergingSubmission] =
    useState<AdminPendingSubmissionItem | null>(null);
  const [mergeQuery, setMergeQuery] = useState('');
  const [mergeCandidates, setMergeCandidates] = useState<CatalogAutocompleteItem[]>(
    defaultCanonicalOptions,
  );
  const [mergeSearching, setMergeSearching] = useState(false);
  const [selectedTarget, setSelectedTarget] = useState<CatalogAutocompleteItem | null>(
    null,
  );
  const [mergeNote, setMergeNote] = useState('');
  const [mergeError, setMergeError] = useState<string | null>(null);
  const mergeAbortRef = useRef<AbortController | null>(null);
  const mergeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reject sheet state
  const [rejectSheetOpen, setRejectSheetOpen] = useState(false);
  const [rejectingSubmission, setRejectingSubmission] =
    useState<AdminPendingSubmissionItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (mergeTimerRef.current) clearTimeout(mergeTimerRef.current);
      if (mergeAbortRef.current) mergeAbortRef.current.abort();
    };
  }, []);

  async function refreshQueue() {
    const res = await fetch('/api/admin/queue', { cache: 'no-store' });
    if (res.ok) {
      const next = (await res.json()) as AdminQueueSnapshot;
      setQueue(next);
    }
  }

  async function handleQuickApprove(item: AdminPendingSubmissionItem) {
    const key = `approve:${item.id}`;
    if (busyKey) return;
    setBusyKey(key);
    setBannerError(null);

    try {
      const res = await fetch(`/api/admin/submissions/${item.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => null)) as {
        slug?: string;
        error?: string;
      } | null;

      if (!res.ok) {
        setBannerError(data?.error ?? 'Failed to approve submission.');
        return;
      }

      showToast(`Published ${item.name} to the public catalog.`);
      await refreshQueue();
    } catch {
      setBannerError('Network error while approving submission.');
    } finally {
      setBusyKey(null);
    }
  }

  function openEditSheet(item: AdminPendingSubmissionItem) {
    setEditingSubmission(item);
    setEditName(item.name);
    setEditHouseId(item.house.status === 'published' ? item.house.id : '');
    setEditConcentration(item.concentration);
    setEditPriceTier(item.priceTier ?? '');
    setEditLaunchYear(item.launchYear ? String(item.launchYear) : '');
    setEditAccords(item.accords.join(', '));
    setEditAliases(item.aliases.join(', '));
    setEditDescription(item.description);
    setEditNeedsSpotCheck(item.needsSpotCheck);
    setEditSpotCheckNote(item.spotCheckNote ?? '');
    setEditNote('');
    setEditError(null);
    setEditSheetOpen(true);
  }

  async function handleEditApproveSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingSubmission || busyKey) return;

    setBusyKey(`edit:${editingSubmission.id}`);
    setEditError(null);

    const parsedYear = editLaunchYear.trim() ? Number(editLaunchYear.trim()) : null;
    if (
      parsedYear !== null &&
      (!Number.isInteger(parsedYear) || parsedYear < 1700 || parsedYear > 2100)
    ) {
      setEditError('Launch year must be a valid 4-digit year.');
      setBusyKey(null);
      return;
    }

    const accordsList = editAccords
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const aliasesList = editAliases
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload: Record<string, unknown> = {
      name: editName.trim(),
      concentration: editConcentration,
      priceTier: editPriceTier || null,
      launchYear: parsedYear,
      accords: accordsList,
      aliases: aliasesList,
      description: editDescription.trim(),
      needsSpotCheck: editNeedsSpotCheck,
      spotCheckNote: editNeedsSpotCheck ? editSpotCheckNote.trim() || null : null,
      note: editNote.trim() || undefined,
    };

    if (editHouseId && editHouseId !== editingSubmission.house.id) {
      payload.houseId = editHouseId;
    }

    try {
      const res = await fetch(
        `/api/admin/submissions/${editingSubmission.id}/approve`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!res.ok) {
        setEditError(data?.error ?? 'Failed to save and publish submission.');
        return;
      }

      setEditSheetOpen(false);
      showToast(`Edited and published ${editName.trim() || editingSubmission.name}.`);
      await refreshQueue();
    } catch {
      setEditError('Network error while publishing submission.');
    } finally {
      setBusyKey(null);
    }
  }

  function openMergeSheet(item: AdminPendingSubmissionItem) {
    setMergingSubmission(item);
    setMergeQuery('');
    setMergeCandidates(defaultCanonicalOptions);
    setSelectedTarget(null);
    setMergeNote('');
    setMergeError(null);
    setMergeSheetOpen(true);
  }

  function handleMergeSearchChange(nextValue: string) {
    setMergeQuery(nextValue);
    if (mergeTimerRef.current) clearTimeout(mergeTimerRef.current);
    if (mergeAbortRef.current) mergeAbortRef.current.abort();

    const normalized = normalizeSearchQuery(nextValue);
    if (!normalized) {
      setMergeCandidates(defaultCanonicalOptions);
      setMergeSearching(false);
      return;
    }

    setMergeSearching(true);
    mergeTimerRef.current = setTimeout(async () => {
      const controller = new AbortController();
      mergeAbortRef.current = controller;
      try {
        const res = await fetch(
          `/api/catalog/search?q=${encodeURIComponent(normalized)}&limit=8`,
          { signal: controller.signal },
        );
        if (!res.ok) {
          setMergeCandidates([]);
          return;
        }
        const data = (await res.json()) as { items?: CatalogAutocompleteItem[] };
        setMergeCandidates(Array.isArray(data.items) ? data.items : []);
      } catch (err) {
        if ((err as { name?: string }).name === 'AbortError') return;
        setMergeCandidates([]);
      } finally {
        setMergeSearching(false);
      }
    }, 150);
  }

  async function handleMergeSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mergingSubmission || !selectedTarget || busyKey) return;

    setBusyKey(`merge:${mergingSubmission.id}`);
    setMergeError(null);

    try {
      const res = await fetch(
        `/api/admin/submissions/${mergingSubmission.id}/merge`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            targetFragranceId: selectedTarget.id,
            note: mergeNote.trim() || undefined,
          }),
        },
      );
      const data = (await res.json().catch(() => null)) as {
        repointedShelfEntries?: number;
        dedupedShelfEntries?: number;
        repointedReviews?: number;
        error?: string;
      } | null;

      if (!res.ok) {
        setMergeError(data?.error ?? 'Failed to merge duplicate submission.');
        return;
      }

      setMergeSheetOpen(false);
      const repointed = (data?.repointedShelfEntries ?? 0) + (data?.dedupedShelfEntries ?? 0);
      showToast(
        `Merged into ${selectedTarget.name} (${repointed} Shelf ${repointed === 1 ? 'entry' : 'entries'} preserved).`,
      );
      await refreshQueue();
    } catch {
      setMergeError('Network error while merging submission.');
    } finally {
      setBusyKey(null);
    }
  }

  function openRejectSheet(item: AdminPendingSubmissionItem) {
    setRejectingSubmission(item);
    setRejectReason('');
    setRejectError(null);
    setRejectSheetOpen(true);
  }

  async function handleRejectSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rejectingSubmission || busyKey) return;

    setBusyKey(`reject:${rejectingSubmission.id}`);
    setRejectError(null);

    try {
      const res = await fetch(
        `/api/admin/submissions/${rejectingSubmission.id}/reject`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reason: rejectReason.trim() || undefined,
          }),
        },
      );
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!res.ok) {
        setRejectError(data?.error ?? 'Failed to reject submission.');
        return;
      }

      setRejectSheetOpen(false);
      showToast(`Rejected ${rejectingSubmission.name}.`);
      await refreshQueue();
    } catch {
      setRejectError('Network error while rejecting submission.');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleReportAction(
    report: AdminFlaggedReportItem,
    action: AdminReportAction,
  ) {
    const key = `report:${report.reportId}:${action}`;
    if (busyKey) return;
    setBusyKey(key);
    setBannerError(null);

    try {
      const res = await fetch(
        `/api/admin/reports/${report.reportType}/${report.reportId}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action }),
        },
      );
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!res.ok) {
        setBannerError(data?.error ?? 'Unable to process report.');
        return;
      }

      showToast(
        action === 'hide'
          ? `Hidden ${REPORT_TYPE_LABELS[report.reportType]} from public views.`
          : 'Dismissed report and kept content visible.',
      );
      await refreshQueue();
    } catch {
      setBannerError('Network error while moderating report.');
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <section className="admin-shell" aria-labelledby="admin-queue-heading">
      <header className="admin-header">
        <div className="admin-header-copy">
          <div className="admin-title-row">
            <h1 id="admin-queue-heading" className="admin-title">
              Moderation Queue
            </h1>
            <span className="admin-handle-badge">
              <ShieldCheck size={14} weight="light" aria-hidden="true" />
              <span>@{adminHandle}</span>
            </span>
          </div>
          <p className="admin-subtitle">
            Review pending Catalog Submissions, merge duplicates without breaking
            Collector Shelves, and resolve community abuse reports.
          </p>
        </div>

        <dl className="admin-stat-strip" aria-label="Queue summary">
          <div className="admin-stat-cell">
            <dt>Pending Submissions</dt>
            <dd data-testid="admin-count-submissions">
              {queue.counts.pendingSubmissions}
            </dd>
          </div>
          <div className="admin-stat-cell">
            <dt>Open Reports</dt>
            <dd data-testid="admin-count-reports">{queue.counts.openReports}</dd>
          </div>
          <div className="admin-stat-cell">
            <dt>Audit Records</dt>
            <dd data-testid="admin-count-audit">{queue.counts.recentAuditLogs}</dd>
          </div>
        </dl>
      </header>

      <div className="admin-tabs" role="tablist" aria-label="Moderation queue sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'submissions'}
          className={`admin-tab-pill ${activeTab === 'submissions' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('submissions')}
        >
          <span>Pending Submissions</span>
          <span className="admin-tab-count">{queue.counts.pendingSubmissions}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'reports'}
          className={`admin-tab-pill ${activeTab === 'reports' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('reports')}
        >
          <Flag size={14} weight="light" aria-hidden="true" />
          <span>Flagged Content</span>
          <span className="admin-tab-count">{queue.counts.openReports}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'roles'}
          className={`admin-tab-pill ${activeTab === 'roles' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('roles')}
        >
          <UsersThree size={14} weight="light" aria-hidden="true" />
          <span>Admin Roles</span>
          <span className="admin-tab-count" data-testid="admin-count-roles">
            {admins.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'audit'}
          className={`admin-tab-pill ${activeTab === 'audit' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('audit')}
        >
          <ClockCounterClockwise size={14} weight="light" aria-hidden="true" />
          <span>Audit Log</span>
          <span className="admin-tab-count">{queue.counts.recentAuditLogs}</span>
        </button>
      </div>

      {bannerError ? (
        <div className="admin-error-banner" role="alert">
          <span>{bannerError}</span>
          <button
            type="button"
            className="admin-error-dismiss"
            onClick={() => setBannerError(null)}
            aria-label="Dismiss error"
          >
            <X size={14} weight="light" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {activeTab === 'submissions' ? (
        <div className="admin-panel" role="tabpanel" aria-label="Pending Submissions">
          {queue.pendingSubmissions.length === 0 ? (
            <div className="admin-empty-state">
              <p className="admin-empty-title">No pending Catalog Submissions</p>
              <p className="admin-empty-copy">
                Every submitted Fragrance has been reviewed. New community submissions
                will appear here automatically.
              </p>
            </div>
          ) : (
            <ul className="admin-card-list">
              {queue.pendingSubmissions.map((item) => {
                const isBusy = busyKey !== null;
                return (
                  <li
                    key={item.id}
                    className="admin-submission-card"
                    data-testid="admin-submission-card"
                    data-submission-id={item.id}
                  >
                    <div className="admin-submission-media">
                      <BeliPlinth
                        name={item.name}
                        houseName={item.house.name}
                        imageUrl={item.imageUrl}
                        imageFraming={item.imageFraming}
                        accords={item.accords}
                        topNotes={getFlatTopNotes(item.notes, 3)}
                        size="card"
                        className="admin-submission-plinth"
                      />
                    </div>

                    <div className="admin-submission-body">
                      <div className="admin-meta-row">
                        <span className="admin-house-label">{item.house.name}</span>
                        {item.house.status === 'pending' ? (
                          <span className="admin-pending-pill">Proposed House</span>
                        ) : null}
                        <span className="admin-spec-chip admin-mono-chip">
                          {item.concentration}
                        </span>
                        {item.priceTier ? (
                          <span className="admin-spec-chip admin-mono-chip">
                            {item.priceTier}
                          </span>
                        ) : null}
                        <span className="admin-spec-chip admin-mono-chip">
                          {item.shelfEntryCount}{' '}
                          {item.shelfEntryCount === 1 ? 'Shelf' : 'Shelves'}
                        </span>
                      </div>

                      <h2 className="admin-submission-name">{item.name}</h2>

                      <p className="admin-submission-desc">{item.description}</p>

                      <div className="admin-submission-details">
                        {item.submitter ? (
                          <span>
                            Submitted by{' '}
                            <Link
                              href={`/@${item.submitter.handle}`}
                              className="admin-inline-link"
                            >
                              @{item.submitter.handle}
                            </Link>
                          </span>
                        ) : (
                          <span>Community submission</span>
                        )}
                        <span>·</span>
                        <span className="admin-timestamp">
                          {formatShortTimestamp(item.createdAt)}
                        </span>
                        {item.inspiredByTarget ? (
                          <>
                            <span>·</span>
                            <span>
                              Inspired by {item.inspiredByTarget.houseName}{' '}
                              {item.inspiredByTarget.name}
                            </span>
                          </>
                        ) : null}
                      </div>

                      {item.accords.length > 0 ? (
                        <div className="admin-accord-row">
                          {item.accords.map((accord) => (
                            <span key={accord} className="admin-accord-chip">
                              {accord}
                            </span>
                          ))}
                        </div>
                      ) : null}

                      <div className="admin-action-row">
                        <button
                          type="button"
                          className="admin-btn-primary"
                          disabled={isBusy}
                          onClick={() => handleQuickApprove(item)}
                        >
                          <Check size={15} weight="light" aria-hidden="true" />
                          <span>
                            {busyKey === `approve:${item.id}`
                              ? 'Publishing…'
                              : 'Approve'}
                          </span>
                        </button>

                        <button
                          type="button"
                          className="admin-btn-secondary"
                          disabled={isBusy}
                          onClick={() => openEditSheet(item)}
                        >
                          <PencilSimple size={15} weight="light" aria-hidden="true" />
                          <span>Edit &amp; Approve</span>
                        </button>

                        <button
                          type="button"
                          className="admin-btn-secondary"
                          disabled={isBusy}
                          onClick={() => openMergeSheet(item)}
                        >
                          <GitMerge size={15} weight="light" aria-hidden="true" />
                          <span>Merge Duplicate</span>
                        </button>

                        <button
                          type="button"
                          className="admin-btn-danger"
                          disabled={isBusy}
                          onClick={() => openRejectSheet(item)}
                        >
                          <X size={15} weight="light" aria-hidden="true" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}

      {activeTab === 'reports' ? (
        <div className="admin-panel" role="tabpanel" aria-label="Flagged Content">
          {queue.openReports.length === 0 ? (
            <div className="admin-empty-state">
              <p className="admin-empty-title">No open content reports</p>
              <p className="admin-empty-copy">
                Flagged Reviews, Rec Requests, and Rec Replies will appear here for
                moderator review.
              </p>
            </div>
          ) : (
            <ul className="admin-card-list">
              {queue.openReports.map((report) => {
                const isBusy = busyKey !== null;
                return (
                  <li
                    key={`${report.reportType}-${report.reportId}`}
                    className="admin-report-card"
                    data-testid="admin-report-card"
                    data-report-type={report.reportType}
                    data-report-id={report.reportId}
                  >
                    <div className="admin-meta-row">
                      <span className="admin-pending-pill">
                        {REPORT_TYPE_LABELS[report.reportType]}
                      </span>
                      <span className="admin-reason-chip">{report.reason}</span>
                      <span className="admin-spec-chip">{report.metaSummary}</span>
                    </div>

                    <div className="admin-report-head">
                      <h2 className="admin-report-context">{report.contextTitle}</h2>
                      <Link
                        href={report.contextHref}
                        className="admin-inline-link admin-ext-link"
                      >
                        <span>View context</span>
                        <ArrowSquareOut size={13} weight="light" aria-hidden="true" />
                      </Link>
                    </div>

                    <div className="admin-report-excerpt">
                      {report.excerpt}
                    </div>

                    {report.details ? (
                      <p className="admin-report-details">
                        <strong>Reporter note:</strong> {report.details}
                      </p>
                    ) : null}

                    <div className="admin-submission-details">
                      <span>Author: @{report.author.handle}</span>
                      <span>·</span>
                      <span>Flagged by @{report.reporter.handle}</span>
                      <span>·</span>
                      <span className="admin-timestamp">
                        {formatShortTimestamp(report.createdAt)}
                      </span>
                    </div>

                    <div className="admin-action-row">
                      <button
                        type="button"
                        className="admin-btn-danger"
                        disabled={isBusy}
                        onClick={() => handleReportAction(report, 'hide')}
                      >
                        <EyeSlash size={15} weight="light" aria-hidden="true" />
                        <span>
                          {busyKey === `report:${report.reportId}:hide`
                            ? 'Hiding…'
                            : 'Hide Content'}
                        </span>
                      </button>

                      <button
                        type="button"
                        className="admin-btn-secondary"
                        disabled={isBusy}
                        onClick={() => handleReportAction(report, 'dismiss')}
                      >
                        <Check size={15} weight="light" aria-hidden="true" />
                        <span>
                          {busyKey === `report:${report.reportId}:dismiss`
                            ? 'Dismissing…'
                            : 'Dismiss Report'}
                        </span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}

      {activeTab === 'roles' ? (
        <AdminRolesPanel
          currentAdminCollectorId={adminCollectorId}
          admins={admins}
          onAdminsChange={setAdmins}
          onRefreshAudit={refreshQueue}
          onToast={showToast}
        />
      ) : null}

      {activeTab === 'audit' ? (
        <div className="admin-panel" role="tabpanel" aria-label="Audit Log">
          {queue.recentAuditLogs.length === 0 ? (
            <div className="admin-empty-state">
              <p className="admin-empty-title">No moderation actions recorded yet</p>
              <p className="admin-empty-copy">
                Every approval, merge, rejection, and content hide action is logged here
                permanently.
              </p>
            </div>
          ) : (
            <ul className="admin-audit-list">
              {queue.recentAuditLogs.map((entry) => (
                <li
                  key={entry.id}
                  className="admin-audit-row"
                  data-testid="admin-audit-row"
                  data-audit-action={entry.action}
                  data-audit-source={
                    typeof entry.metadata.source === 'string'
                      ? entry.metadata.source
                      : undefined
                  }
                >
                  <div className="admin-audit-main">
                    <span
                      className={`admin-audit-action-badge ${getAuditActionTone(entry.action)}`}
                    >
                      {MODERATION_ACTION_LABELS[entry.action]}
                    </span>
                    <span className="admin-audit-meta">
                      <span>{entry.actorHandle ? `@${entry.actorHandle}` : 'Admin'}</span>
                      <span>·</span>
                      <span>{entry.targetType}</span>
                      <span>·</span>
                      <span className="admin-timestamp">
                        {formatShortTimestamp(entry.createdAt)}
                      </span>
                    </span>
                  </div>
                  {typeof entry.metadata.targetHandle === 'string' ? (
                    <p className="admin-audit-detail">
                      @{entry.metadata.targetHandle}
                      {typeof entry.metadata.source === 'string'
                        ? ` · ${entry.metadata.source === 'admin_ui' ? 'Admin UI' : entry.metadata.source}`
                        : ''}
                      {typeof entry.metadata.reason === 'string' &&
                      entry.metadata.reason.trim()
                        ? ` · Reason: ${entry.metadata.reason}`
                        : ''}
                    </p>
                  ) : typeof entry.metadata.fragranceName === 'string' ||
                    typeof entry.metadata.targetName === 'string' ||
                    typeof entry.metadata.reason === 'string' ? (
                    <p className="admin-audit-detail">
                      {typeof entry.metadata.sourceName === 'string' &&
                      typeof entry.metadata.targetName === 'string'
                        ? `${entry.metadata.sourceName} → ${entry.metadata.targetName} (${Number(entry.metadata.repointedShelfEntries ?? 0) + Number(entry.metadata.dedupedShelfEntries ?? 0)} Shelf entries)`
                        : typeof entry.metadata.fragranceName === 'string'
                          ? entry.metadata.fragranceName
                          : typeof entry.metadata.reason === 'string'
                            ? `Reason: ${entry.metadata.reason}`
                            : null}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {/* Edit & Approve ResponsiveSheet */}
      <ResponsiveSheet
        open={editSheetOpen}
        onOpenChange={setEditSheetOpen}
        title={editingSubmission ? `Edit & Approve ${editingSubmission.name}` : 'Edit & Approve'}
        contextLabel={editingSubmission?.house.name}
        description="Refine catalog metadata before publishing immediately to /catalog and removing the Pending badge."
        maxWidth="md"
      >
        <form
          id={`${formIdPrefix}-edit-form`}
          className="admin-sheet-form"
          onSubmit={handleEditApproveSubmit}
        >
          <div className="admin-field">
            <label htmlFor={`${formIdPrefix}-name`}>Fragrance Name</label>
            <input
              id={`${formIdPrefix}-name`}
              type="text"
              required
              minLength={2}
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
            />
          </div>

          <div className="admin-field-grid">
            <div className="admin-field">
              <label htmlFor={`${formIdPrefix}-house`}>
                House{' '}
                {editingSubmission?.house.status === 'pending'
                  ? '(leave blank to publish proposed House)'
                  : ''}
              </label>
              <select
                id={`${formIdPrefix}-house`}
                value={editHouseId}
                onChange={(e) => setEditHouseId(e.target.value)}
              >
                {editingSubmission?.house.status === 'pending' ? (
                  <option value="">
                    Publish proposed: {editingSubmission.house.name}
                  </option>
                ) : null}
                {publishedHouses.map((house) => (
                  <option key={house.id} value={house.id}>
                    {house.name} ({house.originTier})
                  </option>
                ))}
              </select>
            </div>

            <div className="admin-field">
              <label htmlFor={`${formIdPrefix}-concentration`}>Concentration</label>
              <select
                id={`${formIdPrefix}-concentration`}
                value={editConcentration}
                onChange={(e) => setEditConcentration(e.target.value as Concentration)}
              >
                {CONCENTRATIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="admin-field-grid">
            <div className="admin-field">
              <label htmlFor={`${formIdPrefix}-price`}>Price Tier</label>
              <select
                id={`${formIdPrefix}-price`}
                value={editPriceTier}
                onChange={(e) => setEditPriceTier(e.target.value as PriceTier | '')}
              >
                <option value="">Unset</option>
                {PRICE_TIERS.map((tier) => (
                  <option key={tier} value={tier}>
                    {tier}
                  </option>
                ))}
              </select>
            </div>

            <div className="admin-field">
              <label htmlFor={`${formIdPrefix}-year`}>Launch Year</label>
              <input
                id={`${formIdPrefix}-year`}
                type="number"
                inputMode="numeric"
                placeholder="e.g. 2024"
                value={editLaunchYear}
                onChange={(e) => setEditLaunchYear(e.target.value)}
              />
            </div>
          </div>

          <div className="admin-field">
            <label htmlFor={`${formIdPrefix}-accords`}>Accords (comma-separated)</label>
            <input
              id={`${formIdPrefix}-accords`}
              type="text"
              value={editAccords}
              onChange={(e) => setEditAccords(e.target.value)}
              placeholder="citrus, woody, amber"
            />
          </div>

          <div className="admin-field">
            <label htmlFor={`${formIdPrefix}-aliases`}>
              Search Aliases (comma-separated)
            </label>
            <input
              id={`${formIdPrefix}-aliases`}
              type="text"
              value={editAliases}
              onChange={(e) => setEditAliases(e.target.value)}
              placeholder="CDNIM, Club de Nuit"
            />
          </div>

          <div className="admin-field">
            <label htmlFor={`${formIdPrefix}-desc`}>Description</label>
            <textarea
              id={`${formIdPrefix}-desc`}
              rows={3}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
            />
          </div>

          <label className="admin-checkbox-row">
            <input
              type="checkbox"
              checked={editNeedsSpotCheck}
              onChange={(e) => setEditNeedsSpotCheck(e.target.checked)}
            />
            <span>Flag as needing olfactory spot-check</span>
          </label>

          {editNeedsSpotCheck ? (
            <div className="admin-field">
              <label htmlFor={`${formIdPrefix}-spotcheck`}>Spot-check note</label>
              <input
                id={`${formIdPrefix}-spotcheck`}
                type="text"
                value={editSpotCheckNote}
                onChange={(e) => setEditSpotCheckNote(e.target.value)}
              />
            </div>
          ) : null}

          <div className="admin-field">
            <label htmlFor={`${formIdPrefix}-edit-note`}>
              Moderation note (audit log only)
            </label>
            <input
              id={`${formIdPrefix}-edit-note`}
              type="text"
              value={editNote}
              onChange={(e) => setEditNote(e.target.value)}
              placeholder="Normalized house spelling & added aliases"
            />
          </div>

          {editError ? (
            <p className="admin-inline-error" role="alert">
              {editError}
            </p>
          ) : null}

          <div className="admin-sheet-footer">
            <button
              type="button"
              className="admin-btn-secondary"
              onClick={() => setEditSheetOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="admin-btn-primary"
              disabled={busyKey !== null}
            >
              {busyKey?.startsWith('edit:') ? 'Publishing…' : 'Save & Publish'}
            </button>
          </div>
        </form>
      </ResponsiveSheet>

      {/* Merge Duplicate ResponsiveSheet */}
      <ResponsiveSheet
        open={mergeSheetOpen}
        onOpenChange={setMergeSheetOpen}
        title={mergingSubmission ? `Merge ${mergingSubmission.name}` : 'Merge Duplicate'}
        contextLabel={mergingSubmission?.house.name}
        description="Repoint all Shelf Entries and Reviews from this duplicate submission onto an existing published Fragrance."
        maxWidth="md"
      >
        <form className="admin-sheet-form" onSubmit={handleMergeSubmit}>
          <div className="admin-merge-diff" aria-label="Atomic merge comparison">
            <div className="admin-merge-diff-col is-source">
              <span className="admin-merge-diff-tag">Pending duplicate</span>
              <span className="admin-merge-diff-name">
                {mergingSubmission?.name ?? 'Pending submission'}
              </span>
              <span className="admin-merge-diff-sub">
                {mergingSubmission?.house.name}
                {mergingSubmission ? ` · ${mergingSubmission.concentration}` : ''}
              </span>
            </div>

            <div className="admin-merge-diff-col is-target">
              <span className="admin-merge-diff-tag">Canonical target</span>
              {selectedTarget ? (
                <>
                  <span className="admin-merge-diff-name">{selectedTarget.name}</span>
                  <span className="admin-merge-diff-sub">
                    {selectedTarget.houseName} · {selectedTarget.concentration}
                    {selectedTarget.priceTier ? ` · ${selectedTarget.priceTier}` : ''}
                  </span>
                </>
              ) : (
                <span className="admin-merge-diff-placeholder">
                  Select a published Fragrance below
                </span>
              )}
            </div>
          </div>

          <div className="admin-merge-impact-bar">
            <span>Migrating atomically:</span>
            <span className="admin-merge-impact-metrics">
              <span>
                {mergingSubmission?.shelfEntryCount ?? 0} Shelf{' '}
                {(mergingSubmission?.shelfEntryCount ?? 0) === 1 ? 'entry' : 'entries'}
              </span>
              <span>·</span>
              <span>
                {mergingSubmission?.reviewCount ?? 0}{' '}
                {(mergingSubmission?.reviewCount ?? 0) === 1 ? 'Review' : 'Reviews'}
              </span>
            </span>
          </div>

          <div className="admin-field">
            <label htmlFor={`${formIdPrefix}-merge-search`}>
              Search canonical published Fragrance
            </label>
            <div className="admin-search-wrap">
              <MagnifyingGlass
                size={16}
                weight="light"
                className="admin-search-icon"
                aria-hidden="true"
              />
              <input
                id={`${formIdPrefix}-merge-search`}
                type="search"
                className="admin-search-input"
                placeholder="Search by Fragrance or House name…"
                value={mergeQuery}
                onChange={(e) => handleMergeSearchChange(e.target.value)}
              />
            </div>
          </div>

          <div
            className="admin-merge-results"
            role="listbox"
            aria-label="Canonical Fragrance candidates"
          >
            {mergeSearching ? (
              <p className="admin-merge-empty">Searching published catalog…</p>
            ) : mergeCandidates.length === 0 ? (
              <p className="admin-merge-empty">No matching published Fragrances found.</p>
            ) : (
              mergeCandidates.map((candidate) => {
                const isSelected = selectedTarget?.id === candidate.id;
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`admin-merge-option ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => setSelectedTarget(candidate)}
                  >
                    <span className="admin-merge-option-copy">
                      <span className="admin-merge-option-house">
                        {candidate.houseName}
                      </span>
                      <span className="admin-merge-option-name">{candidate.name}</span>
                    </span>
                    <span className="admin-merge-option-meta">
                      {candidate.concentration}
                      {candidate.priceTier ? ` · ${candidate.priceTier}` : ''}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="admin-field">
            <label htmlFor={`${formIdPrefix}-merge-note`}>
              Moderation note (optional)
            </label>
            <input
              id={`${formIdPrefix}-merge-note`}
              type="text"
              value={mergeNote}
              onChange={(e) => setMergeNote(e.target.value)}
              placeholder="Duplicate of canonical entry"
            />
          </div>

          {mergeError ? (
            <p className="admin-inline-error" role="alert">
              {mergeError}
            </p>
          ) : null}

          <div className="admin-sheet-footer">
            <button
              type="button"
              className="admin-btn-secondary"
              onClick={() => setMergeSheetOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="admin-btn-primary"
              disabled={!selectedTarget || busyKey !== null}
            >
              {busyKey?.startsWith('merge:') ? 'Merging…' : 'Confirm Merge'}
            </button>
          </div>
        </form>
      </ResponsiveSheet>

      {/* Reject Submission ResponsiveSheet */}
      <ResponsiveSheet
        open={rejectSheetOpen}
        onOpenChange={setRejectSheetOpen}
        title={rejectingSubmission ? `Reject ${rejectingSubmission.name}` : 'Reject Submission'}
        contextLabel={rejectingSubmission?.house.name}
        description="Rejected submissions will not enter the public catalog and an audit record will be preserved."
        maxWidth="sm"
      >
        <form className="admin-sheet-form" onSubmit={handleRejectSubmit}>
          <div className="admin-field">
            <label htmlFor={`${formIdPrefix}-reject-reason`}>
              Rejection reason (optional, audit log)
            </label>
            <textarea
              id={`${formIdPrefix}-reject-reason`}
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Spam, non-fragrance item, or unverifiable entry"
            />
          </div>

          {rejectError ? (
            <p className="admin-inline-error" role="alert">
              {rejectError}
            </p>
          ) : null}

          <div className="admin-sheet-footer">
            <button
              type="button"
              className="admin-btn-secondary"
              onClick={() => setRejectSheetOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="admin-btn-danger"
              disabled={busyKey !== null}
            >
              {busyKey?.startsWith('reject:') ? 'Rejecting…' : 'Confirm Reject'}
            </button>
          </div>
        </form>
      </ResponsiveSheet>
    </section>
  );
}
