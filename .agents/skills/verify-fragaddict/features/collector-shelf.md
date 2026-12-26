# Journey: Public Collector Shelf (`collector-shelf`)

- **Routes:** `/@[handle]` (rewritten to `/collectors/[handle]`), `/shelf`
- **Ticket:** `#18`
- **E2E Spec:** `tests/e2e/collector-shelf.spec.ts`
- **Proof Captures:**
  - `collector-shelf-wall` — `/@mikoscent` (`fullPage: true`) at `390x844` and `1440x900`
  - `collector-shelf-wall-night` — `/@jelo.fragcom?mode=wall&climate=night` (`fullPage: false`) at `390x844` and `1440x900`
  - `collector-shelf-tray` — `/@jelo.fragcom?mode=tray` (`fullPage: true`) at `390x844` and `1440x900`
  - `collector-shelf-spotlight` — `/@jelo.fragcom?mode=spotlight` (`fullPage: false`) at `390x844` and `1440x900`

## Preconditions

- Isolated Neon Postgres `test` branch (`TEST_DATABASE_URL`) has current schema pushed including `collectors` and `shelf_entries`.
- `tests/e2e/global-setup.ts` seeds the catalog twice idempotently (`20 houses`, `20 fragrances`, `6 inspired-by links`, `4 similarity pairs`, `3 collectors`, `30 shelf entries`), including seeded `privateNote` values on every `Shelf Entry` to verify isolation.
- Visitor is signed out (public-first access).

## User Steps Verified

1. Open `/shelf` anonymously; verify clickable links to `/@mikoscent`, `/@claire.sniffs`, and `/@jelo.fragcom`, zero horizontal overflow, and zero ecommerce UI.
2. Open `/@mikoscent` anonymously at `390x844` and `1440x900`; confirm dynamic `<title>` and `<meta name="description">`, compact header with the physical Shelf owning the first viewport, and zero console/page errors.
3. Verify **Wall** mode renders Full Bottle cutouts, upright typographic archival boxes, `10ml` glass Decant atomizer, and `2ml` folded Sample card flush on cantilevered limestone slabs with zero broken images and zero cutout stacking-context isolation.
4. Click `Night` on the floating PH climate pill; verify `data-mood="night"` and the localized `#1D1C1A` Vitrine Night alcove on `.wall-bottles-row`.
5. Filter by **Bottle Format** (`Decant`, `Sample`, `Full Bottle`, `All`) and switch status tabs (`Owned`, `Wishlist`, `Tried`).
6. Confirm the deterministic **Owned Shelf Breakdown** accurately reports dominant accords, tropical `Wear Context` coverage/gaps, `Bottle Format` mix (`4 Full Bottle`, `1 Decant`, `1 Sample` on `@mikoscent`), and `House` distribution.
7. Switch to **Tray** mode; confirm Sculpted Vanity Tray dish, curved SVG accord arc, `Full Archive` horizontal rail (`10` entries), and tropical balance bar.
8. Switch to **Spotlight** mode; confirm hero floating square limestone plinth, public editorial description/notes, paired dupe jump strip, prev/next rail controls, numbered bottom stone rail (`01.`, `02.`...), and `Full Detail →` link.
9. Click `Share` and confirm the Base UI Toast displays `Copied @mikoscent`.
10. Request `/@definitely-not-a-collector` and confirm HTTP `404` and the Not Found screen.
11. Audit raw HTTP HTML responses, DOM `innerText`, and full `page.content()` (including `<script>` RSC flight payloads) across public routes and confirm zero seeded `privateNote` strings appear anywhere.

## Core Invariants

- **Published-only visibility:** All public Shelf queries apply `publishedFragrancesWhere()`.
- **Strict private-note isolation:** `getPublicCollectorShelf()` and `listPublicCollectorsDirectory()` omit `shelfEntries.privateNote` and `collectors.authUserId` in explicit Drizzle `.select({...})` projections.
- **Cutout blending:** Zero `transform`, `opacity < 1`, or `z-index` on ancestor wrappers containing `mix-blend-mode: multiply` bottle cutouts across Wall, Tray, and Spotlight modes.
- **Strict non-ecommerce boundary:** Zero cart, checkout, buy, or shop CTAs.
