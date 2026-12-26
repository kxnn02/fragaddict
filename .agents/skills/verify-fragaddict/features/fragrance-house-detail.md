# Journey: Public Fragrance & House Detail (`fragrance-house-detail`)

- **Routes:** `/fragrances/[slug]`, `/houses/[slug]` (plus `404` handling for unknown slugs)
- **Ticket:** `#16`
- **E2E Spec:** `tests/e2e/fragrance-house-detail.spec.ts`
- **Proof Captures:**
  - `fragrance-detail-photographed` — `/fragrances/armaf-club-de-nuit-intense-man-edt` (`fullPage: true`) at `390x844` and `1440x900`
  - `fragrance-detail-typographic` — `/fragrances/creed-aventus` (`fullPage: true`) at `390x844` and `1440x900`
  - `house-detail` — `/houses/wren-atelier` (`fullPage: true`) at `390x844` and `1440x900`

## Preconditions

- Isolated Neon Postgres `test` branch (`TEST_DATABASE_URL`) has current schema pushed (including `similarity_votes` and live nullable aggregate columns on `inspired_by_links`) and is seeded twice idempotently (`20 houses`, `20 fragrances`, `6 inspired-by links`, `4 similarity pairs`) via `tests/e2e/global-setup.ts`.
- Visitor is signed out (public-first, SEO-indexable SSR access).

## User Steps Verified

1. Navigate from `/` to `/fragrances/armaf-club-de-nuit-intense-man-edt`; assert HTTP `200`, SEO title & meta description, loaded bottle cutout on Stone Plinth (`#ECEAE4`), proportional accords, note pyramid, tropical `Wear Context` profile fit & empty telemetry strips, and zero ecommerce copy or synthetic prototype reviews.
2. Confirm **Inspired-By Links** (`Creed — Aventus`, showing dual-axis *Closeness* + *Performance vs. Original*) and **Similarity Votes** (`Afnan — Supremacy Not Only Intense`) render in strictly separate sections.
3. Click the **House** link to `/houses/armaf`; confirm SEO metadata, `Middle Eastern` origin classification, non-commerce reference links, and published lineup card.
4. Navigate back and follow the **Inspired-By Link** bidirectionally to `/fragrances/creed-aventus`; confirm intentional typographic fallback hero visual, zero broken images, and `"Dupes & Inspired-By Alternatives"` listing both `Father & Son — Debonair` and `Armaf — Club de Nuit Intense Man`.
5. Click `Creed` -> `/houses/creed`, then `Back to Discover` -> `/`.
6. Open `/houses/wren-atelier` (`Filipino Artisan`, `Est. 2023`, `rel="noopener noreferrer nofollow"` reference links, loaded `Smoky Gourmand` bottle photo), `/fragrances/parfums-astraux-yosi-break` (typographic fallback + `Primary-source spot check flagged` notice), and `/fragrances/parfums-de-marly-althair` (transparent PNG + both **Inspired-By Link** and **Similarity Votes** sections).
7. Request `/fragrances/unknown-fragrance-slug` and `/houses/unknown-house-slug`; confirm HTTP `404` and Gallery Monochrome `Entry not found` view with `Back to Discover` link.

## Core Invariants

- **Public-first SSR & SEO:** HTTP `200` without login, populated `<title>` and `<meta name="description">`, and HTTP `404` for unknown or non-published slugs.
- **Published-only catalog visibility:** All `fragrances` queries apply `publishedFragrancesWhere()`, including linked alternatives and house lineups.
- **No fake live social proof:** Synthetic `sampleReviews`, `sampleCollectors`, similarity vote counts, and inspired-by sample ratings are never seeded or displayed as live community data.
- **Strict non-ecommerce boundary:** Zero cart, checkout, buy, or shop CTAs; reference links carry `rel="noopener noreferrer nofollow"`.
- **Cutout blending & responsive parity:** Zero white-box `mix-blend-mode: multiply` isolation, zero broken images, zero horizontal overflow, zero console/page errors on valid routes.
