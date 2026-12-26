# Journey: Typo-tolerant Catalog Search & Filters (`catalog-search`)

- **Routes:** `/catalog`, `GET /api/catalog/search`, and Discover (`/`) Base UI `Autocomplete`
- **Ticket:** `#17`
- **E2E Spec:** `tests/e2e/catalog-search.spec.ts`
- **Proof Captures:**
  - `catalog-all` — `/catalog` (`fullPage: true`) at `390x844` and `1440x900`
  - `catalog-typo-search` — `/catalog?q=kamrah` (`fullPage: false`) at `390x844` and `1440x900`
  - `catalog-composed-filters` — `/catalog?origin=Middle+Eastern&price=%E2%82%B1%E2%82%B1&concentration=EDP&dupe=is-dupe` (`fullPage: false`) at `390x844` and `1440x900`
  - `catalog-empty-state` — `/catalog?origin=Filipino+Artisan&concentration=Body+Mist` (`fullPage: false`) at `390x844` and `1440x900`

## Preconditions

- Isolated Neon Postgres `test` branch (`TEST_DATABASE_URL`) has current schema pushed including `aliases_text` and the three GIN `pg_trgm` indexes (`houses_name_trgm_idx`, `fragrances_name_trgm_idx`, `fragrances_aliases_text_trgm_idx`).
- `tests/e2e/global-setup.ts` seeds the catalog twice idempotently (`20 houses`, `20 fragrances`, `6 inspired-by links`, `4 similarity pairs`) with practical FragCom PH aliases populated in `aliases` and `aliases_text`.
- Visitor is signed out (public-first access).

## User Steps Verified

1. Open `/` anonymously at `390x844` (mobile) and `1440x900` (desktop); verify Discover's Base UI `Autocomplete` input uses `>= 16px` font size on mobile.
2. Type `"kamrah"` into Discover's `Autocomplete`; confirm `Lattafa — Khamrah` previews in the popup and clicking navigates directly to `/fragrances/lattafa-khamrah`.
3. Return to `/`, type `"aventis"`, confirm `Creed — Aventus` previews, press `Enter`, and confirm transition into `/catalog?q=aventis` showing `Creed — Aventus`.
4. Query `GET /api/catalog/search` for misspellings (`kamrah`, `aventis`, `wren`, `ecstatic`) and FragCom PH aliases (`CDNIM`, `BR540`, `SNOI`, `BDC`); confirm accurate `#1` matches, `matchedAlias` hints on alias queries, and empty array for `zzzznotreal`.
5. Open `/catalog` anonymously; confirm SEO `<title>` and `<meta name="description">`, all 20 published `Fragrance`s, zero horizontal overflow, zero broken images, and zero ecommerce UI.
6. Compose `PHP Price Tier` (`₱₱`), `Concentration` (`EDP`), `House origin tier` (`Middle Eastern`), and `Inspired-By status` (`Is Dupe Of`); confirm URL query parameters update, `French Avenue — Liquid Brun` matches, and results persist across SSR reload.
7. Verify `Has Dupes` + `Commute / Heat` (`Wear Context`) composition (`/catalog?dupe=has-dupes&wear=Commute+%2F+Heat`).
8. Visit `/catalog?origin=Filipino+Artisan&concentration=Body+Mist`; confirm calm empty state with `Clear all filters` link restoring all 20 entries.

## Core Invariants

- **Published-only visibility:** `searchCatalog()`, `getDiscoverCatalog()`, `searchCatalogAutocomplete()`, and `buildDupePredicate()` apply `publishedFragrancesWhere()`.
- **Real Postgres `pg_trgm` matching:** GIN trigram indexes power typo-tolerant search across `houses.name`, `fragrances.name`, and `fragrances.aliases_text` without hardcoded typo aliases.
- **Strict non-ecommerce boundary:** Zero cart, checkout, buy, or shop CTAs.
- **Gallery Monochrome & blending parity:** Reuses `CatalogSpecimenCard` in the `1px` grid; Stone Plinth thumbnails inside the Autocomplete popup keep zero `transform`, `opacity < 1`, or `z-index` on cutout wrappers.
