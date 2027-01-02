import { afterEach, describe, expect, it } from 'vitest';
import {
  COPILOT_DAILY_QUOTA_LIMIT,
  COPILOT_DRAFT_URL_PATH_MAX_LENGTH,
  COPILOT_EMBEDDING_DIMENSIONS,
  COPILOT_TEST_HALLUCINATE_SENTINEL,
  PH_WEATHER_OPTIONS,
  WEAR_TODAY_PLAN_OPTIONS,
  WhatToWearRequestSchema,
  buildCanonicalOwnedShelfKey,
  buildFragranceSearchDocument,
  buildGroundedShelfAuditOutputSchema,
  buildGroundedVibeDupeOutputSchema,
  buildGroundedWhatToWearOutputSchema,
  buildQuotaSnapshot,
  buildRecRequestBridgeHref,
  computeRrfScore,
  embedTextDeterministic768,
  evaluateSparseRetrieval,
  formatPgVectorLiteral,
  getManilaDateKey,
  isTestAiMockEnabled,
  parseCopilotDraftFromSearchParams,
  parseCopilotDraftFromStorage,
  sanitizeCopilotVibeDraft,
  serializeCopilotDraftForStorage,
  serializeCopilotDraftToPath,
} from '@/domain/copilot';
import { computeOwnedShelfBreakdown, type PublicShelfEntry } from '@/domain/shelf';
import {
  clearTestAiOutboundPayloads,
  generateGroundedShelfAuditRecommendations,
  generateGroundedVibeDupeRecommendations,
  generateGroundedWhatToWearRecommendation,
  getActiveEmbeddingModelId,
  getTestAiOutboundPayloads,
  resolveEmbeddingProvider,
  resolveLiveLanguageModel,
  shouldUseDeterministicEmbedder,
  type CopilotRetrievedCandidate,
} from '@/lib/ai/copilot-model';

function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
  }
  return dot;
}

const SAMPLE_CANDIDATE_1: CopilotRetrievedCandidate = {
  fragrance: {
    id: '11111111-1111-4111-8111-111111111111',
    slug: 'armaf-club-de-nuit-intense-man-edt',
    name: 'Club de Nuit Intense Man',
    concentration: 'EDT',
    priceTier: '₱₱',
    accords: ['Citrus', 'Smoky', 'Woody'],
    notes: {
      top: ['Lemon', 'Pineapple', 'Bergamot'],
      heart: ['Birch', 'Jasmine'],
      base: ['Musk', 'Ambergris'],
    },
    imageUrl: '/bottles/armaf-club-de-nuit-intense-man-edt.png',
    imageFraming: 'png',
    imageWidePad: false,
    imageSoftBg: false,
    needsSpotCheck: false,
    house: {
      id: '22222222-2222-4222-8222-222222222222',
      slug: 'armaf',
      name: 'Armaf',
      originTier: 'Middle Eastern',
    },
    inspiredTargetName: 'Creed Aventus',
    dupeCount: 0,
    inferredWearContexts: ['Hot & Humid', 'Office & Aircon'],
  },
  description: 'Smoky citrus birch powerhouse inspired by Creed Aventus.',
  reviewCount: 4,
  avgRating: 4.5,
  topWearContexts: ['Hot & Humid', 'Office & Aircon'],
  topLongevity: '8h+',
  topProjection: 'Strong',
  commentaryExcerpts: ['Cuts through humid Manila afternoons with strong smoky pineapple.'],
  metrics: {
    vectorSimilarity: 0.62,
    vectorRank: 1,
    ftsScore: 0.45,
    ftsRank: 1,
    rrfScore: computeRrfScore(1, 1),
  },
};

const SAMPLE_CANDIDATE_2: CopilotRetrievedCandidate = {
  fragrance: {
    id: '33333333-3333-4333-8333-333333333333',
    slug: 'scent-therapy-woody-sage',
    name: 'Woody Sage',
    concentration: 'EDP',
    priceTier: '₱',
    accords: ['Salty', 'Aromatic', 'Woody'],
    notes: {
      top: ['Sea Salt', 'Ambrette'],
      heart: ['Sage'],
      base: ['Driftwood'],
    },
    imageUrl: '/bottles/scent-therapy-woody-sage.jpg',
    imageFraming: 'cover',
    imageWidePad: false,
    imageSoftBg: false,
    needsSpotCheck: false,
    house: {
      id: '44444444-4444-4444-8444-444444444444',
      slug: 'scent-therapy',
      name: 'Scent Therapy',
      originTier: 'Filipino Inspired-By',
    },
    inspiredTargetName: 'Jo Malone Wood Sage & Sea Salt',
    dupeCount: 0,
    inferredWearContexts: ['Hot & Humid', 'Office & Aircon'],
  },
  description: 'Airy sea salt and sage daily driver built for Philippine humidity.',
  reviewCount: 2,
  avgRating: 4.2,
  topWearContexts: ['Hot & Humid'],
  topLongevity: '4–6h',
  topProjection: 'Moderate',
  commentaryExcerpts: ['Effortless clean BGC commute scent.'],
  metrics: {
    vectorSimilarity: 0.41,
    vectorRank: 2,
    ftsScore: 0.21,
    ftsRank: 2,
    rrfScore: computeRrfScore(2, 2),
  },
};

describe('Copilot domain & retrieval foundation (#26)', () => {
  const originalMockFlag = process.env.FRAGADDICT_TEST_AI_MOCK;
  const originalVercelEnv = process.env.VERCEL_ENV;

  afterEach(() => {
    if (originalMockFlag === undefined) {
      delete process.env.FRAGADDICT_TEST_AI_MOCK;
    } else {
      process.env.FRAGADDICT_TEST_AI_MOCK = originalMockFlag;
    }
    if (originalVercelEnv === undefined) {
      delete process.env.VERCEL_ENV;
    } else {
      process.env.VERCEL_ENV = originalVercelEnv;
    }
  });

  it('produces deterministic unit-normalized 768-dim vectors with meaningful cosine similarity', () => {
    const doc = buildFragranceSearchDocument({
      name: 'Club de Nuit Intense Man',
      houseName: 'Armaf',
      originTier: 'Middle Eastern',
      concentration: 'EDT',
      priceTier: '₱₱',
      aliases: ['CDNIM'],
      accords: ['Citrus', 'Smoky', 'Woody'],
      notes: { top: ['Lemon', 'Pineapple'], heart: ['Birch'], base: ['Musk'] },
      description: 'Smoky pineapple birch alternative to Creed Aventus.',
      inferredWearContexts: ['Hot & Humid', 'Office & Aircon'],
      inspiredTargetNames: ['Creed Aventus'],
      dupeNames: [],
      reviewSummary: {
        reviewCount: 3,
        avgRating: 4.6,
        topWearContexts: ['Hot & Humid'],
        topLongevity: '8h+',
        topProjection: 'Strong',
        commentaryExcerpts: ['Lasts all day in humid Manila commute.'],
      },
    });

    expect(doc).toContain('Inspired-By Dupe Of: Creed Aventus');
    expect(doc).toContain('Community Reviews (3, avg 4.6/5, longevity 8h+, projection Strong)');
    expect(doc).toContain('Lasts all day in humid Manila commute.');

    const vDoc = embedTextDeterministic768(doc);
    const vDocRepeat = embedTextDeterministic768(doc);
    const vRelated = embedTextDeterministic768('smoky pineapple dupe for Creed Aventus humid Manila commute');
    const vUnrelated = embedTextDeterministic768('xylophone submarine plutonium');

    expect(vDoc).toHaveLength(COPILOT_EMBEDDING_DIMENSIONS);
    expect(vDoc).toEqual(vDocRepeat);
    expect(formatPgVectorLiteral(vDoc).startsWith('[')).toBe(true);

    const simRelated = cosineSimilarity(vDoc, vRelated);
    const simUnrelated = cosineSimilarity(vDoc, vUnrelated);
    expect(simRelated).toBeGreaterThan(0.35);
    expect(simUnrelated).toBeLessThan(0.15);
    expect(simRelated).toBeGreaterThan(simUnrelated);
  });

  it('computes Hybrid RRF scores and detects sparse retrieval accurately', () => {
    const bothTop = computeRrfScore(1, 1);
    const vectorOnly = computeRrfScore(1, null);
    const ftsOnly = computeRrfScore(null, 1);
    expect(bothTop).toBeGreaterThan(vectorOnly);
    expect(vectorOnly).toBe(ftsOnly);

    expect(evaluateSparseRetrieval([])).toBe(true);
    expect(
      evaluateSparseRetrieval([
        {
          vectorSimilarity: 0.08,
          vectorRank: 1,
          ftsScore: 0,
          ftsRank: null,
          rrfScore: computeRrfScore(1, null),
        },
      ]),
    ).toBe(true);
    expect(
      evaluateSparseRetrieval([
        {
          vectorSimilarity: 0.45,
          vectorRank: 1,
          ftsScore: 0.25,
          ftsRank: 1,
          rrfScore: computeRrfScore(1, 1),
        },
      ]),
    ).toBe(false);
  });

  it('enforces strict Zod grounding constraint and rejects hallucinated or duplicate Fragrance IDs', () => {
    const allowedIds = [
      SAMPLE_CANDIDATE_1.fragrance.id,
      SAMPLE_CANDIDATE_2.fragrance.id,
    ];
    const schema = buildGroundedVibeDupeOutputSchema(allowedIds);

    const valid = schema.safeParse({
      summary: 'Two verified catalog matches for humid Manila commutes.',
      recommendations: [
        {
          fragranceId: SAMPLE_CANDIDATE_1.fragrance.id,
          matchLabel: 'Closest Dupe Match',
          reason: 'Smoky pineapple and birch inspired by Creed Aventus.',
          wearTip: '2–3 sprays for outdoor commute.',
        },
      ],
    });
    expect(valid.success).toBe(true);

    const hallucinated = schema.safeParse({
      summary: 'Hallucinated bottle outside retrieval.',
      recommendations: [
        {
          fragranceId: '00000000-0000-4000-8000-00000000dead',
          matchLabel: 'Fake Pick',
          reason: 'Not in verified retrieved catalog candidates.',
          wearTip: 'Should be rejected.',
        },
      ],
    });
    expect(hallucinated.success).toBe(false);

    const duplicate = schema.safeParse({
      summary: 'Duplicate pick test.',
      recommendations: [
        {
          fragranceId: SAMPLE_CANDIDATE_1.fragrance.id,
          matchLabel: 'First',
          reason: 'First valid mention of this bottle.',
          wearTip: '2 sprays.',
        },
        {
          fragranceId: SAMPLE_CANDIDATE_1.fragrance.id,
          matchLabel: 'Duplicate',
          reason: 'Second duplicate mention should be rejected.',
          wearTip: '2 sprays.',
        },
      ],
    });
    expect(duplicate.success).toBe(false);
  });

  it('proves mock AI seam returns grounded picks and rejects hallucinated IDs with $0 LLM spend', async () => {
    process.env.FRAGADDICT_TEST_AI_MOCK = '1';
    delete process.env.VERCEL_ENV;

    const okResult = await generateGroundedVibeDupeRecommendations({
      prompt: 'Affordable smoky pineapple dupe for Creed Aventus',
      mode: 'dupe',
      wearContext: 'Hot & Humid',
      priceTier: '₱₱',
      candidates: [SAMPLE_CANDIDATE_1, SAMPLE_CANDIDATE_2],
    });
    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.provider).toBe('mock:v3');
      expect(okResult.output.recommendations.length).toBeGreaterThanOrEqual(1);
      for (const rec of okResult.output.recommendations) {
        expect([
          SAMPLE_CANDIDATE_1.fragrance.id,
          SAMPLE_CANDIDATE_2.fragrance.id,
        ]).toContain(rec.fragranceId);
      }
    }

    const rejectedResult = await generateGroundedVibeDupeRecommendations({
      prompt: `Find me a scent ${COPILOT_TEST_HALLUCINATE_SENTINEL}`,
      mode: 'vibe',
      candidates: [SAMPLE_CANDIDATE_1],
    });
    expect(rejectedResult.ok).toBe(false);
    if (!rejectedResult.ok) {
      expect(rejectedResult.code).toBe('schema_validation_failed');
      expect(rejectedResult.rejectedIds).toContain(
        '00000000-0000-4000-8000-00000000dead',
      );
    }
  });

  it('always fails closed on test AI mock seam and deterministic embedding fallback in staging and production', () => {
    expect(
      isTestAiMockEnabled({
        FRAGADDICT_TEST_AI_MOCK: '1',
        VERCEL_ENV: 'production',
      }),
    ).toBe(false);
    expect(
      isTestAiMockEnabled({
        FRAGADDICT_TEST_AI_MOCK: '1',
        VERCEL_ENV: 'preview',
      }),
    ).toBe(false);
    expect(
      isTestAiMockEnabled({
        FRAGADDICT_TEST_AI_MOCK: '1',
        APP_ENV: 'staging',
      }),
    ).toBe(false);
    expect(
      isTestAiMockEnabled({
        FRAGADDICT_TEST_AI_MOCK: '1',
        APP_ENV: 'production',
      }),
    ).toBe(false);
    expect(
      isTestAiMockEnabled({
        FRAGADDICT_TEST_AI_MOCK: '1',
        APP_ENV: 'test',
        NODE_ENV: 'production',
      }),
    ).toBe(true);
    expect(isTestAiMockEnabled({ FRAGADDICT_TEST_AI_MOCK: '0' })).toBe(false);

    expect(shouldUseDeterministicEmbedder({ APP_ENV: 'staging' })).toBe(false);
    expect(shouldUseDeterministicEmbedder({ APP_ENV: 'production' })).toBe(false);
    expect(shouldUseDeterministicEmbedder({ VERCEL_ENV: 'preview' })).toBe(false);
    expect(
      shouldUseDeterministicEmbedder({
        APP_ENV: 'staging',
        FRAGADDICT_TEST_AI_MOCK: '1',
      }),
    ).toBe(false);
    expect(shouldUseDeterministicEmbedder({ APP_ENV: 'development' })).toBe(true);
    expect(
      shouldUseDeterministicEmbedder({
        APP_ENV: 'test',
        NODE_ENV: 'production',
        FRAGADDICT_TEST_AI_MOCK: '1',
      }),
    ).toBe(true);
    expect(
      shouldUseDeterministicEmbedder({
        APP_ENV: 'development',
        OPENAI_API_KEY: 'sk-live',
      }),
    ).toBe(false);
  });

  it('computes 5/day Manila quota snapshots and /recs bridge URLs accurately', () => {
    const utcEvening = new Date('2026-04-12T17:00:00.000Z'); // 2026-04-13 01:00 Asia/Manila
    expect(getManilaDateKey(utcEvening)).toBe('2026-04-13');

    const fresh = buildQuotaSnapshot(0, utcEvening);
    expect(fresh.limit).toBe(COPILOT_DAILY_QUOTA_LIMIT);
    expect(fresh.remaining).toBe(5);

    const exhausted = buildQuotaSnapshot(5, utcEvening);
    expect(exhausted.remaining).toBe(0);

    const href = buildRecRequestBridgeHref({
      prompt: 'Rare hinoki incense for Baguio fog',
      wearContext: 'Rainy Days',
      priceTier: '₱₱₱',
    });
    expect(href).toContain('/ask?');
    expect(href).toContain('compose=1');
    expect(href).toContain('prompt=Rare+hinoki+incense+for+Baguio+fog');
  });

  it('computes deterministic shelfHash keys and enforces Shelf Audit & What to Wear Zod constraints (#27)', () => {
    const idA = '11111111-1111-4111-8111-111111111111';
    const idB = '33333333-3333-4333-8333-333333333333';
    const idC = '55555555-5555-4555-8555-555555555555';

    const key1 = buildCanonicalOwnedShelfKey([
      { fragranceId: idB, bottleFormat: 'Decant', personalRating: 4 },
      { fragranceId: idA, bottleFormat: 'Full Bottle', personalRating: 5 },
    ]);
    const key2 = buildCanonicalOwnedShelfKey([
      { fragranceId: idA, bottleFormat: 'Full Bottle', personalRating: 5 },
      { fragranceId: idB, bottleFormat: 'Decant', personalRating: 4 },
    ]);
    const keyChanged = buildCanonicalOwnedShelfKey([
      { fragranceId: idA, bottleFormat: 'Full Bottle', personalRating: 5 },
    ]);
    expect(key1).toBe(key2);
    expect(key1).not.toBe(keyChanged);

    // Shelf Audit rejects already-owned and unverified IDs
    const auditSchema = buildGroundedShelfAuditOutputSchema([idB, idC], [idA]);
    expect(
      auditSchema.safeParse({
        summary: 'Audited your Owned Shelf and found a Night Out gap.',
        gapHighlights: ['Zero Owned coverage for Night Out / Date.'],
        recommendations: [
          {
            fragranceId: idB,
            gapAddressed: 'Fills Night Out / Date',
            reason: 'Adds warm gourmand depth to balance your fresh rotation.',
            wearTip: '2–3 sprays for Poblacion evenings.',
          },
        ],
      }).success,
    ).toBe(true);
    expect(
      auditSchema.safeParse({
        summary: 'Attempted to recommend already owned bottle.',
        gapHighlights: ['Gap'],
        recommendations: [
          {
            fragranceId: idA,
            gapAddressed: 'Already Owned',
            reason: 'Should fail because idA is already owned.',
            wearTip: '2 sprays.',
          },
        ],
      }).success,
    ).toBe(false);

    // What to Wear Today strictly constrains to Owned Shelf IDs
    const wearSchema = buildGroundedWhatToWearOutputSchema([idA, idB]);
    expect(
      wearSchema.safeParse({
        summary: 'Reach for your owned fresh bottle today.',
        primaryPick: {
          fragranceId: idA,
          reason: 'Built for Manila heat and humidity.',
          sprayGuide: '2–3 light sprays.',
        },
        runnerUp: {
          fragranceId: idB,
          reason: 'Clean decant backup.',
        },
      }).success,
    ).toBe(true);
    expect(
      wearSchema.safeParse({
        summary: 'Non-owned bottle pick.',
        primaryPick: {
          fragranceId: idC,
          reason: 'Not on Owned Shelf.',
          sprayGuide: '2 sprays.',
        },
        runnerUp: null,
      }).success,
    ).toBe(false);
  });

  it('never includes private Shelf Entry notes in outbound Shelf Audit or What to Wear LLM prompts (#27)', async () => {
    process.env.FRAGADDICT_TEST_AI_MOCK = '1';
    delete process.env.VERCEL_ENV;
    clearTestAiOutboundPayloads();

    const secretNote = 'TOP_SECRET_UNIT_PRIVATE_NOTE_DO_NOT_SEND_TO_LLM';
    const ownedEntryWithAttachedPrivateNote = {
      id: '99999999-9999-4999-8999-999999999999',
      status: 'Owned',
      bottleFormat: 'Full Bottle',
      personalRating: 5,
      displayOrder: 0,
      isSignatureTray: true,
      pairedShelfSlugs: [],
      privateNote: secretNote,
      fragrance: {
        ...SAMPLE_CANDIDATE_2.fragrance,
        launchYear: 2023,
        description: SAMPLE_CANDIDATE_2.description,
      },
    } as unknown as PublicShelfEntry;

    const breakdown = computeOwnedShelfBreakdown([ownedEntryWithAttachedPrivateNote]);

    const auditRes = await generateGroundedShelfAuditRecommendations({
      ownedEntries: [ownedEntryWithAttachedPrivateNote],
      breakdown,
      candidates: [SAMPLE_CANDIDATE_1],
    });
    expect(auditRes.ok).toBe(true);

    const wearRes = await generateGroundedWhatToWearRecommendation({
      weather: 'Hot & Humid',
      plan: 'Commute',
      note: 'Morning commute to BGC',
      ownedEntries: [ownedEntryWithAttachedPrivateNote],
    });
    expect(wearRes.ok).toBe(true);

    const outboundPayloads = getTestAiOutboundPayloads();
    expect(outboundPayloads.length).toBe(2);
    for (const payload of outboundPayloads) {
      expect(payload.systemPrompt).not.toContain(secretNote);
      expect(payload.userPrompt).not.toContain(secretNote);
    }

    // Also prove What to Wear Today rejects non-owned IDs via mock sentinel
    const rejectedWear = await generateGroundedWhatToWearRecommendation({
      weather: 'Hot & Humid',
      plan: 'Commute',
      note: COPILOT_TEST_HALLUCINATE_SENTINEL,
      ownedEntries: [ownedEntryWithAttachedPrivateNote],
    });
    expect(rejectedWear.ok).toBe(false);
    if (!rejectedWear.ok) {
      expect(rejectedWear.code).toBe('schema_validation_failed');
    }
  });

  it('serializes, parses, and sanitizes signed-out Copilot drafts across URL and sessionStorage (#51)', () => {
    // Empty / default draft returns null and plain /copilot path
    expect(
      sanitizeCopilotVibeDraft({
        mode: 'vibe',
        prompt: '   ',
        wearContext: null,
        priceTier: null,
      }),
    ).toBeNull();
    expect(
      serializeCopilotDraftToPath({
        mode: 'vibe',
        prompt: '',
        wearContext: null,
        priceTier: null,
      }),
    ).toBe('/guide');
    expect(
      serializeCopilotDraftForStorage({
        mode: 'vibe',
        prompt: '',
        wearContext: null,
        priceTier: null,
      }),
    ).toBeNull();

    // Full draft round-trips cleanly through URL path & searchParams
    const draft = {
      mode: 'dupe' as const,
      prompt: 'Affordable smoky pineapple dupe for Creed Aventus in Manila heat',
      wearContext: 'Hot & Humid' as const,
      priceTier: '₱₱' as const,
    };
    const path = serializeCopilotDraftToPath(draft);
    expect(path.startsWith('/guide?')).toBe(true);
    expect(path.length).toBeLessThan(500);

    const parsedFromUrl = parseCopilotDraftFromSearchParams(
      new URLSearchParams(path.split('?')[1]),
    );
    expect(parsedFromUrl).toEqual(draft);

    // Next.js record searchParams with array values also parses cleanly
    const parsedFromRecord = parseCopilotDraftFromSearchParams({
      mode: ['dupe', 'vibe'],
      prompt: ['Clean BGC office scent'],
      wearContext: 'Office & Aircon',
      priceTier: '₱',
    });
    expect(parsedFromRecord).toEqual({
      mode: 'dupe',
      prompt: 'Clean BGC office scent',
      wearContext: 'Office & Aircon',
      priceTier: '₱',
    });

    // Invalid enum values and control characters are sanitized safely
    const sanitized = sanitizeCopilotVibeDraft({
      mode: 'invalid-mode',
      prompt: 'Hello\u0000\u0007World',
      wearContext: 'Antarctica',
      priceTier: '$$$',
    });
    expect(sanitized).toEqual({
      mode: 'vibe',
      prompt: 'HelloWorld',
      wearContext: null,
      priceTier: null,
    });

    // Long 500-char prompt is preserved in storage and safely bounded in URL path (<= 480 chars for onboarding `next`)
    const longPrompt = 'a'.repeat(480);
    const longPath = serializeCopilotDraftToPath({
      mode: 'dupe',
      prompt: longPrompt,
      wearContext: 'Date & Night',
      priceTier: '₱₱₱₱',
    });
    expect(longPath.length).toBeLessThanOrEqual(COPILOT_DRAFT_URL_PATH_MAX_LENGTH);

    // ₱-heavy, punctuation-heavy, and emoji/UTF-8 prompts stay strictly <= 480 chars and round-trip cleanly without broken surrogates
    const trickyPrompts = [
      '₱'.repeat(200),
      '!@#$%^&*()[]{}|;:,./<>?~'.repeat(20),
      '🍋🌲🔥✨🇵🇭'.repeat(40),
      `Budget under ₱₱₱₱?! Need 🍋🔥 scent for humid BGC commute! ${'₱✨!'.repeat(80)}`,
    ];
    for (const trickyPrompt of trickyPrompts) {
      const serialized = serializeCopilotDraftToPath({
        mode: 'dupe',
        prompt: trickyPrompt,
        wearContext: 'Date & Night',
        priceTier: '₱₱₱₱',
      });
      expect(serialized.length).toBeLessThanOrEqual(COPILOT_DRAFT_URL_PATH_MAX_LENGTH);
      expect(serialized.startsWith('/guide?')).toBe(true);

      const roundTripped = parseCopilotDraftFromSearchParams(
        new URLSearchParams(serialized.split('?')[1]),
      );
      expect(roundTripped).not.toBeNull();
      expect(roundTripped?.mode).toBe('dupe');
      expect(roundTripped?.wearContext).toBe('Date & Night');
      expect(roundTripped?.priceTier).toBe('₱₱₱₱');
      // Verify no unpaired UTF-16 surrogates were produced during trimming
      expect(roundTripped!.prompt).toBe(roundTripped!.prompt.toWellFormed());
      expect(trickyPrompt.startsWith(roundTripped!.prompt)).toBe(true);
    }

    const storedJson = serializeCopilotDraftForStorage({
      mode: 'dupe',
      prompt: longPrompt,
      wearContext: 'Date & Night',
      priceTier: '₱₱₱₱',
    });
    expect(storedJson).toBeTruthy();
    const restoredFromStorage = parseCopilotDraftFromStorage(storedJson);
    expect(restoredFromStorage?.prompt).toHaveLength(480);
    expect(restoredFromStorage?.mode).toBe('dupe');
    expect(restoredFromStorage?.wearContext).toBe('Date & Night');
    expect(restoredFromStorage?.priceTier).toBe('₱₱₱₱');

    // Corrupt storage JSON fails closed to null
    expect(parseCopilotDraftFromStorage('{not valid json')).toBeNull();
    expect(parseCopilotDraftFromStorage(null)).toBeNull();
  });

  it('supports Google Gemini free-tier models with paid-model safety guard and fail-closed staging/prod checks', () => {
    // Default Google free-tier LLM selection
    const googleOk = resolveLiveLanguageModel({
      COPILOT_AI_PROVIDER: 'google',
      GOOGLE_GENERATIVE_AI_API_KEY: 'AIza-test-key',
    });
    expect(googleOk.ok).toBe(true);
    if (googleOk.ok) {
      expect(googleOk.provider).toBe('google:gemini-3.5-flash-lite');
    }

    // Missing Gemini key fails closed when google is selected
    const googleMissing = resolveLiveLanguageModel({
      COPILOT_AI_PROVIDER: 'google',
    });
    expect(googleMissing.ok).toBe(false);

    // Paid-only Gemini model is blocked by default free-tier guard
    const paidBlocked = resolveLiveLanguageModel({
      COPILOT_AI_PROVIDER: 'google',
      GOOGLE_GENERATIVE_AI_API_KEY: 'AIza-test-key',
      COPILOT_GEMINI_MODEL: 'gemini-3.1-pro-preview',
    });
    expect(paidBlocked.ok).toBe(false);
    if (!paidBlocked.ok) {
      expect(paidBlocked.error).toMatch(/free-tier safety guard/i);
    }

    // Explicit opt-out allows paid Gemini models if operator later upgrades
    const paidAllowed = resolveLiveLanguageModel({
      COPILOT_AI_PROVIDER: 'google',
      GOOGLE_GENERATIVE_AI_API_KEY: 'AIza-test-key',
      COPILOT_GEMINI_MODEL: 'gemini-3.1-pro-preview',
      COPILOT_ALLOW_PAID_GEMINI_MODELS: '1',
    });
    expect(paidAllowed.ok).toBe(true);

    // Embedding provider resolution & model-prefixed vector-space IDs
    expect(
      resolveEmbeddingProvider({
        COPILOT_AI_PROVIDER: 'google',
        GOOGLE_GENERATIVE_AI_API_KEY: 'AIza-test-key',
      }),
    ).toBe('google');
    expect(
      shouldUseDeterministicEmbedder({
        APP_ENV: 'staging',
        COPILOT_AI_PROVIDER: 'google',
        GOOGLE_GENERATIVE_AI_API_KEY: 'AIza-test-key',
      }),
    ).toBe(false);
    expect(
      shouldUseDeterministicEmbedder({
        APP_ENV: 'staging',
        COPILOT_AI_PROVIDER: 'google',
      }),
    ).toBe(false);
    expect(
      getActiveEmbeddingModelId({
        APP_ENV: 'staging',
        COPILOT_EMBEDDING_PROVIDER: 'google',
        GOOGLE_GENERATIVE_AI_API_KEY: 'AIza-test-key',
      }),
    ).toBe('google:gemini-embedding-2:768');
    expect(
      getActiveEmbeddingModelId({
        APP_ENV: 'production',
        COPILOT_EMBEDDING_PROVIDER: 'openai',
        OPENAI_API_KEY: 'sk-test',
      }),
    ).toBe('openai:text-embedding-3-small:768');
  });

  it('enforces orthogonal Weather and Plans rows with zero overlap in Wear Today (#73)', () => {
    expect(PH_WEATHER_OPTIONS).toEqual([
      'Hot & Humid',
      'Breezy',
      'Rainy',
      'Cool / Aircon',
    ]);
    expect(WEAR_TODAY_PLAN_OPTIONS).toEqual([
      'Commute',
      'Work / School',
      'Casual',
      'Date / Night Out',
      'Formal',
    ]);

    const weatherSet = new Set<string>(PH_WEATHER_OPTIONS);
    const overlaps = WEAR_TODAY_PLAN_OPTIONS.filter((plan) => weatherSet.has(plan));
    expect(overlaps).toEqual([]);

    const valid = WhatToWearRequestSchema.safeParse({
      weather: 'Rainy',
      plan: 'Date / Night Out',
      note: 'Dinner in Poblacion',
    });
    expect(valid.success).toBe(true);

    const invalidWeather = WhatToWearRequestSchema.safeParse({
      weather: 'Cold Aircon',
      plan: 'Work / School',
    });
    expect(invalidWeather.success).toBe(false);

    const invalidPlan = WhatToWearRequestSchema.safeParse({
      weather: 'Hot & Humid',
      plan: 'Rainy Days',
    });
    expect(invalidPlan.success).toBe(false);
  });
});
