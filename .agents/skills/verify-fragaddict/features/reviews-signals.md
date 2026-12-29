# Journey: Editable Tropical Reviews, Automatic Ownership Badges & Community Signals (`reviews-signals`)

- **Routes:** `/fragrances/[slug]`, `/api/reviews`, `/api/reviews/[id]`, `/api/reviews/[id]/report`, `/api/similarity-votes/[voteId]/toggle`, `/api/inspired-by-links/[linkId]/rating`
- **Ticket:** `#22`
- **E2E Spec:** `tests/e2e/reviews-signals.spec.ts`
- **Proof Captures:**
  - `reviews-signals-detail-empty` — `/fragrances/armaf-club-de-nuit-intense-man-edt` (`fullPage: false`) at `390x844` and `1440x900`
  - `reviews-signals-sheet` — saved by `tests/e2e/reviews-signals.spec.ts` showing the open Write Review `ResponsiveSheet` (`Drawer` on mobile, `Dialog` on desktop)
  - `reviews-signals-detail` — saved by `tests/e2e/reviews-signals.spec.ts` showing live `Tropical Wear Context` bars, `Ownership Badge`s, `Inspired-By Link` ratings, and `Similarity Vote` toggles

## Preconditions

- Isolated Neon Postgres `test` branch (`TEST_DATABASE_URL`) contains the seeded catalog and schema (`reviews`, `similarity_vote_entries`, `inspired_by_ratings`, `review_reports`).
- Authenticated tests sign in via `POST /api/test/auth/session` and clean up ephemeral accounts in `afterEach` via `DELETE /api/test/auth/session` (cascading all ephemeral rows with zero aggregate drift).

## User Steps Verified

1. Signed-out visitors clicking `Write Review`, `Rate closeness`, or a `Similarity Vote` button on `/fragrances/[slug]` are redirected to `/login?next=/fragrances/[slug]`.
2. Signed-in Collectors open the lazy-loaded Write Review `ResponsiveSheet` (`Drawer` on mobile `390x844`, `Dialog` on desktop `1440x900`), with `>= 16px` mobile inputs and zero ecommerce copy.
3. Submitting a Review (1–5 rating, multi-select `Wear Context`, longevity, projection, commentary) updates `Community Rating`, `Tropical Wear Context` bars, and `Longevity` / `Projection` strips immediately.
4. Submitting a second Review for the same Fragrance edits the existing Review in place (unique `(collector_id, fragrance_id)` constraint, no duplicate rows).
5. Updating a Collector's `Shelf Entry` (`none` → `Tried` → `Owned` + `Full Bottle`) automatically updates the `Ownership Badge` displayed on their Review (`none` → `Tried` → `Owned Full Bottle`) via live `LEFT JOIN shelf_entries`.
6. `"Owned / Tried only"` and interactive `Wear Context` bar filters filter Reviews accurately both independently and combined.
7. `Similarity Vote` toggles persist per Collector without duplicate inflation (toggle on `+1`, reload persists, toggle off returns to baseline).
8. `Inspired-By Link` Closeness & `Performance vs. Original` ratings persist per Collector and re-rating updates in place without inflating `ratingCount`.
9. `Review Report / Flag` persists per Collector (`409` on duplicate report) and renders `Reported` state across reloads.
10. Privacy check: `privateNote` from a reviewer's `Shelf Entry` never leaks into `/fragrances/[slug]` DOM, raw HTML, or `RSC: 1` payloads for anonymous or secondary signed-in Collectors.

## Core Invariants

- **One editable Review per Collector per Fragrance:** Enforced by Postgres unique index `reviews_collector_fragrance_uidx`.
- **Automatic Ownership Badge (Contract #4):** Derived dynamically via `LEFT JOIN shelf_entries` selecting ONLY `status` and `bottleFormat` (never `privateNote`).
- **Per-Collector Signal Integrity:** `similarity_vote_entries`, `inspired_by_ratings`, and `review_reports` enforce unique per-collector constraints and compute live aggregates without stale drift on cascade deletes.
- **Cutout blending & `#16` compatibility:** `InspiredByCard` keeps `<Link>` accessible name `/House — Fragrance/i` without nested interactive elements and preserves `.ibl-thumb` cutout blending.
