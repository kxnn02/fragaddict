'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { InspiredByCard } from '@/components/detail/InspiredByCard';
import { LazyInspiredByRatingSheet } from '@/components/reviews/LazyInspiredByRatingSheet';
import type { InspiredByRatingTarget } from '@/components/reviews/InspiredByRatingSheet';
import { resolveViewerAuthRedirect } from '@/components/shelf/LazyShelfEntrySheet';
import { HelpPopover } from '@/components/ui/HelpPopover';
import type { FragranceInspiredByItem } from '@/db/queries/catalog';
import { DOMAIN_HELP_COPY } from '@/domain/catalog';
import type { InspiredByAggregate, ViewerInspiredByRating } from '@/domain/reviews';
import type { ViewerShelfAuthState } from '@/domain/shelf';

type InspiredBySectionProps = {
  heading: string;
  fragranceSlug: string;
  items: FragranceInspiredByItem[];
  initialAggregatesById: Record<string, InspiredByAggregate>;
  initialViewerRatingsById: Record<string, ViewerInspiredByRating>;
  viewerAuth: ViewerShelfAuthState;
};

export function InspiredBySection({
  heading,
  fragranceSlug,
  items,
  initialAggregatesById,
  initialViewerRatingsById,
  viewerAuth,
}: InspiredBySectionProps) {
  const router = useRouter();
  const [prevAggregates, setPrevAggregates] = useState(initialAggregatesById);
  const [prevViewerRatings, setPrevViewerRatings] = useState(initialViewerRatingsById);
  const [aggregatesById, setAggregatesById] = useState(initialAggregatesById);
  const [viewerRatingsById, setViewerRatingsById] = useState(initialViewerRatingsById);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [activeTarget, setActiveTarget] = useState<InspiredByRatingTarget | null>(null);

  if (prevAggregates !== initialAggregatesById) {
    setPrevAggregates(initialAggregatesById);
    setAggregatesById(initialAggregatesById);
  }
  if (prevViewerRatings !== initialViewerRatingsById) {
    setPrevViewerRatings(initialViewerRatingsById);
    setViewerRatingsById(initialViewerRatingsById);
  }

  function handleRateClick(item: FragranceInspiredByItem) {
    const redirectHref = resolveViewerAuthRedirect(
      viewerAuth,
      `/fragrances/${fragranceSlug}`,
    );
    if (redirectHref) {
      router.push(redirectHref);
      return;
    }

    setActiveTarget({
      linkId: item.id,
      fragranceName: item.fragrance.name,
      houseName: item.fragrance.house.name,
      direction: item.direction,
    });
    setHasOpened(true);
    setSheetOpen(true);
  }

  function handleSaved(
    linkId: string,
    aggregate: InspiredByAggregate,
    viewerRating: ViewerInspiredByRating,
  ) {
    setAggregatesById((prev) => ({ ...prev, [linkId]: aggregate }));
    setViewerRatingsById((prev) => ({ ...prev, [linkId]: viewerRating }));
    router.refresh();
  }

  return (
    <section className="detail-section" aria-label="Inspired-By Links">
      <div className="section-head">
        <div className="section-title-group">
          <h2 className="section-title">{heading}</h2>
          <HelpPopover
            topic="inspired-by-vs-similarity"
            label="Explain Inspired-By Link vs. Similarity Vote"
            title={DOMAIN_HELP_COPY.inspiredByVsSimilarity.title}
            body={DOMAIN_HELP_COPY.inspiredByVsSimilarity.body}
          />
        </div>
        <span className="section-sub">Explicit clone relationship · non-ecommerce</span>
      </div>

      <div className="ibl-list">
        {items.map((item) => (
          <InspiredByCard
            key={item.id}
            item={item}
            aggregate={aggregatesById[item.id]}
            viewerRating={viewerRatingsById[item.id] ?? null}
            onRateClick={handleRateClick}
          />
        ))}
      </div>

      {hasOpened && viewerAuth.kind === 'collector' ? (
        <LazyInspiredByRatingSheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          target={activeTarget}
          existingRating={
            activeTarget ? (viewerRatingsById[activeTarget.linkId] ?? null) : null
          }
          onSaved={handleSaved}
        />
      ) : null}
    </section>
  );
}
