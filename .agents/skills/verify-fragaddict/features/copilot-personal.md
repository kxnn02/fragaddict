# Journey: `copilot-personal` — AI Copilot Personal Tools: Shelf Audit (`shelfHash` Cached) & What to Wear Today (`#27`)

## Routes & APIs Covered

- `/copilot?tool=shelf-audit` and `/copilot?tool=what-to-wear`
- `POST /api/copilot/shelf-audit` (deterministic Owned Shelf breakdown, `shelfHash` caching, gap-filling non-owned catalog retrieval, strict Zod grounding)
- `POST /api/copilot/what-to-wear` (Philippine context + weather selection constrained strictly to signed-in Collector's Owned Shelf via Zod)
- `GET/DELETE /api/test/ai/last-payload` (edge-only test seam guarded by `FRAGADDICT_TEST_AI_MOCK=1` + `FRAGADDICT_TEST_AUTH_SECRET`; returns `404` in production)

## Verified User Steps & Invariants

1. **Empty Owned Shelf Guidance:**
   - Collectors with 0 Owned bottles see clean empty-shelf guidance on both Shelf Audit and What to Wear Today while consuming `0` daily calls.
2. **Shelf Audit (`shelfHash` Caching & Automatic Invalidation):**
   - First Shelf Audit returns verified non-owned catalog recommendations filling deterministic Philippine Wear Context gaps and decrements daily quota by 1.
   - Repeat Shelf Audit with an unchanged Owned Shelf hits `copilot_shelf_audit_cache` (`cached: true`), returns immediately without calling the LLM, and consumes `0` daily calls.
   - Adding/removing an Owned Shelf Entry changes `shelfHash` and automatically invalidates the cache on the next audit.
3. **What to Wear Today (Owned-Shelf-Only Constraint):**
   - Recommends strictly from the signed-in Collector's `Owned` Shelf (enforced by `buildGroundedWhatToWearOutputSchema(ownedFragranceIds)`).
   - Non-owned / hallucinated IDs are rejected (`422`, `grounding_validation_failed`).
4. **Private Note Exclusion (Contract #4, ADR-0005):**
   - Vitest and Playwright inspect the exact outbound `systemPrompt` and `userPrompt` sent to the mock AI provider seam and assert that saved `ShelfEntry.privateNote` values never appear anywhere in Shelf Audit or What to Wear Today prompts.

## Proof Captures

- `copilot-shelf-audit-mobile-390x844.png` / `copilot-shelf-audit-desktop-1440x900.png`
- `copilot-what-to-wear-mobile-390x844.png` / `copilot-what-to-wear-desktop-1440x900.png`
