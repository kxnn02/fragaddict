import Link from 'next/link';
import {
  SpecimenPlinth,
  isTypographicSpecimen,
} from '@/components/discover/SpecimenPlinth';
import { QuickShelfButton } from '@/components/shelf/CatalogShelfQuickAdd';
import type { DiscoverSpecimen } from '@/db/queries/catalog';

type CatalogSpecimenCardProps = {
  item: DiscoverSpecimen;
  enableQuickShelf?: boolean;
};

export function CatalogSpecimenCard({
  item,
  enableQuickShelf = false,
}: CatalogSpecimenCardProps) {
  const isTypographic = isTypographicSpecimen(item);

  let dupeLine: string | null = null;
  if (item.inspiredTargetName) {
    dupeLine = `→ ${item.inspiredTargetName}`;
  } else if (item.dupeCount > 0) {
    dupeLine = `${item.dupeCount} inspired-by ${item.dupeCount === 1 ? 'alternative' : 'alternatives'}`;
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
          <div className="frag-specs">
            <span>
              {item.concentration}
              {item.priceTier ? ` · ${item.priceTier}` : ''}
            </span>
            {item.needsSpotCheck ? (
              <span className="frag-spot-note" title="Pending spot-check against official PH source">
                Spot-check
              </span>
            ) : null}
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
