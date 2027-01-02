# Journey: `copilot-retrieval` — AI Copilot Retrieval Foundation & Vibe / Dupe Finder (`#26`)

## Routes & APIs Covered

- `/copilot` (Server Component + `CopilotClient` Vibe / Dupe Finder)
- `GET /api/copilot/vibe-dupe` (Collector daily quota snapshot)
- `POST /api/copilot/vibe-dupe` (768-dim `pgvector` + Postgres FTS Hybrid RRF retrieval, Vercel AI SDK generation with strict Zod ID grounding, sparse `/recs` bridge, and atomic 5/day quota enforcement)

## Preconditions

- Isolated `TEST_DATABASE_URL` pushed with `fragrance_embeddings` (`vector(768)` + HNSW cosine index) and `copilot_usage_events`.
- Seeded published catalog synced into `fragrance_embeddings` via `seedCatalog()`.
- Edge-only test seams enabled in Playwright (`FRAGADDICT_TEST_AUTH_ENABLED=1`, `FRAGADDICT_TEST_AI_MOCK=1`; both fail closed in `APP_ENV=staging` and `APP_ENV=production`).

## Verified User Steps & Invariants

1. **Public Gallery Monochrome `/copilot` & Auth Redirect:**
   - Loads cleanly at `390x844` and `1440x900` with zero console/page errors, zero horizontal overflow, and zero banned ecommerce strings.
   - Submitting while signed out redirects cleanly to `/login?next=%2Fcopilot`.
2. **Published-Only Isolation (Contract #1):**
   - A newly submitted `Pending` fragrance is never indexed or returned by Hybrid RRF search.
3. **Review Impressions & Tropical Wear Context Indexing:**
   - Writing a live `Review` on a published fragrance refreshes its `fragrance_embeddings` document so distinctive community review impressions are retrievable via Hybrid RRF.
4. **Grounded Vibe / Dupe Finder & 2-Tap Add to Shelf:**
   - Returns clickable catalog `Fragrance` cards (`CatalogSpecimenCard`) with live 2-tap `+` / `✓` `ResponsiveSheet` Shelf saves.
5. **Strict Zod Grounding Constraint:**
   - Triggering an unverified/hallucinated Fragrance ID via the mock AI seam is rejected (`422`, `grounding_validation_failed`) with zero unverified cards rendered.
6. **Sparse Match Bridge to `/recs`:**
   - Unmatched queries return a transparent sparse fallback (consuming 0 daily calls) with a CTA to `/recs?compose=1&prompt=...` that auto-opens and pre-fills the human `Post Rec Request` sheet.
7. **Server-Side 5 Calls/Day Quota:**
   - Quota decrements `5 -> 4 -> 3 -> 2 -> 1 -> 0`, disables submission with a clear reset notice, and cleanly blocks call #6 with HTTP `429` (`quota_exceeded`).

## Proof Captures

- `copilot-landing-mobile-390x844.png` / `copilot-landing-desktop-1440x900.png`
- `copilot-vibe-dupe-results-mobile-390x844.png` / `copilot-vibe-dupe-results-desktop-1440x900.png`
