'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { Check, Plus } from '@phosphor-icons/react';
import {
  buildLoginRedirectHref,
  toViewerShelfEntryBadge,
  type OwnerShelfEntryDetail,
  type ShelfSheetFragranceTarget,
  type ViewerShelfAuthState,
  type ViewerShelfEntryBadge,
} from '@/domain/shelf';

const LazyShelfEntrySheet = dynamic(
  () =>
    import('@/components/shelf/ShelfEntrySheet').then((mod) => mod.ShelfEntrySheet),
  { ssr: false },
);

type QuickAddContextValue = {
  getEntry: (fragranceId: string) => ViewerShelfEntryBadge | null;
  openForFragrance: (fragrance: ShelfSheetFragranceTarget) => void;
};

const QuickAddContext = createContext<QuickAddContextValue | null>(null);

type CatalogShelfQuickAddProviderProps = {
  viewerAuth: ViewerShelfAuthState;
  initialEntries: ViewerShelfEntryBadge[];
  children: React.ReactNode;
};

export function CatalogShelfQuickAddProvider({
  viewerAuth,
  initialEntries,
  children,
}: CatalogShelfQuickAddProviderProps) {
  const router = useRouter();
  const [entriesById, setEntriesById] = useState<Map<string, ViewerShelfEntryBadge>>(
    () => new Map(initialEntries.map((item) => [item.fragranceId, item])),
  );
  const [activeTarget, setActiveTarget] = useState<ShelfSheetFragranceTarget | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const getEntry = useCallback(
    (fragranceId: string) => entriesById.get(fragranceId) ?? null,
    [entriesById],
  );

  const openForFragrance = useCallback(
    (fragrance: ShelfSheetFragranceTarget) => {
      if (viewerAuth.kind === 'signed-out') {
        const currentPath =
          typeof window !== 'undefined'
            ? `${window.location.pathname}${window.location.search}`
            : '/catalog';
        router.push(buildLoginRedirectHref(currentPath));
        return;
      }
      if (viewerAuth.kind === 'needs-onboarding') {
        router.push('/onboarding');
        return;
      }
      setActiveTarget(fragrance);
      setSheetOpen(true);
    },
    [router, viewerAuth.kind],
  );

  const handleSaved = useCallback(
    (saved: OwnerShelfEntryDetail) => {
      setEntriesById((prev) => {
        const next = new Map(prev);
        next.set(saved.fragranceId, toViewerShelfEntryBadge(saved));
        return next;
      });
      router.refresh();
    },
    [router],
  );

  const handleRemoved = useCallback(
    (fragranceId: string) => {
      setEntriesById((prev) => {
        const next = new Map(prev);
        next.delete(fragranceId);
        return next;
      });
      router.refresh();
    },
    [router],
  );

  const contextValue = useMemo<QuickAddContextValue>(
    () => ({ getEntry, openForFragrance }),
    [getEntry, openForFragrance],
  );

  return (
    <QuickAddContext.Provider value={contextValue}>
      {children}
      {activeTarget && viewerAuth.kind === 'collector' ? (
        <LazyShelfEntrySheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          fragrance={activeTarget}
          existingEntry={entriesById.get(activeTarget.id) ?? null}
          initialPrivateNoteLoaded={false}
          onSaved={handleSaved}
          onRemoved={handleRemoved}
        />
      ) : null}
    </QuickAddContext.Provider>
  );
}

type QuickShelfButtonProps = {
  fragrance: ShelfSheetFragranceTarget;
};

export function QuickShelfButton({ fragrance }: QuickShelfButtonProps) {
  const ctx = useContext(QuickAddContext);
  if (!ctx) return null;

  const entry = ctx.getEntry(fragrance.id);
  const isSaved = Boolean(entry);
  const label = entry
    ? `Edit ${fragrance.name} on Shelf (${entry.status}, ${entry.bottleFormat})`
    : `Add ${fragrance.name} to Shelf`;

  return (
    <button
      type="button"
      className={`quick-shelf-btn ${isSaved ? 'is-saved' : ''}`.trim()}
      data-quick-shelf={fragrance.slug}
      data-fragrance-id={fragrance.id}
      data-on-shelf={isSaved ? 'true' : 'false'}
      aria-label={label}
      title={label}
      onClick={() => ctx.openForFragrance(fragrance)}
    >
      {isSaved ? (
        <Check size={14} weight="bold" aria-hidden="true" />
      ) : (
        <Plus size={14} weight="bold" aria-hidden="true" />
      )}
    </button>
  );
}
