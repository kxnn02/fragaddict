import { describe, expect, it } from 'vitest';
import {
  buildRecListHref,
  formatRecDate,
  hasActiveRecFilters,
  normalizeNoteList,
  parseRecListSearchParams,
  RecReplyCreateSchema,
  RecReplyReportCreateSchema,
  RecRequestCreateSchema,
  sortRecReplies,
} from '@/domain/recs';
import { ShelfEntryUpsertSchema } from '@/domain/shelf';

describe('Rec Request search params & URL builders', () => {
  it('parses valid wearContext and priceTier filters and ignores invalid values', () => {
    expect(
      parseRecListSearchParams({
        wearContext: 'Commute / Heat',
        priceTier: '₱₱',
      }),
    ).toEqual({
      wearContext: 'Commute / Heat',
      priceTier: '₱₱',
    });

    expect(
      parseRecListSearchParams({
        wearContext: 'Winter Snow',
        priceTier: '$$$',
      }),
    ).toEqual({
      wearContext: null,
      priceTier: null,
    });
  });

  it('builds canonical /recs hrefs and detects active filters', () => {
    expect(buildRecListHref({})).toBe('/recs');
    expect(buildRecListHref({ wearContext: 'Aircon / Office' })).toBe(
      '/recs?wearContext=Aircon+%2F+Office',
    );
    expect(
      buildRecListHref({ wearContext: 'Night Out / Date', priceTier: '₱₱₱' }),
    ).toBe('/recs?wearContext=Night+Out+%2F+Date&priceTier=%E2%82%B1%E2%82%B1%E2%82%B1');

    expect(hasActiveRecFilters({ wearContext: null, priceTier: null })).toBe(false);
    expect(hasActiveRecFilters({ wearContext: 'Rainy / Cool', priceTier: null })).toBe(true);
  });
});

describe('normalizeNoteList', () => {
  it('splits, trims, deduplicates case-insensitively, and drops blanks', () => {
    expect(normalizeNoteList('  bergamot, Citrus, bergamot , , sea salt\nVetiver  ')).toEqual([
      'bergamot',
      'Citrus',
      'sea salt',
      'Vetiver',
    ]);
    expect(normalizeNoteList('')).toEqual([]);
    expect(normalizeNoteList(null)).toEqual([]);
  });
});

describe('sortRecReplies', () => {
  it('places Picked / Helpful replies first, then sorts by upvoteCount desc and createdAt asc', () => {
    const sorted = sortRecReplies([
      {
        id: 'b',
        isPicked: false,
        upvoteCount: 3,
        createdAt: '2026-04-02T00:00:00.000Z',
      },
      {
        id: 'c',
        isPicked: true,
        upvoteCount: 0,
        createdAt: '2026-04-03T00:00:00.000Z',
      },
      {
        id: 'a',
        isPicked: false,
        upvoteCount: 3,
        createdAt: '2026-04-01T00:00:00.000Z',
      },
      {
        id: 'd',
        isPicked: false,
        upvoteCount: 5,
        createdAt: '2026-04-04T00:00:00.000Z',
      },
    ]);

    expect(sorted.map((r) => r.id)).toEqual(['c', 'd', 'a', 'b']);
  });
});

describe('Rec Request & Reply Zod schemas', () => {
  it('validates RecRequestCreateSchema and normalizes optional fields', () => {
    const parsed = RecRequestCreateSchema.safeParse({
      prompt: 'Looking for a crisp office-safe freshie that survives MRT commute in Manila.',
      wearContext: 'Commute / Heat',
      priceTier: '₱₱',
      preferredNotes: 'bergamot, ambroxan, Bergamot',
      avoidedNotes: 'oud, heavy vanilla',
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.wearContext).toBe('Commute / Heat');
      expect(parsed.data.priceTier).toBe('₱₱');
      expect(parsed.data.preferredNotes).toEqual(['bergamot', 'ambroxan']);
      expect(parsed.data.avoidedNotes).toEqual(['oud', 'heavy vanilla']);
    }

    const minimal = RecRequestCreateSchema.safeParse({
      prompt: 'Need a rainy-day cozy scent for BGC coffee runs.',
      wearContext: '',
      priceTier: '',
    });
    expect(minimal.success).toBe(true);
    if (minimal.success) {
      expect(minimal.data.wearContext).toBeNull();
      expect(minimal.data.priceTier).toBeNull();
      expect(minimal.data.preferredNotes).toEqual([]);
      expect(minimal.data.avoidedNotes).toEqual([]);
    }
  });

  it('rejects too-short prompts and too many notes', () => {
    expect(RecRequestCreateSchema.safeParse({ prompt: 'too short' }).success).toBe(false);
    expect(
      RecRequestCreateSchema.safeParse({
        prompt: 'Looking for a clean citrus fragrance for humid Manila afternoons.',
        preferredNotes: 'a, b, c, d, e, f, g, h, i',
      }).success,
    ).toBe(false);
  });

  it('validates RecReplyCreateSchema enforcing 1-3 deduplicated published Fragrance UUIDs', () => {
    const id1 = '11111111-1111-4111-8111-111111111111';
    const id2 = '22222222-2222-4222-8222-222222222222';
    const id3 = '33333333-3333-4333-8333-333333333333';
    const id4 = '44444444-4444-4444-8444-444444444444';

    const ok = RecReplyCreateSchema.safeParse({
      fragranceIds: [id1, id1, id2],
      explanation: 'Both stay crisp in humid weather without cloying in cold office aircon.',
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.fragranceIds).toEqual([id1, id2]);
    }

    expect(
      RecReplyCreateSchema.safeParse({
        fragranceIds: [],
        explanation: 'Missing tagged fragrances should fail validation.',
      }).success,
    ).toBe(false);

    expect(
      RecReplyCreateSchema.safeParse({
        fragranceIds: [id1, id2, id3, id4],
        explanation: 'More than three tagged fragrances should fail validation.',
      }).success,
    ).toBe(false);

    expect(
      RecReplyCreateSchema.safeParse({
        fragranceIds: [id1],
        explanation: 'Short',
      }).success,
    ).toBe(false);
  });

  it('validates RecReplyReportCreateSchema', () => {
    const ok = RecReplyReportCreateSchema.safeParse({
      reason: 'AI-generated / bot spam',
      details: '  Looks like an automated promotional comment.  ',
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.details).toBe('Looks like an automated promotional comment.');
    }

    expect(
      RecReplyReportCreateSchema.safeParse({
        reason: 'Not a real reason',
      }).success,
    ).toBe(false);
  });

  it('formats dates deterministically in Asia/Manila timezone and accepts createOnly on ShelfEntryUpsertSchema', () => {
    // 2026-04-12T18:30:00Z is Apr 13, 2026 in Asia/Manila (+08:00) regardless of server TZ
    expect(formatRecDate('2026-04-12T18:30:00.000Z')).toBe('Apr 13, 2026');

    const parsed = ShelfEntryUpsertSchema.safeParse({
      fragranceId: '11111111-1111-4111-8111-111111111111',
      status: 'Wishlist',
      bottleFormat: 'Full Bottle',
      createOnly: true,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.createOnly).toBe(true);
    }
  });
});
