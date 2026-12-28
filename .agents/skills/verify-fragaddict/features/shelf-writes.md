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

1. Signed-out visitors tapping `Add to Shelf` on `/fragrances/[slug]` or quick `+` on `/catalog` are guided cleanly to `/login?next=...` and returned to their exact route after signing in — and new sign-ups preserve `next` through `/onboarding?next=...` back to their original Fragrance/Catalog context.
2. Signed-in Collectors open the lazy-loaded `ResponsiveSheet` rendered as a swipeable Base UI `Drawer` (with active `SwipeArea` when closed, `snapPoints`, `Drawer.VirtualKeyboardProvider`) at `390x844` and a centered Base UI `Dialog` at `1440x900`.
3. Form inputs/textareas inside the sheet maintain `>= 16px` font size to prevent iOS Safari auto-zoom, stay strictly Gallery Monochrome (no ecommerce UI, Carbon Ink selection states, `weight="light"` icons), and show an explicit `Owner only` label on the private note field.
4. Collectors select Status (`Owned`, `Wishlist`, `Tried`) and `Bottle Format` (`Full Bottle`, `Decant`, `Sample`) in two taps, optionally add a 1–5 personal rating and private note, and save with shared Base UI `Toast` confirmation.
5. Quick-add buttons on `/catalog` reflect saved state immediately and stay synced across client-side filter/search changes (`data-on-shelf="true"`).
6. If loading an existing owner private note fails (`500`), `Save Changes` stays disabled (fail-closed) with an inline `Retry` button so saved private notes cannot be wiped accidentally.
7. The owner sees their private note and `Edit Entry` button inside Spotlight on `/@[handle]`, can edit status (e.g., `Owned` → `Tried` → `Owned`), `Bottle Format`, rating, and private note, or remove the entry, and observes live updates on `/@[handle]` and its deterministic breakdown.
8. Anonymous requests and a second signed-in Collector see zero trace of the owner's private note in DOM, raw HTML, or direct `RSC: 1` (`text/x-component`) payloads; anonymous `GET /api/shelf/entries/[fragranceId]` returns `401`, and a second Collector receives `{ entry: null }`.

## Core Invariants

- **Strict private-note isolation (Contract #4):** `ViewerShelfEntryBadge` and `PublicShelfEntry` omit `privateNote` at the Drizzle `.select({...})` layer; `getOwnerShelfPrivateNotes()` executes solely when `viewer.collector.id === shelf.collector.id`.
- **Single primitive dependency & lifecycle (Contract #7):** `ResponsiveSheet` uses only `@base-ui/react/drawer` and `@base-ui/react/dialog` (zero `vaul`, `Silk`, or runtime CSS-in-JS), stays mounted across close transitions, and uses `contextLabel` strictly for domain labels.
- **Cutout blending preserved (Contract #6):** Quick-add buttons sit as siblings of `.frag-link` inside `.frag-cell`, never wrapping `mix-blend-mode: multiply` bottle photos.
- **Prop sync & fail-closed writes (Contract #8):** Filtered catalog badge props sync on change; failed owner note loads block Save until Retry succeeds; server upserts preserve omitted (`undefined`) optional fields.
- **Auth return context (Contract #9):** `next` survives `/login?next=...` → `/shelf?next=...` → `/onboarding?next=...` for both existing sign-ins and new Collector sign-ups.
