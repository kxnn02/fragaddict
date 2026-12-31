export type ScoreRingTone = 'high' | 'mid' | 'low' | 'empty';

/**
 * Normalizes a numeric score onto the Beli OS 0.0–10.0 scale.
 * - When `scale === '5'`, multiplies a 5-point community rating by 2.
 * - Clamps valid finite scores to `[0, 10]` rounded to 1 decimal place.
 */
export function normalizeBeliScore(
  score: number | null | undefined,
  scale: '10' | '5' = '10',
): number | null {
  if (typeof score !== 'number' || !Number.isFinite(score) || score <= 0) {
    return null;
  }
  const scaled = scale === '5' ? score * 2 : score;
  const clamped = Math.max(0, Math.min(10, scaled));
  return Math.round(clamped * 10) / 10;
}

/**
 * Maps a normalized 0–10 Beli score to its semantic ring tone:
 * - `>= 8.5` -> `high` (`#16794B` / `#ECF8F1`)
 * - `6.5–8.4` -> `mid` (`#B4620A` / `#FDF5E8`)
 * - `< 6.5` -> `low` (`#C03A2B` / `#FDEEEE`)
 * - `null` -> `empty`
 */
export function getScoreRingTone(score10: number | null): ScoreRingTone {
  if (score10 === null) return 'empty';
  if (score10 >= 8.5) return 'high';
  if (score10 >= 6.5) return 'mid';
  return 'low';
}

export function formatBeliScore(score10: number | null): string {
  if (score10 === null) return '—';
  return score10.toFixed(1);
}
