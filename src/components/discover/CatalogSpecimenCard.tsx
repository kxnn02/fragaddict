import Link from 'next/link';
import { getAccordColor, getFlatTopNotes } from '@/domain/catalog';
import type { DiscoverSpecimen } from '@/db/queries/catalog';

type CatalogSpecimenCardProps = {
  item: DiscoverSpecimen;
};

export function CatalogSpecimenCard({ item }: CatalogSpecimenCardProps) {
  const isTypographic = !item.imageUrl || item.imageFraming === 'typographic';
  const topNotes = getFlatTopNotes(item.notes, 3).join(' · ');
  const topAccords = item.accords.slice(0, 3);
  const accordWeights = [5, 3, 2];

  let dupeLine: string | null = null;
  if (item.inspiredTargetName) {
    dupeLine = `→ ${item.inspiredTargetName}`;
  } else if (item.dupeCount > 0) {
    dupeLine = `${item.dupeCount} inspired-by ${item.dupeCount === 1 ? 'alternative' : 'alternatives'}`;
  }

  const photoClasses = [
    'specimen-photo',
    item.imageFraming === 'cover' ? 'is-cover' : '',
    item.imageFraming === 'png' ? 'is-png' : '',
    item.imageFraming === 'cutout' && item.imageWidePad ? 'is-wide-pad' : '',
    item.imageFraming === 'cutout' && item.imageSoftBg ? 'is-soft-bg' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <article className="frag-cell" data-specimen-slug={item.slug} data-specimen-kind={isTypographic ? 'typographic' : item.imageFraming}>
      <Link href={`/fragrances/${item.slug}`} className="frag-link" prefetch={false}>
        {isTypographic ? (
          <div className="specimen-plinth is-typographic">
            <div className="typo-frame">
              <div className="typo-house">{item.house.name}</div>
              <div className="typo-center">
                <div className="typo-name">{item.name}</div>
                {topNotes ? <div className="typo-notes">{topNotes}</div> : null}
              </div>
              <div className="accord-strip" aria-hidden="true">
                {topAccords.map((accord, idx) => (
                  <span
                    key={`${item.slug}-${accord}`}
                    style={{
                      flex: accordWeights[idx] ?? 2,
                      backgroundColor: getAccordColor(accord),
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className={`specimen-plinth ${item.imageFraming === 'cover' ? 'is-cover' : ''}`}>
            <span className="origin-tag">{item.house.originTier}</span>
            <img
              className={photoClasses}
              src={item.imageUrl ?? undefined}
              alt={`${item.house.name} ${item.name} bottle`}
              loading="lazy"
            />
          </div>
        )}

        <div className="frag-meta">
          <div className="frag-house">{item.house.name}</div>
          <div className="frag-name">{item.name}</div>
          {dupeLine ? <div className="frag-dupe-line">{dupeLine}</div> : null}
          <div className="frag-specs">
            <span>
              {item.concentration} · {item.priceTier}
            </span>
            {item.needsSpotCheck ? (
              <span className="frag-spot-note" title="Pending spot-check against official PH source">
                Spot-check
              </span>
            ) : null}
          </div>
        </div>
      </Link>
    </article>
  );
}
