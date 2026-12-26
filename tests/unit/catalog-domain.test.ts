import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CONCENTRATIONS,
  HOUSE_ORIGIN_TIERS,
  PRICE_TIERS,
  WEAR_CONTEXTS,
  getAccordColor,
  inferWearContextsFromProfile,
} from '@/domain/catalog';

const REPO_ROOT = process.cwd();

describe('catalog domain & starter seed contract', () => {
  it('locks canonical glossary enums', () => {
    expect(CONCENTRATIONS).toHaveLength(6);
    expect(PRICE_TIERS).toEqual(['₱', '₱₱', '₱₱₱', '₱₱₱₱']);
    expect(HOUSE_ORIGIN_TIERS).toHaveLength(6);
    expect(WEAR_CONTEXTS).toHaveLength(5);
  });

  it('covers 20 houses, 20 fragrances, all 6 concentrations, and all 4 price tiers', () => {
    const seedRaw = fs.readFileSync(path.join(REPO_ROOT, 'data', 'prototype-seed.json'), 'utf8');
    const seed = JSON.parse(seedRaw) as {
      houses: Array<{ slug: string }>;
      fragrances: Array<{
        slug: string;
        concentration: string;
        priceTier: string;
        accords: string[];
      }>;
      inspiredByLinks: Array<{ id: string }>;
    };

    expect(seed.houses).toHaveLength(20);
    expect(seed.fragrances).toHaveLength(20);
    expect(seed.inspiredByLinks).toHaveLength(6);

    const seenConcentrations = new Set(seed.fragrances.map((f) => f.concentration));
    for (const c of CONCENTRATIONS) {
      expect(seenConcentrations.has(c)).toBe(true);
    }

    const seenTiers = new Set(seed.fragrances.map((f) => f.priceTier));
    for (const t of PRICE_TIERS) {
      expect(seenTiers.has(t)).toBe(true);
    }
  });

  it('keeps only valid non-zero, non-watermarked bottle assets in public/bottles', () => {
    const bottlesDir = path.join(REPO_ROOT, 'public', 'bottles');
    const files = fs.readdirSync(bottlesDir).sort();

    expect(files).not.toContain('creed-aventus.jpg');
    expect(files).not.toContain('rasasi-hawas-for-him.jpg');
    expect(files).toHaveLength(12);

    for (const file of files) {
      const stat = fs.statSync(path.join(bottlesDir, file));
      expect(stat.size).toBeGreaterThan(0);
    }
  });

  it('infers tropical wear contexts deterministically and falls back safely for accord colors', () => {
    expect(inferWearContextsFromProfile(['Marine', 'Salty'], 'Cologne')).toContain(
      'Commute / Heat',
    );
    expect(inferWearContextsFromProfile(['Vanilla', 'Tobacco'], 'EDP')).toContain(
      'Night Out / Date',
    );
    expect(inferWearContextsFromProfile(['Ozonic', 'Petrichor'], 'EDP')).toContain('Rainy / Cool');
    expect(getAccordColor('Unknown Accord')).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });
});
