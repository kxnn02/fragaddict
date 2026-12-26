# Journey: Dynamic 1200x630 Shelf Open Graph Share Card (`shelf-og-card`)

- **Routes:** `/@[handle]`, `/@[handle]/opengraph-image` (rewritten to `/collectors/[handle]/opengraph-image`), `/collectors/[handle]/opengraph-image`
- **Ticket:** `#19`
- **E2E Spec:** `tests/e2e/shelf-og-card.spec.ts`
- **Proof Captures:**
  - `og-mikoscent-1200x630.png` — raw `1200x630` PNG rendered by `/@mikoscent/opengraph-image` (saved by `tests/e2e/shelf-og-card.spec.ts`)
  - `og-jelo.fragcom-1200x630.png` — raw `1200x630` PNG rendered by `/@jelo.fragcom/opengraph-image` (saved by `tests/e2e/shelf-og-card.spec.ts`)
  - `og-claire.sniffs-1200x630.png` — raw `1200x630` PNG rendered by `/@claire.sniffs/opengraph-image` (saved by `tests/e2e/shelf-og-card.spec.ts`)
  - `shelf-og-mikoscent` / `shelf-og-jelo` — `verify.mjs` viewport proof captures of `/@mikoscent` and `/@jelo.fragcom` under `.verification-artifacts/latest/`

## Preconditions

- Isolated Neon Postgres `test` branch (`TEST_DATABASE_URL`) has current schema pushed and is seeded idempotently via `tests/e2e/global-setup.ts`.
- Static OFL `.ttf` fonts (`Baskervville-Regular.ttf`, `HankenGrotesk-{Regular,Medium,SemiBold,Bold}.ttf`) are vendored under `src/assets/fonts/`.
- Local approved bottle photography exists under `public/bottles/`.
- Visitor / social crawler is signed out (public-first access).

## User Steps Verified

1. Request `/@mikoscent`, `/@jelo.fragcom`, and `/@claire.sniffs` anonymously; verify `og:title`, `og:description`, `og:type=profile`, `og:image`, `og:image:width=1200`, `og:image:height=630`, `twitter:card=summary_large_image`, and `twitter:image` equal to `og:image` ending with `/@<handle>/opengraph-image`.
2. Fetch each advertised `og:image` URL and each direct `/collectors/<handle>/opengraph-image` URL; verify HTTP `200`, `content-type: image/png`, `> 15 KB` payload, valid PNG signature + `IHDR` `1200x630` dimensions.
3. Audit metadata tags and raw PNG bytes (`utf8` and `latin1`) to confirm zero seeded `privateNote` strings and zero ecommerce terms leak anywhere.
4. Save rendered `1200x630` PNGs to `.verification-artifacts/latest/og-<handle>-1200x630.png` for direct visual inspection of Gallery Monochrome stone plinths, typography, cutouts, `cover` framing, `10ml` glass atomizers, `2ml` folded sample cards, and upright archival boxes.
5. Request `/@definitely-not-a-collector/opengraph-image`, `/collectors/definitely-not-a-collector/opengraph-image`, and `/@bad!handle/opengraph-image`; verify HTTP `404`. Verify `/@definitely-not-a-collector` emits zero `og:image` and zero `twitter:image` tags.

## Core Invariants

- **Published-only visibility:** Reuses `getPublicCollectorShelf()` so `publishedFragrancesWhere()` filters every bottle rendered on the OG card.
- **Strict private-note isolation:** Card renderer consumes strictly `PublicCollectorShelf` / `PublicShelfEntry` — never `privateNote` or `authUserId`.
- **`/@[handle]` rewrite compatibility:** `next.config.ts` rewrites `/@:handle/:path*` to `/collectors/:handle/:path*` so advertised OG URLs resolve cleanly with HTTP `200`.
- **Zero runtime font network dependency:** Satori loads vendored local OFL `.ttf` files from `src/assets/fonts/`.
- **Strict non-ecommerce boundary:** Zero cart, checkout, buy, or shop copy in metadata or rendered card.
