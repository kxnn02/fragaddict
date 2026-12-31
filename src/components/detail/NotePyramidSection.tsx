import type { FragranceNotes } from '@/domain/catalog';

type NotePyramidSectionProps = {
  notes: FragranceNotes;
};

const PYRAMID_TIERS = [
  {
    key: 'top' as const,
    tierLabel: 'Top',
    phaseLabel: 'Opening',
    windowLabel: '0–15m',
    widthClass: 'is-tier-top',
  },
  {
    key: 'heart' as const,
    tierLabel: 'Heart',
    phaseLabel: 'Heart',
    windowLabel: '15m–2h',
    widthClass: 'is-tier-heart',
  },
  {
    key: 'base' as const,
    tierLabel: 'Base',
    phaseLabel: 'Drydown',
    windowLabel: '2h+',
    widthClass: 'is-tier-base',
  },
] as const;

export function NotePyramidSection({ notes }: NotePyramidSectionProps) {
  return (
    <div className="beli-pyramid" aria-label="Note pyramid and drydown timeline">
      <div className="beli-drydown-bar" aria-hidden="true">
        {PYRAMID_TIERS.map((tier) => (
          <div key={tier.key} className="beli-drydown-step">
            <span className="beli-drydown-dot" />
            <span className="beli-drydown-phase">{tier.phaseLabel}</span>
            <span className="beli-drydown-time mono-num">{tier.windowLabel}</span>
          </div>
        ))}
      </div>

      <div className="notes-grid beli-pyramid-tiers">
        {PYRAMID_TIERS.map((tier) => {
          const items = notes[tier.key];
          return (
            <div key={tier.key} className={`note-tier beli-pyramid-tier ${tier.widthClass}`}>
              <div className="beli-pyramid-tier-head">
                <span className="note-tier-label">{tier.tierLabel}</span>
                <span className="beli-pyramid-time mono-num">
                  {tier.phaseLabel} · {tier.windowLabel}
                </span>
              </div>

              {items.length > 0 ? (
                <ul className="beli-note-chips" aria-label={`${tier.tierLabel} notes`}>
                  {items.map((note) => (
                    <li key={`${tier.key}-${note}`} className="beli-note-chip">
                      {note}
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="note-tier-list beli-note-empty">Linear / unlisted</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
