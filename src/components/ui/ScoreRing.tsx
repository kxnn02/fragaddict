import {
  formatBeliScore,
  getScoreRingTone,
  normalizeBeliScore,
  type ScoreRingTone,
} from '@/domain/beli';

export type ScoreRingProps = {
  /** Raw score on a 0–10 scale (default) or 0–5 community scale when `scale="5"`. */
  score: number | null | undefined;
  scale?: '10' | '5';
  size?: 'sm' | 'md' | 'lg';
  /** Optional short caption rendered beneath the ring (e.g., climate context label). */
  label?: string;
  /** Accessible description override; defaults to `"Score X.X out of 10"`. */
  ariaLabel?: string;
  className?: string;
};

export function ScoreRing({
  score,
  scale = '10',
  size = 'md',
  label,
  ariaLabel,
  className,
}: ScoreRingProps) {
  const normalized = normalizeBeliScore(score, scale);
  const tone: ScoreRingTone = getScoreRingTone(normalized);
  const display = formatBeliScore(normalized);
  const computedAriaLabel =
    ariaLabel ??
    (normalized !== null
      ? `${label ? `${label} score ` : 'Score '}${display} out of 10`
      : `${label ? `${label} ` : ''}Not yet rated`);

  const ring = (
    <span
      className={`beli-score-ring is-${size} is-${tone}${className ? ` ${className}` : ''}`}
      data-score-tone={tone}
      role="img"
      aria-label={computedAriaLabel}
    >
      <span className="beli-score-ring-val mono-num">{display}</span>
    </span>
  );

  if (!label) {
    return ring;
  }

  return (
    <span className="beli-score-ring-stack">
      {ring}
      <span className="beli-score-ring-label">{label}</span>
    </span>
  );
}
