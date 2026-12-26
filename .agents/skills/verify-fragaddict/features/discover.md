# Journey: Discover Catalog Landing (`discover`)

- **Route:** `/` (plus placeholder tab navigation checks for `/recs`, `/copilot`, `/shelf` and `/manifest.webmanifest`)
- **Ticket:** `#14`
- **E2E Spec:** `tests/e2e/discover.spec.ts`
- **Proof Captures:**
  - `discover-home` — `/` (`fullPage: true`) at `390x844` and `1440x900`
  - `discover-dupes` — `/?dupe=1` (`fullPage: false`) at `390x844` and `1440x900`

## Preconditions

- Isolated Neon Postgres `test` branch (`TEST_DATABASE_URL`) has current schema pushed and is seeded twice idempotently (`20 houses`, `20 fragrances`, `6 inspired-by links`) via `tests/e2e/global-setup.ts`.
- Visitor is signed out (public-first access).

## User Steps Verified

1. Open `/` anonymously at `390x844` (mobile) and `1440x900` (desktop).
2. Confirm all 20 published `Fragrance`s render in the `1px` Gallery Monochrome specimen grid (`2` columns mobile, `4` columns desktop) covering all 6 `Concentration`s and 4 PHP `Price Tier` bands.
3. Confirm all 12 valid bottle cutouts load cleanly (`complete && naturalWidth > 0`) on Stone Plinth (`#ECEAE4`) with zero white-box `mix-blend-mode: multiply` isolation artifacts, and all 8 unphotographed/excluded entries (including 0-byte `creed-aventus` and watermarked `rasasi-hawas-for-him`) render as intentional typographic specimen fallback cards.
4. Toggle `Has / Is Dupe` (`/?dupe=1`) and submit `Aventus` through the Base UI `Autocomplete` search bar; verify navigation into `/catalog?q=Aventus&dupe=any` with matching `creed-aventus` visible; click `Clear all` to restore all 20 entries on `/catalog`.
5. Fetch `/manifest.webmanifest` and every referenced icon URL; confirm HTTP `200`, `name: "FragAddict"`, `display: "standalone"`, `start_url: "/"`.
6. Click each of the 4 navigation tabs (`Recs`, `Copilot`, `Shelf`, `Discover`) in the viewport-appropriate nav shell (fixed bottom nav on mobile, inline top nav on desktop).

## Core Invariants

- **Public-first:** HTTP `200` on `/` with zero login required.
- **Strict non-ecommerce boundary:** Zero cart, checkout, buy, or shop CTAs.
- **Zero visual/runtime defects:** Zero console errors, zero uncaught page errors, zero broken images, zero horizontal overflow (`scrollWidth <= clientWidth`).
- **Published-only default:** All catalog queries use `publishedFragrancesWhere()`.
