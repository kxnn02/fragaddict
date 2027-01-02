# Journey: Catalog Submission (Instant `Pending` on Submitter's Shelf) + Cloudflare R2 Upload (`catalog-submission`)

- **Routes:** `/catalog`, `/@[handle]`, `/api/catalog/houses`, `/api/uploads/presign`, `/api/catalog/submissions`, `/api/test/storage/upload`, `/api/test/storage/object/[...key]`
- **Ticket:** `#23`
- **E2E Spec:** `tests/e2e/catalog-submission.spec.ts`
- **Proof Captures:**
  - `catalog-submission-empty` — `/catalog?q=UnlistedPinoyScent` (`fullPage: false`) at `390x844` and `1440x900`
  - `catalog-submission-sheet` — saved by `tests/e2e/catalog-submission.spec.ts` showing the open Submit Fragrance `ResponsiveSheet` (`Drawer` on mobile, `Dialog` on desktop) with Base UI `Combobox` and uploaded bottle preview
  - `catalog-submission-owner-spotlight` — saved by `tests/e2e/catalog-submission.spec.ts` showing the instant `Pending` badge, moderation notice, and uploaded R2 stub bottle photo on `/@[handle]`
  - `catalog-submission-owner-wall` — saved by `tests/e2e/catalog-submission.spec.ts` showing the `Pending` pill on the submitter's Floating Vanity Wall slab

## Preconditions

- Isolated Neon Postgres `test` branch (`TEST_DATABASE_URL`) contains the seeded catalog and schema (`houses.status`, nullable `fragrances.price_tier`).
- Playwright runs with `FRAGADDICT_TEST_AUTH_ENABLED=1` and `FRAGADDICT_TEST_STORAGE_STUB=1` (edge-only test seams, strictly disabled in production).
- Ephemeral accounts, their `pending` Fragrances, `pending` Houses, and stub R2 files are deleted in `afterEach` via `DELETE /api/test/auth/session`.

## User Steps Verified

1. Signed-out visitors clicking `Submit “...” to Catalog` in `/catalog`'s empty state are redirected to `/login?next=/catalog?q=...` preserving their search context.
2. Signed-in Collectors open the lazy-loaded **Submit Fragrance** `ResponsiveSheet` (`Drawer` `< 768px`, `Dialog` `>= 768px`, inputs `>= 16px`, zero horizontal overflow, zero ecommerce UI).
3. Collectors can either choose an existing published House (via Base UI `Combobox`) or propose a new House (name, origin tier, optional country), enter Fragrance Name, Concentration, optional PHP Price Tier, optional Inspired-By Link target (via Base UI `Combobox` searching published Fragrances), optional accords/notes, and upload an optional bottle photo via `POST /api/uploads/presign` + `PUT` to the Cloudflare R2 adapter (backed by the edge-only storage stub in tests).
4. Invalid file types (e.g., `.svg`) and raw external hotlink URLs are rejected; validated JPG/PNG/WebP uploads render cleanly without broken images, while photo-less submissions fall back to the upright typographic archival box.
5. Submitting immediately displays the new entry on the submitter's own `/@[handle]` Shelf badged `Pending` (Spotlight, Wall, and Tray), allows the submitter to edit their Pending Shelf Entry, and omits broken public `/fragrances/[slug]` or `/houses/[slug]` links while pending.
6. Unapproved `Pending` Fragrances and proposed `Pending` Houses are strictly excluded from Discover (`/`), `/catalog`, `/api/catalog/search`, `/api/catalog/houses`, `/fragrances/[slug]` (`404`), `/houses/[slug]` (`404`), Inspired-By target detail pages, and anonymous or second-Collector views of `/@[handle]` (both HTML and direct `RSC: 1` `text/x-component` payloads).

## Core Invariants

- **Catalog visibility isolation (Contract #1, ADR-0003):** Every public query enforces `publishedFragrancesWhere()` / `publishedHousesWhere()`; `getOwnerPendingShelfEntries()` runs strictly when `viewer.collector.id === shelf.collector.id`.
- **No external hotlinking (`#23`):** `POST /api/catalog/submissions` accepts only collector-scoped `imageKey` references verified against the Cloudflare R2 adapter and derives canonical `imageUrl` server-side.
- **Edge-only storage seam (Contract #5):** Local R2 stub routes fail closed (`404`) unless `FRAGADDICT_TEST_STORAGE_STUB="1"` and `APP_ENV` is neither `staging` nor `production` (`src/domain/env.ts`), and validate HMAC tokens, size limits, and image magic bytes.
