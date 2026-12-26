import { getAccordColor } from '@/domain/catalog';
import type { PublicShelfEntry } from '@/domain/shelf';

export type ShelfArtifactVariant = 'wall' | 'tray' | 'hero' | 'rail' | 'archive';

type ShelfArtifactProps = {
  entry: PublicShelfEntry;
  variant?: ShelfArtifactVariant;
  goldCap?: boolean;
};

/**
 * Renders distinct physical artifacts for Full Bottle cutouts, typographic
 * archival boxes, 10ml glass Decant atomizers, and 2ml folded Sample cards.
 *
 * Cross-ticket contract #6: Never wrap mix-blend-mode: multiply bottle <img>
 * elements in a container with transform, opacity < 1, or z-index.
 */
export function ShelfArtifact({
  entry,
  variant = 'wall',
  goldCap = false,
}: ShelfArtifactProps) {
  const { fragrance, bottleFormat } = entry;
  const primaryAccordColor = getAccordColor(fragrance.accords[0] ?? '');
  const shortName = fragrance.name.split(' ')[0] ?? fragrance.name;
  const sizeClass =
    variant === 'hero'
      ? 'is-hero'
      : variant === 'rail'
        ? 'is-rail'
        : variant === 'archive'
          ? 'is-archive'
          : variant === 'tray'
            ? 'is-tray'
            : '';

  if (bottleFormat === 'Decant') {
    return (
      <div
        className={`atomizer-vial ${sizeClass}`.trim()}
        data-artifact-kind="decant"
        style={{ '--unit-aura': primaryAccordColor } as React.CSSProperties}
      >
        <div className={`atomizer-cap ${goldCap ? 'is-gold' : ''}`.trim()} aria-hidden="true" />
        <div className="atomizer-glass">
          <div className="atomizer-juice" aria-hidden="true" />
          <div className="atomizer-lbl">
            <span className="atomizer-lbl-house">{fragrance.house.name}</span>
            <span className="atomizer-lbl-name">{shortName}</span>
          </div>
          <span className="atomizer-ml tabular">10ml</span>
        </div>
      </div>
    );
  }

  if (bottleFormat === 'Sample') {
    return (
      <div
        className={`folded-sample ${sizeClass}`.trim()}
        data-artifact-kind="sample"
      >
        <span className="folded-sample-house">{fragrance.house.name}</span>
        <strong className="folded-sample-name">{fragrance.name}</strong>
        <em className="folded-sample-ml tabular">2ml</em>
      </div>
    );
  }

  const isTypographic = !fragrance.imageUrl || fragrance.imageFraming === 'typographic';
  if (isTypographic) {
    const topAccords = fragrance.accords.slice(0, 3);
    const accordWeights = [5, 3, 2];

    return (
      <div
        className={`archival-box ${sizeClass}`.trim()}
        data-artifact-kind="archival-box"
      >
        <div className="archival-box-house">{fragrance.house.name}</div>
        <div className="archival-box-title">{fragrance.name}</div>
        <div className="archival-box-bottom">
          <div className="archival-box-foot">{fragrance.concentration}</div>
          {topAccords.length > 0 && variant !== 'archive' ? (
            <div className="accord-strip archival-accord-strip" aria-hidden="true">
              {topAccords.map((accord, idx) => (
                <span
                  key={`${fragrance.slug}-${accord}`}
                  style={{
                    flex: accordWeights[idx] ?? 2,
                    backgroundColor: getAccordColor(accord),
                  }}
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  const imgClasses = [
    'wall-bottle-img',
    sizeClass,
    fragrance.imageFraming === 'cover' ? 'is-cover-framed' : '',
    fragrance.imageFraming === 'png' ? 'is-png' : '',
    fragrance.imageFraming === 'cutout' && fragrance.imageSoftBg ? 'is-soft-bg' : '',
    fragrance.imageFraming === 'cutout' && fragrance.imageWidePad ? 'is-wide-pad' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <img
      className={imgClasses}
      data-artifact-kind="bottle"
      data-framing={fragrance.imageFraming}
      src={fragrance.imageUrl ?? undefined}
      alt={`${fragrance.house.name} ${fragrance.name} bottle`}
    />
  );
}
