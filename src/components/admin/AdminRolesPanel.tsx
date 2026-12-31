'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import {
  MagnifyingGlass,
  ShieldCheck,
  UserMinus,
  UserPlus,
} from '@phosphor-icons/react';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import {
  ADMIN_ROLE_REASON_MAX_LENGTH,
  type AdminCollectorSummary,
} from '@/domain/admin';

export type AdminRolesPanelProps = {
  currentAdminCollectorId: string;
  admins: AdminCollectorSummary[];
  onAdminsChange: (nextAdmins: AdminCollectorSummary[]) => void;
  onRefreshAudit: () => Promise<void>;
  onToast: (message: string) => void;
};

export function AdminRolesPanel({
  currentAdminCollectorId,
  admins,
  onAdminsChange,
  onRefreshAudit,
  onToast,
}: AdminRolesPanelProps) {
  const formIdPrefix = useId().replace(/:/g, '');

  // Search & grant state
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [matches, setMatches] = useState<AdminCollectorSummary[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selectedCandidate, setSelectedCandidate] =
    useState<AdminCollectorSummary | null>(null);
  const [grantReason, setGrantReason] = useState('');
  const [grantError, setGrantError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'grant' | 'revoke' | null>(null);

  const searchAbortRef = useRef<AbortController | null>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Revoke confirmation sheet state (Contract #7: never unmount ResponsiveSheet)
  const [revokeSheetOpen, setRevokeSheetOpen] = useState(false);
  const [revokingAdmin, setRevokingAdmin] = useState<AdminCollectorSummary | null>(
    null,
  );
  const [revokeReason, setRevokeReason] = useState('');
  const [revokeError, setRevokeError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      if (searchAbortRef.current) searchAbortRef.current.abort();
    };
  }, []);

  function handleSearchChange(nextValue: string) {
    setSearchQuery(nextValue);
    setGrantError(null);
    setSearchError(null);

    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (searchAbortRef.current) searchAbortRef.current.abort();

    const trimmed = nextValue.trim();
    if (!trimmed) {
      setMatches([]);
      setSelectedCandidate(null);
      setSearching(false);
      return;
    }

    setSearching(true);
    searchTimerRef.current = setTimeout(async () => {
      const controller = new AbortController();
      searchAbortRef.current = controller;
      try {
        const res = await fetch(
          `/api/admin/roles?q=${encodeURIComponent(trimmed)}&limit=10`,
          { cache: 'no-store', signal: controller.signal },
        );
        const data = (await res.json().catch(() => null)) as {
          admins?: AdminCollectorSummary[];
          matches?: AdminCollectorSummary[];
          error?: string;
        } | null;

        if (!res.ok) {
          setMatches([]);
          setSearchError(data?.error ?? 'Unable to search Collectors.');
          return;
        }

        if (Array.isArray(data?.admins)) {
          onAdminsChange(data.admins);
        }
        const nextMatches = Array.isArray(data?.matches) ? data.matches : [];
        setMatches(nextMatches);
        setSelectedCandidate((prev) => {
          if (!prev) return null;
          const refreshed = nextMatches.find((item) => item.id === prev.id);
          return refreshed && refreshed.role !== 'admin' ? refreshed : null;
        });
      } catch (err) {
        if ((err as { name?: string }).name === 'AbortError') return;
        setMatches([]);
        setSearchError('Network error while searching Collectors.');
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    }, 150);
  }

  async function mutateAdminRole(payload: {
    collectorId: string;
    role: 'admin' | 'collector';
    reason?: string;
    fallbackError: string;
    networkError: string;
  }): Promise<
    { ok: true; admins?: AdminCollectorSummary[] } | { ok: false; error: string }
  > {
    try {
      const res = await fetch('/api/admin/roles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collectorId: payload.collectorId,
          role: payload.role,
          reason: payload.reason?.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        admins?: AdminCollectorSummary[];
        error?: string;
      } | null;

      if (!res.ok) {
        return { ok: false, error: data?.error ?? payload.fallbackError };
      }

      return {
        ok: true,
        admins: Array.isArray(data?.admins) ? data.admins : undefined,
      };
    } catch {
      return { ok: false, error: payload.networkError };
    }
  }

  async function handleGrantSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCandidate || busyAction) return;

    setBusyAction('grant');
    setGrantError(null);

    try {
      const result = await mutateAdminRole({
        collectorId: selectedCandidate.id,
        role: 'admin',
        reason: grantReason,
        fallbackError: 'Failed to grant admin role.',
        networkError: 'Network error while granting admin role.',
      });

      if (!result.ok) {
        setGrantError(result.error);
        return;
      }

      const grantedHandle = selectedCandidate.handle;
      if (result.admins) {
        onAdminsChange(result.admins);
      }
      setSearchQuery('');
      setMatches([]);
      setSelectedCandidate(null);
      setGrantReason('');
      onToast(`Granted admin role to @${grantedHandle}.`);
      await onRefreshAudit();
    } finally {
      setBusyAction(null);
    }
  }

  function openRevokeSheet(admin: AdminCollectorSummary) {
    setRevokingAdmin(admin);
    setRevokeReason('');
    setRevokeError(null);
    setRevokeSheetOpen(true);
  }

  async function handleRevokeSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!revokingAdmin || busyAction) return;

    setBusyAction('revoke');
    setRevokeError(null);

    try {
      const result = await mutateAdminRole({
        collectorId: revokingAdmin.id,
        role: 'collector',
        reason: revokeReason,
        fallbackError: 'Failed to revoke admin role.',
        networkError: 'Network error while revoking admin role.',
      });

      if (!result.ok) {
        setRevokeError(result.error);
        return;
      }

      const revokedHandle = revokingAdmin.handle;
      if (result.admins) {
        onAdminsChange(result.admins);
      }
      setRevokeSheetOpen(false);
      onToast(`Revoked admin role from @${revokedHandle}.`);
      await onRefreshAudit();
    } finally {
      setBusyAction(null);
    }
  }

  const isOnlyOneAdmin = admins.length <= 1;

  return (
    <div className="admin-panel admin-roles-layout" role="tabpanel" aria-label="Admin Roles">
      {/* Grant Admin Access */}
      <section className="admin-roles-card" aria-labelledby={`${formIdPrefix}-grant-heading`}>
        <div className="admin-roles-card-head">
          <h2 id={`${formIdPrefix}-grant-heading`} className="admin-roles-heading">
            Grant Admin Access
          </h2>
          <p className="admin-roles-copy">
            Search linked Collectors by @handle or display name. Only Collectors with an
            authenticated account can hold moderator access.
          </p>
        </div>

        <form className="admin-sheet-form" onSubmit={handleGrantSubmit}>
          <div className="admin-field">
            <label htmlFor={`${formIdPrefix}-role-search`}>
              Search Collector by @handle or name
            </label>
            <div className="admin-search-wrap">
              <MagnifyingGlass
                size={16}
                weight="light"
                className="admin-search-icon"
                aria-hidden="true"
              />
              <input
                id={`${formIdPrefix}-role-search`}
                type="search"
                className="admin-search-input"
                placeholder="Search linked Collectors by @handle or name…"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                autoComplete="off"
              />
            </div>
          </div>

          {searchError ? (
            <p className="admin-inline-error" role="alert">
              {searchError}
            </p>
          ) : null}

          {searchQuery.trim() ? (
            <div
              className="admin-role-search-results"
              role="listbox"
              aria-label="Linkable Collectors"
            >
              {searching ? (
                <p className="admin-role-search-empty">Searching linked Collectors…</p>
              ) : matches.length === 0 ? (
                <p className="admin-role-search-empty">
                  No linked Collectors found matching &ldquo;{searchQuery.trim()}&rdquo;.
                </p>
              ) : (
                matches.map((candidate) => {
                  const alreadyAdmin = candidate.role === 'admin';
                  const isSelected = selectedCandidate?.id === candidate.id;
                  return (
                    <button
                      key={candidate.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={alreadyAdmin}
                      className={`admin-role-search-option ${isSelected ? 'is-selected' : ''} ${alreadyAdmin ? 'is-disabled' : ''}`}
                      data-testid="admin-role-search-option"
                      data-collector-handle={candidate.handle}
                      onClick={() => {
                        if (!alreadyAdmin) {
                          setSelectedCandidate(candidate);
                          setGrantError(null);
                        }
                      }}
                    >
                      <span className="admin-role-search-copy">
                        <span className="admin-role-search-name">
                          {candidate.displayName}
                        </span>
                        <span className="admin-role-search-handle">
                          @{candidate.handle}
                        </span>
                      </span>
                      <span className="admin-role-search-meta">
                        {alreadyAdmin ? 'Already Admin' : isSelected ? 'Selected' : 'Collector'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          ) : null}

          {selectedCandidate ? (
            <div className="admin-roles-selected-banner" data-testid="admin-role-selected">
              <span>
                Selected: <strong>{selectedCandidate.displayName}</strong> (@
                {selectedCandidate.handle})
              </span>
            </div>
          ) : null}

          <div className="admin-field">
            <label htmlFor={`${formIdPrefix}-grant-reason`}>
              Reason (optional, recorded in Audit Log)
            </label>
            <input
              id={`${formIdPrefix}-grant-reason`}
              type="text"
              maxLength={ADMIN_ROLE_REASON_MAX_LENGTH}
              value={grantReason}
              onChange={(e) => setGrantReason(e.target.value)}
              placeholder="Trusted community moderator"
            />
          </div>

          {grantError ? (
            <p className="admin-inline-error" role="alert">
              {grantError}
            </p>
          ) : null}

          <div className="admin-action-row">
            <button
              type="submit"
              className="admin-btn-primary"
              disabled={!selectedCandidate || busyAction !== null}
            >
              <UserPlus size={15} weight="light" aria-hidden="true" />
              <span>{busyAction === 'grant' ? 'Granting…' : 'Grant Admin'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Current Admin Collectors */}
      <section className="admin-roles-card" aria-labelledby={`${formIdPrefix}-current-heading`}>
        <div className="admin-roles-card-head">
          <div className="admin-roles-heading-row">
            <h2 id={`${formIdPrefix}-current-heading`} className="admin-roles-heading">
              Current Admin Collectors
            </h2>
            <span className="admin-spec-chip admin-mono-chip" data-testid="admin-roles-total">
              {admins.length} {admins.length === 1 ? 'Admin' : 'Admins'}
            </span>
          </div>
          <p className="admin-roles-copy">
            Self-demotion and revoking the last remaining Admin Collector are blocked to
            prevent lockout.
          </p>
        </div>

        {admins.length === 0 ? (
          <div className="admin-empty-state">
            <p className="admin-empty-title">No Admin Collectors found</p>
          </div>
        ) : (
          <ul className="admin-roles-list">
            {admins.map((admin) => {
              const isSelf = admin.id === currentAdminCollectorId;
              const revokeDisabled = isSelf || isOnlyOneAdmin || busyAction !== null;
              const guardHint = isSelf
                ? isOnlyOneAdmin
                  ? 'You cannot revoke your own admin role · Last remaining admin'
                  : 'You cannot revoke your own admin role'
                : isOnlyOneAdmin
                  ? 'Cannot revoke the last remaining admin'
                  : null;

              return (
                <li
                  key={admin.id}
                  className="admin-role-row"
                  data-testid="admin-role-row"
                  data-collector-handle={admin.handle}
                >
                  <div className="admin-role-identity">
                    <div className="admin-meta-row">
                      <span className="admin-role-name">{admin.displayName}</span>
                      <span className="admin-spec-chip">
                        <ShieldCheck size={12} weight="light" aria-hidden="true" />
                        <span>Admin</span>
                      </span>
                      {isSelf ? (
                        <span className="admin-pending-pill">You</span>
                      ) : null}
                    </div>
                    <div className="admin-submission-details">
                      <Link href={`/@${admin.handle}`} className="admin-inline-link">
                        @{admin.handle}
                      </Link>
                      {guardHint ? (
                        <>
                          <span>·</span>
                          <span className="admin-role-guard-hint">{guardHint}</span>
                        </>
                      ) : null}
                    </div>
                  </div>

                  <div className="admin-role-actions">
                    <button
                      type="button"
                      className="admin-btn-danger"
                      disabled={revokeDisabled}
                      title={guardHint ?? `Revoke admin role from @${admin.handle}`}
                      onClick={() => openRevokeSheet(admin)}
                    >
                      <UserMinus size={15} weight="light" aria-hidden="true" />
                      <span>Revoke Admin</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Revoke Admin Confirmation ResponsiveSheet (Contract #7: always mounted) */}
      <ResponsiveSheet
        open={revokeSheetOpen}
        onOpenChange={setRevokeSheetOpen}
        title={
          revokingAdmin
            ? `Revoke admin access for ${revokingAdmin.displayName}`
            : 'Revoke Admin Access'
        }
        contextLabel={revokingAdmin ? `@${revokingAdmin.handle}` : undefined}
        description="Revoking admin access immediately removes access to /admin moderation endpoints and records an immutable audit log entry."
        maxWidth="sm"
      >
        <form className="admin-sheet-form" onSubmit={handleRevokeSubmit}>
          <div className="admin-field">
            <label htmlFor={`${formIdPrefix}-revoke-reason`}>
              Reason (optional, recorded in Audit Log)
            </label>
            <textarea
              id={`${formIdPrefix}-revoke-reason`}
              rows={3}
              maxLength={ADMIN_ROLE_REASON_MAX_LENGTH}
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              placeholder="Moderator rotation or offboarding"
            />
          </div>

          {revokeError ? (
            <p className="admin-inline-error" role="alert">
              {revokeError}
            </p>
          ) : null}

          <div className="admin-sheet-footer">
            <button
              type="button"
              className="admin-btn-secondary"
              onClick={() => setRevokeSheetOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="admin-btn-danger"
              disabled={busyAction !== null}
            >
              {busyAction === 'revoke' ? 'Revoking…' : 'Confirm Revoke'}
            </button>
          </div>
        </form>
      </ResponsiveSheet>
    </div>
  );
}
