import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CONCENTRATIONS,
  HOUSE_ORIGIN_TIERS,
  PRICE_TIERS,
  WEAR_CONTEXTS,
  canonicalizeUuidPair,
  extractReferenceLinks,
  formatPriceTierRange,
  getAccordBarWidth,
  getAccordColor,
  inferWearContextsFromProfile,
  truncateMetaDescription,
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
      similarityVotes: Array<{ id: string }>;
    };

    expect(seed.houses).toHaveLength(20);
    expect(seed.fragrances).toHaveLength(20);
    expect(seed.inspiredByLinks).toHaveLength(6);
    expect(seed.similarityVotes).toHaveLength(4);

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

  it('computes accord bar widths and PHP price tier ranges deterministically', () => {
    expect(getAccordBarWidth(0)).toBe(94);
    expect(getAccordBarWidth(1)).toBe(80);
    expect(getAccordBarWidth(10)).toBe(36);
    expect(getAccordBarWidth(-2)).toBe(94);

    expect(formatPriceTierRange([])).toBe('—');
    expect(formatPriceTierRange(['₱₱₱'])).toBe('₱₱₱');
    expect(formatPriceTierRange(['₱₱₱', '₱', '₱₱'])).toBe('₱–₱₱₱');
  });

  it('canonicalizes similarity fragrance UUID pairs symmetrically and rejects self-pairs', () => {
    expect(canonicalizeUuidPair('b-uuid', 'a-uuid')).toEqual(['a-uuid', 'b-uuid']);
    expect(canonicalizeUuidPair('a-uuid', 'b-uuid')).toEqual(['a-uuid', 'b-uuid']);
    expect(() => canonicalizeUuidPair('same-uuid', 'same-uuid')).toThrow(/self-referential/i);
  });

  it('extracts deduplicated http(s) reference links and keeps physical sniff spots', () => {
    const result = extractReferenceLinks(
      [
        'https://wrenatelier.com.ph',
        'https://www.wrenatelier.com.ph/',
        'javascript:alert(1)',
        'not a valid url',
        'https://artofscent.com/products/smoky-gourmand-parfum-100ml',
        'https://artofscent.com/products/other-release',
      ],
      [
        'Art of Scent (Shangri-La Plaza, Newport Mall)',
        'Official website: https://wrenatelier.com.ph',
        'Official storefront: https://parfumsastraux.com / https://shop.parfumsastraux.com',
      ],
    );

    expect(result.sniffSpots).toEqual(['Art of Scent (Shangri-La Plaza, Newport Mall)']);
    expect(result.links.map((l) => l.href)).toEqual([
      'https://wrenatelier.com.ph/',
      'https://artofscent.com/products/smoky-gourmand-parfum-100ml',
      'https://artofscent.com/products/other-release',
      'https://parfumsastraux.com/',
      'https://shop.parfumsastraux.com/',
    ]);
    expect(result.links[0]?.label).toBe('wrenatelier.com.ph');
    expect(result.links[1]?.label).toBe('artofscent.com/smoky-gourmand-parfum-100…');
    expect(result.links[2]?.label).toBe('artofscent.com/other-release');
    expect(result.links.some((l) => l.href.startsWith('javascript:'))).toBe(false);
  });

  it('truncates SEO meta descriptions on word boundaries', () => {
    expect(truncateMetaDescription('Short description.', 155)).toBe('Short description.');
    const long =
      'A crisp Philippine fragrance profile layered with bergamot, smoky birch, ripe mango, roasted vanilla bean, ambergris, and dry cedarwood crafted for Manila humidity.';
    const truncated = truncateMetaDescription(long, 80);
    expect(truncated.length).toBeLessThanOrEqual(80);
    expect(truncated.endsWith('…')).toBe(true);
    expect(truncated).not.toContain('  ');
  });
});
