import { describe, expect, it } from 'vitest';
import {
  formatBeliScore,
  getScoreRingTone,
  normalizeBeliScore,
} from '@/domain/beli';

describe('Beli OS ScoreRing helpers (src/domain/beli.ts)', () => {
  it('normalizes 10-point and 5-point scores onto [0, 10] with 1 decimal', () => {
    expect(normalizeBeliScore(9.14, '10')).toBe(9.1);
    expect(normalizeBeliScore(4.5, '5')).toBe(9.0);
    expect(normalizeBeliScore(4.35, '5')).toBe(8.7);
    expect(normalizeBeliScore(12, '10')).toBe(10);
    expect(normalizeBeliScore(0, '10')).toBeNull();
    expect(normalizeBeliScore(-1, '5')).toBeNull();
    expect(normalizeBeliScore(null, '10')).toBeNull();
    expect(normalizeBeliScore(undefined, '10')).toBeNull();
    expect(normalizeBeliScore(Number.NaN, '10')).toBeNull();
  });

  it('maps normalized scores to semantic high / mid / low / empty tones', () => {
    expect(getScoreRingTone(9.4)).toBe('high');
    expect(getScoreRingTone(8.5)).toBe('high');
    expect(getScoreRingTone(8.4)).toBe('mid');
    expect(getScoreRingTone(6.5)).toBe('mid');
    expect(getScoreRingTone(6.4)).toBe('low');
    expect(getScoreRingTone(4.0)).toBe('low');
    expect(getScoreRingTone(null)).toBe('empty');
  });

  it('formats normalized scores cleanly for DM Mono tabular display', () => {
    expect(formatBeliScore(9)).toBe('9.0');
    expect(formatBeliScore(7.8)).toBe('7.8');
    expect(formatBeliScore(null)).toBe('—');
  });
});
