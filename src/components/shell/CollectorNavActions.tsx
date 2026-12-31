'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { SignOut } from '@phosphor-icons/react';
import { formatCollectorHandle } from '@/domain/shelf';
import { authClient } from '@/lib/auth-client';

type CollectorNavActionsProps = {
  signedIn: boolean;
  handle: string | null;
  isAdmin?: boolean;
};

export function CollectorNavActions({
  signedIn,
  handle,
  isAdmin = false,
}: CollectorNavActionsProps) {
  const pathname = usePathname();
  const [signingOut, setSigningOut] = useState(false);

  if (!signedIn) {
    return (
      <Link href="/login" className="header-shelf-link is-primary">
        Sign in
      </Link>
    );
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await authClient.signOut();
    } catch {
      // Force reload anyway so server session state is re-checked cleanly.
    }
    const target = pathname.startsWith('/onboarding') ? '/login' : pathname || '/';
    window.location.assign(target);
  }

  return (
    <div className="header-collector-actions">
      {isAdmin ? (
        <Link
          href="/admin"
          className="header-shelf-link"
          prefetch={false}
        >
          Admin
        </Link>
      ) : null}

      {handle ? (
        <Link
          href={`/${formatCollectorHandle(handle)}`}
          className="header-shelf-link header-handle-link"
          prefetch={false}
        >
          {formatCollectorHandle(handle)}
        </Link>
      ) : (
        <Link href="/onboarding" className="header-shelf-link">
          Finish Setup
        </Link>
      )}

      <button
        type="button"
        className="header-signout-btn"
        onClick={handleSignOut}
        disabled={signingOut}
        aria-label="Sign out"
      >
        <SignOut size={15} weight="light" aria-hidden="true" />
        <span className="header-signout-label">
          {signingOut ? 'Signing out…' : 'Sign out'}
        </span>
      </button>
    </div>
  );
}
