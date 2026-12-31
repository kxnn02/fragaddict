import { getAccordColor } from '@/domain/catalog';

const ACCORD_WEIGHTS = [5, 3, 2] as const;

export type BeliPlinthProps = {
  name: string;
  houseName: string;
  imageUrl?: string | null;
  imageFraming?: string | null;
  imageWidePad?: boolean;
  imageSoftBg?: boolean;
  accords?: readonly string[];
  topNotes?: readonly string[];
  size?: 'thumb' | 'card' | 'hero';
  className?: string;
};

/**
 * Shared Beli OS stepped bottle plinth (`#F5F8F8`).
 * Cross-ticket contract #6: renders `.beli-plinth` directly with zero
 * `transform`, `opacity < 1`, or `z-index` on wrappers containing a
 * `mix-blend-mode: multiply` bottle `<img>`.
 */
export function BeliPlinth({
  name,
  houseName,
  imageUrl,
  imageFraming = 'cutout',
  imageWidePad = false,
  imageSoftBg = false,
  accords = [],
  topNotes = [],
  size = 'card',
  className,
}: BeliPlinthProps) {
  const isTypographic = !imageUrl || imageFraming === 'typographic';

  if (isTypographic) {
    const noteLine = topNotes.slice(0, 3).join(' · ');
    const topAccords = accords.slice(0, 3);

    return (
      <div
        className={`beli-plinth is-${size} is-typographic${className ? ` ${className}` : ''}`}
        data-plinth-kind="typographic"
      >
        <div className="beli-plinth-typo">
          <span className="beli-plinth-typo-house">{houseName}</span>
          <span className="beli-plinth-typo-name">{name}</span>
          {size !== 'thumb' && noteLine ? (
            <span className="beli-plinth-typo-notes">{noteLine}</span>
          ) : null}
          {topAccords.length > 0 ? (
            <span className="beli-plinth-accord-strip" aria-hidden="true">
              {topAccords.map((accord, idx) => (
                <span
                  key={`${houseName}-${name}-${accord}`}
                  style={{
                    flex: ACCORD_WEIGHTS[idx] ?? 2,
                    backgroundColor: getAccordColor(accord),
                  }}
                />
              ))}
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  const isCover = imageFraming === 'cover';
  const isPng = imageFraming === 'png';
  const imgClasses = [
    'beli-plinth-img',
    isCover ? 'is-cover' : '',
    isPng ? 'is-png' : '',
    !isCover && !isPng && imageWidePad ? 'is-wide-pad' : '',
    !isCover && !isPng && imageSoftBg ? 'is-soft-bg' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={`beli-plinth is-${size}${isCover ? ' is-cover' : ''}${className ? ` ${className}` : ''}`}
      data-plinth-kind="photo"
    >
      <img
        className={imgClasses}
        src={imageUrl}
        alt={`${houseName} ${name} bottle`}
        loading="lazy"
      />
    </div>
  );
}
