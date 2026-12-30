import {
  getAccordColor,
  getFlatTopNotes,
  type FragranceNotes,
  type HouseOriginTier,
  type ImageFraming,
} from '@/domain/catalog';

type FragranceHeroVisualProps = {
  name: string;
  houseName: string;
  originTier: HouseOriginTier;
  accords: string[];
  notes: FragranceNotes;
  imageUrl: string | null;
  imageFraming: ImageFraming;
  imageWidePad: boolean;
  imageSoftBg: boolean;
};

export function FragranceHeroVisual({
  name,
  houseName,
  originTier,
  accords,
  notes,
  imageUrl,
  imageFraming,
  imageWidePad,
  imageSoftBg,
}: FragranceHeroVisualProps) {
  const isTypographic = !imageUrl || imageFraming === 'typographic';
  const topNotes = getFlatTopNotes(notes, 4).join(' · ');
  const topAccords = accords.slice(0, 3);
  const accordWeights = [5, 3, 2];

  const photoClasses = [
    'specimen-photo',
    imageFraming === 'cover' ? 'is-cover' : '',
    imageFraming === 'png' ? 'is-png' : '',
    imageFraming === 'cutout' && imageWidePad ? 'is-wide-pad' : '',
    imageFraming === 'cutout' && imageSoftBg ? 'is-soft-bg' : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (isTypographic) {
    return (
      <div className="detail-plinth is-typographic" data-specimen-kind="typographic">
        <div className="typo-frame">
          <div className="typo-house">{houseName}</div>
          <div className="typo-center">
            <div className="typo-name">{name}</div>
            {topNotes ? <div className="typo-notes">{topNotes}</div> : null}
          </div>
          <div className="accord-strip" aria-hidden="true">
            {topAccords.map((accord, idx) => (
              <span
                key={`${name}-${accord}`}
                style={{
                  flex: accordWeights[idx] ?? 2,
                  backgroundColor: getAccordColor(accord),
                }}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <div
        className={`detail-plinth ${imageFraming === 'cover' ? 'is-cover' : ''}`}
        data-specimen-kind={imageFraming}
      >
        <img
          className={photoClasses}
          src={imageUrl ?? undefined}
          alt={`${houseName} ${name} bottle`}
        />
      </div>
      <span className="origin-tag" data-detail-origin-tag="true">
        {originTier}
      </span>
    </>
  );
}
