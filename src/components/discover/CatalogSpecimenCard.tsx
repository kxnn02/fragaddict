import Link from 'next/link';
import {
  SpecimenPlinth,
  isTypographicSpecimen,
} from '@/components/discover/SpecimenPlinth';
import { QuickShelfButton } from '@/components/shelf/CatalogShelfQuickAdd';
import { ScoreRing } from '@/components/ui/ScoreRing';
import type { DiscoverSpecimen } from '@/db/queries/catalog';

type CatalogSpecimenCardProps = {
  item: DiscoverSpecimen;
  enableQuickShelf?: boolean;
  /** Optional 1-indexed leaderboard rank shown in `row` layout. */
  rank?: number;
  /** Community average score on a 1–5 scale (normalized to 0–10 by ScoreRing). */
  score5?: number | null;
  layout?: 'grid' | 'row';
};

export function CatalogSpecimenCard({
  item,
  enableQuickShelf = false,
  rank,
  score5 = null,
  layout = 'grid',
}: CatalogSpecimenCardProps) {
  const isTypographic = isTypographicSpecimen(item);

  let dupeLine: string | null = null;
  if (item.inspiredTargetName) {
    dupeLine = `→ ${item.inspiredTargetName}`;
  } else if (item.dupeCount > 0) {
    dupeLine = `${item.dupeCount} inspired-by ${item.dupeCount === 1 ? 'alternative' : 'alternatives'}`;
  }

  if (layout === 'row') {
    return (
      <article
        className="beli-rank-row"
        data-specimen-slug={item.slug}
        data-specimen-kind={isTypographic ? 'typographic' : item.imageFraming}
        data-rank={rank}
      >
        <Link href={`/fragrances/${item.slug}`} className="beli-rank-link" prefetch={false}>
          <span className="beli-rank-num" aria-label={rank ? `Rank ${rank}` : undefined}>
            {rank ? `#${rank}` : '—'}
          </span>

          <SpecimenPlinth item={item} showOriginTag={false} />

          <div className="beli-rank-body">
            <div className="beli-rank-house-line">
              <span className="frag-house">{item.house.name}</span>
              <span className="origin-tag">{item.house.originTier}</span>
            </div>
            <div className="frag-name">{item.name}</div>
            {dupeLine ? <div className="frag-dupe-line">{dupeLine}</div> : null}
            <div className="frag-meta-bottom">
              <span>
                {item.concentration}
                {item.priceTier ? ` · ${item.priceTier}` : ''}
              </span>
              {item.needsSpotCheck ? (
                <span
                  className="frag-spot-note"
                  title="Pending spot-check against official PH source"
                >
                  Spot-check
                </span>
              ) : null}
            </div>
          </div>
        </Link>

        <div className="beli-rank-actions">
          <ScoreRing score={score5} scale="5" size="sm" />
          {enableQuickShelf ? (
            <QuickShelfButton
              fragrance={{
                id: item.id,
                slug: item.slug,
                name: item.name,
                houseName: item.house.name,
              }}
            />
          ) : null}
        </div>
      </article>
    );
  }

  return (
    <article
      className="frag-cell"
      data-specimen-slug={item.slug}
      data-specimen-kind={isTypographic ? 'typographic' : item.imageFraming}
    >
      <Link href={`/fragrances/${item.slug}`} className="frag-link" prefetch={false}>
        <SpecimenPlinth item={item} showOriginTag />

        <div className="frag-meta">
          <div className="frag-house">{item.house.name}</div>
          <div className="frag-name">{item.name}</div>
          {dupeLine ? <div className="frag-dupe-line">{dupeLine}</div> : null}
          <div className="frag-specs frag-meta-bottom">
            <span>
              {item.concentration}
              {item.priceTier ? ` · ${item.priceTier}` : ''}
            </span>
            {item.needsSpotCheck ? (
              <span className="frag-spot-note" title="Pending spot-check against official PH source">
                Spot-check
              </span>
            ) : null}
            <ScoreRing score={score5} scale="5" size="sm" />
          </div>
        </div>
      </Link>
      {enableQuickShelf ? (
        <QuickShelfButton
          fragrance={{
            id: item.id,
            slug: item.slug,
            name: item.name,
            houseName: item.house.name,
          }}
        />
      ) : null}
    </article>
  );
}
