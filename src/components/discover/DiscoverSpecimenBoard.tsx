'use client';

import { useState, type ReactNode } from 'react';
import { ListBullets, SquaresFour } from '@phosphor-icons/react';
import { CatalogSpecimenCard } from '@/components/discover/CatalogSpecimenCard';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import type { DiscoverSpecimen } from '@/db/queries/catalog';

export type SpecimenBoardView = 'list' | 'grid';

const VIEW_OPTIONS = [
  {
    value: 'list' as const,
    label: 'List',
    icon: <ListBullets size={15} weight="light" />,
  },
  {
    value: 'grid' as const,
    label: 'Grid',
    icon: <SquaresFour size={15} weight="light" />,
  },
];

type DiscoverSpecimenBoardProps = {
  items: DiscoverSpecimen[];
  scoresById: Record<string, { avgRating5: number | null; ratingCount: number }>;
  defaultView?: SpecimenBoardView;
  rankOffset?: number;
  ariaLabel: string;
  toolbarLabel: string;
  enableQuickShelf?: boolean;
  emptyState: ReactNode;
};

export function DiscoverSpecimenBoard({
  items,
  scoresById,
  defaultView = 'list',
  rankOffset = 0,
  ariaLabel,
  toolbarLabel,
  enableQuickShelf = true,
  emptyState,
}: DiscoverSpecimenBoardProps) {
  const [view, setView] = useState<SpecimenBoardView>(defaultView);

  return (
    <>
      <div className="beli-board-toolbar">
        <span className="beli-board-toolbar-meta">{toolbarLabel}</span>
        <SegmentedControl
          options={VIEW_OPTIONS}
          value={view}
          onChange={setView}
          ariaLabel="Specimen view layout"
          size="sm"
        />
      </div>

      {items.length === 0 ? (
        <section aria-label={ariaLabel}>{emptyState}</section>
      ) : view === 'list' ? (
        <section
          className="beli-rank-list"
          data-specimen-view="list"
          aria-label={ariaLabel}
        >
          {items.map((item, idx) => (
            <CatalogSpecimenCard
              key={item.id}
              item={item}
              layout="row"
              rank={rankOffset + idx + 1}
              score5={scoresById[item.id]?.avgRating5 ?? null}
              enableQuickShelf={enableQuickShelf}
            />
          ))}
        </section>
      ) : (
        <section
          className="catalog-grid beli-specimen-grid"
          data-specimen-view="grid"
          aria-label={ariaLabel}
        >
          {items.map((item) => (
            <CatalogSpecimenCard
              key={item.id}
              item={item}
              layout="grid"
              score5={scoresById[item.id]?.avgRating5 ?? null}
              enableQuickShelf={enableQuickShelf}
            />
          ))}
        </section>
      )}
    </>
  );
}
