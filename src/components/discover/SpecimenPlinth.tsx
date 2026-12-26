import type { DiscoverSpecimen } from '@/db/queries/catalog';
import { getAccordColor, getFlatTopNotes } from '@/domain/catalog';

const ACCORD_WEIGHTS = [5, 3, 2] as const;

export function isTypographicSpecimen(
  item: Pick<DiscoverSpecimen, 'imageUrl' | 'imageFraming'>,
): boolean {
  return !item.imageUrl || item.imageFraming === 'typographic';
}

type SpecimenPlinthProps = {
  item: DiscoverSpecimen;
  showOriginTag?: boolean;
};

/**
 * Shared Gallery Monochrome specimen plinth / typographic fallback card.
 * Cross-ticket contract #6: renders `.specimen-plinth` directly at the root
 * with zero extra wrapper elements, zero `transform`, zero `opacity < 1`, and
 * zero `z-index` so `mix-blend-mode: multiply` bottle photos never isolate.
 */
export function SpecimenPlinth({ item, showOriginTag = false }: SpecimenPlinthProps) {
  if (isTypographicSpecimen(item)) {
    const topNotes = getFlatTopNotes(item.notes, 3).join(' · ');
    const topAccords = item.accords.slice(0, 3);

    return (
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
                  flex: ACCORD_WEIGHTS[idx] ?? 2,
                  backgroundColor: getAccordColor(accord),
                }}
              />
            ))}
          </div>
        </div>
      </div>
    );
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
    <div className={`specimen-plinth ${item.imageFraming === 'cover' ? 'is-cover' : ''}`}>
      {showOriginTag ? <span className="origin-tag">{item.house.originTier}</span> : null}
      <img
        className={photoClasses}
        src={item.imageUrl ?? undefined}
        alt={`${item.house.name} ${item.name} bottle`}
        loading="lazy"
      />
    </div>
  );
}
