# Journey: 2-Tap Shelf Entry Writes via `ResponsiveSheet` (`shelf-writes`)

- **Routes:** `/fragrances/[slug]`, `/catalog`, `/`, `/houses/[slug]`, `/@[handle]`, `/api/shelf/entries`, `/api/shelf/entries/[fragranceId]`
- **Ticket:** `#21`
- **E2E Spec:** `tests/e2e/shelf-writes.spec.ts`
- **Proof Captures:**
  - `shelf-writes-fragrance-cta` — `/fragrances/lattafa-khamrah` (`fullPage: false`) at `390x844` and `1440x900`
  - `shelf-writes-catalog-quick-add` — `/catalog` (`fullPage: false`) at `390x844` and `1440x900`
  - `shelf-writes-sheet` — saved by `tests/e2e/shelf-writes.spec.ts` showing the open `ResponsiveSheet` (`Drawer` on mobile, `Dialog` on desktop)
  - `shelf-writes-owner-spotlight` — saved by `tests/e2e/shelf-writes.spec.ts` showing owner-only private note + `Edit Entry` + updated breakdown on `/@[handle]?mode=spotlight`

## Preconditions

- Isolated Neon Postgres `test` branch (`TEST_DATABASE_URL`) contains the seeded catalog and Better Auth schema.
- Authenticated tests sign in via `POST /api/test/auth/session` and clean up ephemeral accounts in `afterEach` via `DELETE /api/test/auth/session` without mutating seeded sample Collectors (`@mikoscent`, `@claire.sniffs`, `@jelo.fragcom`).

## User Steps Verified

1. Signed-out visitors tapping `Add to Shelf` on `/fragrances/[slug]` or quick `+` on `/catalog` are guided cleanly to `/login?next=...` and returned to their exact route after signing in.
2. Signed-in Collectors open the lazy-loaded `ResponsiveSheet` rendered as a swipeable Base UI `Drawer` (with `SwipeArea`, `snapPoints`, `Drawer.VirtualKeyboardProvider`) at `390x844` and a centered Base UI `Dialog` at `1440x900`.
3. Form inputs/textareas inside the sheet maintain `>= 16px` font size to prevent iOS Safari auto-zoom, stay strictly Gallery Monochrome (no ecommerce UI, Carbon Ink selection states), and show an explicit `Owner only` label on the private note field.
4. Collectors select Status (`Owned`, `Wishlist`, `Tried`) and `Bottle Format` (`Full Bottle`, `Decant`, `Sample`) in two taps, optionally add a 1–5 personal rating and private note, and save with shared Base UI `Toast` confirmation.
5. Quick-add buttons on `/catalog` reflect saved state immediately (`data-on-shelf="true"`).
6. The owner sees their private note and `Edit Entry` button inside Spotlight on `/@[handle]`, can edit status/`Bottle Format`/rating/private note, or remove the entry, and observes live updates on `/@[handle]` and its deterministic breakdown.
7. Anonymous requests and a second signed-in Collector see zero trace of the owner's private note in DOM, raw HTML, or RSC payloads; anonymous `GET /api/shelf/entries/[fragranceId]` returns `401`, and a second Collector receives `{ entry: null }`.

## Core Invariants

- **Strict private-note isolation (Contract #4):** `ViewerShelfEntryBadge` and `PublicShelfEntry` omit `privateNote` at the Drizzle `.select({...})` layer; `getOwnerShelfPrivateNotes()` executes solely when `viewer.collector.id === shelf.collector.id`.
- **Single primitive dependency:** `ResponsiveSheet` uses only `@base-ui/react/drawer` and `@base-ui/react/dialog` (zero `vaul`, `Silk`, or runtime CSS-in-JS).
- **Cutout blending preserved (Contract #6):** Quick-add buttons sit as siblings of `.frag-link` inside `.frag-cell`, never wrapping `mix-blend-mode: multiply` bottle photos.
