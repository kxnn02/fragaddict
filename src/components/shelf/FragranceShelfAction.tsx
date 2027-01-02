'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Plus } from '@phosphor-icons/react';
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

type FragranceShelfActionProps = {
  fragrance: ShelfSheetFragranceTarget;
  viewerAuth: ViewerShelfAuthState;
  initialEntry: ViewerShelfEntryBadge | null;
};

export function FragranceShelfAction({
  fragrance,
  viewerAuth,
  initialEntry,
}: FragranceShelfActionProps) {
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

  function handleActionClick() {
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
  }

  function handleSaved(saved: OwnerShelfEntryDetail) {
    setEntry(toViewerShelfEntryBadge(saved));
    router.refresh();
  }

  function handleRemoved() {
    setEntry(null);
    router.refresh();
  }

  const isOnShelf = Boolean(entry);

  return (
    <>
      <div className="detail-shelf-actions">
        <button
          type="button"
          className={`btn-primary detail-shelf-btn ${isOnShelf ? 'is-on-shelf' : ''}`.trim()}
          data-fragrance-id={fragrance.id}
          data-on-shelf={isOnShelf ? 'true' : 'false'}
          onClick={handleActionClick}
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
    </>
  );
}
