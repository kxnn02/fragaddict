'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BookmarkSimple, Check, Plus } from '@phosphor-icons/react';
import {
  LazyShelfEntrySheet,
  resolveViewerAuthRedirect,
} from '@/components/shelf/LazyShelfEntrySheet';
import {
  formatCollectorHandle,
  toViewerShelfEntryBadge,
  type OwnerShelfEntryDetail,
  type ShelfSheetFragranceTarget,
  type ViewerShelfAuthState,
  type ViewerShelfEntryBadge,
} from '@/domain/shelf';

type FragranceDetailShelfContextValue = {
  fragrance: ShelfSheetFragranceTarget;
  viewerAuth: ViewerShelfAuthState;
  entry: ViewerShelfEntryBadge | null;
  openShelfSheet: () => void;
};

const FragranceDetailShelfContext =
  createContext<FragranceDetailShelfContextValue | null>(null);

function useFragranceDetailShelf(): FragranceDetailShelfContextValue {
  const ctx = useContext(FragranceDetailShelfContext);
  if (!ctx) {
    throw new Error(
      'FragranceDetailShelf components must be inside FragranceDetailShelfProvider.',
    );
  }
  return ctx;
}

type FragranceDetailShelfProviderProps = {
  fragrance: ShelfSheetFragranceTarget;
  viewerAuth: ViewerShelfAuthState;
  initialEntry: ViewerShelfEntryBadge | null;
  children: ReactNode;
};

/**
 * Shared Shelf state for Fragrance Detail so both the hero CTA and the mobile
 * thumb-zone action dock open a single stably-mounted ResponsiveSheet.
 */
export function FragranceDetailShelfProvider({
  fragrance,
  viewerAuth,
  initialEntry,
  children,
}: FragranceDetailShelfProviderProps) {
  const router = useRouter();
  const [prevInitialEntry, setPrevInitialEntry] =
    useState<ViewerShelfEntryBadge | null>(initialEntry);
  const [entry, setEntry] = useState<ViewerShelfEntryBadge | null>(initialEntry);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);

  if (prevInitialEntry !== initialEntry) {
    setPrevInitialEntry(initialEntry);
    setEntry(initialEntry);
  }

  const openShelfSheet = useCallback(() => {
    const redirectHref = resolveViewerAuthRedirect(
      viewerAuth,
      `/fragrances/${fragrance.slug}`,
    );
    if (redirectHref) {
      router.push(redirectHref);
      return;
    }
    setHasOpened(true);
    setSheetOpen(true);
  }, [fragrance.slug, router, viewerAuth]);

  const handleSaved = useCallback(
    (saved: OwnerShelfEntryDetail) => {
      setEntry(toViewerShelfEntryBadge(saved));
      router.refresh();
    },
    [router],
  );

  const handleRemoved = useCallback(() => {
    setEntry(null);
    router.refresh();
  }, [router]);

  const value = useMemo<FragranceDetailShelfContextValue>(
    () => ({
      fragrance,
      viewerAuth,
      entry,
      openShelfSheet,
    }),
    [entry, fragrance, openShelfSheet, viewerAuth],
  );

  return (
    <FragranceDetailShelfContext.Provider value={value}>
      {children}

      {hasOpened && viewerAuth.kind === 'collector' ? (
        <LazyShelfEntrySheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          fragrance={fragrance}
          existingEntry={entry}
          initialPrivateNoteLoaded={false}
          onSaved={handleSaved}
          onRemoved={handleRemoved}
        />
      ) : null}
    </FragranceDetailShelfContext.Provider>
  );
}

export function FragranceDetailShelfButton() {
  const { fragrance, viewerAuth, entry, openShelfSheet } =
    useFragranceDetailShelf();
  const isOnShelf = Boolean(entry);

  return (
    <div className="detail-shelf-actions">
      <button
        type="button"
        className={`btn-primary detail-shelf-btn ${isOnShelf ? 'is-on-shelf' : ''}`.trim()}
        data-fragrance-id={fragrance.id}
        data-on-shelf={isOnShelf ? 'true' : 'false'}
        onClick={openShelfSheet}
      >
        {entry ? (
          <>
            <Check size={15} weight="light" aria-hidden="true" />
            <span>
              In Collection · {entry.status} · {entry.bottleFormat}
            </span>
          </>
        ) : (
          <>
            <Plus size={15} weight="light" aria-hidden="true" />
            <span>Add to Collection</span>
          </>
        )}
      </button>

      {viewerAuth.kind === 'collector' && entry ? (
        <Link
          href={`/${formatCollectorHandle(viewerAuth.handle)}?mode=spotlight&tab=${entry.status}&entry=${encodeURIComponent(fragrance.slug)}`}
          className="detail-view-shelf-link"
          prefetch={false}
        >
          View {formatCollectorHandle(viewerAuth.handle)}
        </Link>
      ) : null}
    </div>
  );
}

export function MobileShelfDockButton() {
  const { entry, openShelfSheet } = useFragranceDetailShelf();
  const isOnShelf = Boolean(entry);

  return (
    <button
      type="button"
      className={`beli-dock-btn is-primary ${isOnShelf ? 'is-saved' : ''}`.trim()}
      data-mobile-dock-shelf="true"
      onClick={openShelfSheet}
    >
      {isOnShelf ? (
        <>
          <BookmarkSimple size={16} weight="fill" aria-hidden="true" />
          <span>Edit Collection</span>
        </>
      ) : (
        <>
          <Plus size={16} weight="light" aria-hidden="true" />
          <span>Add to Collection</span>
        </>
      )}
    </button>
  );
}
