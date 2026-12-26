'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Plus } from '@phosphor-icons/react';
import {
  buildLoginRedirectHref,
  formatCollectorHandle,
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
  const [entry, setEntry] = useState<ViewerShelfEntryBadge | null>(initialEntry);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);

  function handleActionClick() {
    if (viewerAuth.kind === 'signed-out') {
      router.push(buildLoginRedirectHref(`/fragrances/${fragrance.slug}`));
      return;
    }
    if (viewerAuth.kind === 'needs-onboarding') {
      router.push('/onboarding');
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
              <Check size={15} weight="bold" aria-hidden="true" />
              <span>
                On Shelf · {entry.status} · {entry.bottleFormat}
              </span>
            </>
          ) : (
            <>
              <Plus size={15} weight="bold" aria-hidden="true" />
              <span>Add to Shelf</span>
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
