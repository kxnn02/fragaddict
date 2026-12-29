'use client';

import { useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Plus } from '@phosphor-icons/react';
import { resolveViewerAuthRedirect } from '@/components/shelf/LazyShelfEntrySheet';
import { LazySubmitFragranceSheet } from '@/components/submissions/LazySubmitFragranceSheet';
import type { CatalogSubmissionSuccessPayload } from '@/components/submissions/SubmitFragranceSheet';
import type { ViewerShelfAuthState } from '@/domain/shelf';

type CatalogSubmitTriggerProps = {
  viewerAuth: ViewerShelfAuthState;
  initialQuery?: string;
  variant?: 'primary' | 'secondary';
  label?: string;
};

export function CatalogSubmitTrigger({
  viewerAuth,
  initialQuery = '',
  variant = 'secondary',
  label,
}: CatalogSubmitTriggerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  function handleOpen() {
    const queryStr = searchParams.toString();
    const returnPath = queryStr ? `${pathname}?${queryStr}` : pathname;
    const redirectTarget = resolveViewerAuthRedirect(viewerAuth, returnPath);
    if (redirectTarget) {
      router.push(redirectTarget);
      return;
    }
    setMounted(true);
    setOpen(true);
  }

  function handleSubmitted(result: CatalogSubmissionSuccessPayload) {
    router.push(result.shelfUrl);
    router.refresh();
  }

  const buttonLabel =
    label ??
    (initialQuery.trim()
      ? `Submit “${initialQuery.trim()}” to Catalog`
      : 'Submit missing Fragrance');

  return (
    <>
      <button
        type="button"
        className={variant === 'primary' ? 'btn-primary' : 'btn-secondary'}
        data-submit-fragrance-trigger="true"
        onClick={handleOpen}
      >
        <Plus size={14} weight="light" aria-hidden="true" />
        <span>{buttonLabel}</span>
      </button>

      {viewerAuth.kind === 'collector' && mounted ? (
        <LazySubmitFragranceSheet
          open={open}
          onOpenChange={setOpen}
          initialFragranceName={initialQuery}
          onSubmitted={handleSubmitted}
        />
      ) : null}
    </>
  );
}
