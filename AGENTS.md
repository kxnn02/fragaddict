## Agent skills

### Issue tracker

Issues and specs are tracked as GitHub Issues in `kxnn02/fragaddict` via the `gh` CLI. See `docs/agents/issue-tracker.md`.

On Windows PowerShell, never pass Markdown containing backticks to `gh pr create`, `gh pr edit`, `gh issue create`, or `gh issue comment` inside a double-quoted here-string (`@"..."@`) or double-quoted string, because `` ` `` is PowerShell's escape character. Always pipe a single-quoted here-string (`@'...'@ | gh pr create --body-file -`) or pass `--body-file <utf8-file>`, then verify rendered text with `gh pr view <n> --json body`.

### Triage labels

Default triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at the repo root). See `docs/agents/domain.md`.

---

## Repository Map

- `src/config/brand.ts` — Centralized brand name/tagline (`BRAND`), single edit point for renaming (`#29`).
- `src/domain/catalog.ts` — Canonical enums (`CONCENTRATIONS`, `PRICE_TIERS`, `HOUSE_ORIGIN_TIERS`, `WEAR_CONTEXTS`, `CATALOG_STATUSES`, `IMAGE_FRAMINGS`), accord colors, `DISCOVER_FEATURED_ORDER`, and `inferWearContextsFromProfile()`.
- `src/domain/auth.ts` — Handle validation, reserved slugs, callback URL sanitization, `buildOnboardingRedirectHref()`, `resolveOnboardingRedirectTarget()`, and `isTestAuthSeamEnabled()`.
- `src/domain/shelf.ts` — Canonical Shelf enums, `PublicShelfEntry` / `OwnerShelfEntry` / `ViewerShelfEntryBadge` / `OwnerShelfEntryDetail` DTOs, `toViewerShelfAuthState()`, `ShelfEntryUpsertSchema`, and deterministic breakdown/OG helpers.
- `src/lib/session.ts` — Server auth/session helpers (`getCurrentSession()`, `getCurrentCollector()`, `getViewerContext()`, `getSessionFromHeaders()`).
- `src/lib/shelf-api.ts` — Shared Shelf API route helpers (`PRIVATE_SHELF_HEADERS`, `FragranceIdSchema`, `requireAuthenticatedCollector()`, `parseFragranceIdParam()`, `revalidateCollectorShelfPaths()`).
- `src/db/index.ts` — `createDb()`, `getDb()`, `closeDb()` (`pg` Pool + Drizzle ORM).
- `src/db/schema.ts` — Drizzle Postgres tables (`houses`, `fragrances`, `inspired_by_links`).
- `src/db/queries/catalog.ts` — `publishedFragrancesWhere()` and `getDiscoverCatalog()`.
- `src/db/seed.ts` — Idempotent CLI + exported `seedCatalog(db)` loader reading `data/prototype-seed.json`.
- `src/app/` — Next.js App Router routes (`/` Discover, `/recs`, `/copilot`, `/shelf`, `manifest.ts`, `globals.css`).
- `src/components/shell/` — `AppShell` (RSC) + `NavLinks` (client island using `@phosphor-icons/react`).
- `src/components/ui/` — Owned primitives (`ResponsiveSheet` over Base UI `Drawer`/`Dialog`, `ToastProvider` over Base UI `Toast`).
- `src/components/discover/` — `DiscoverControls` (client island using `@base-ui/react` `Select`/`Toggle`) + `CatalogSpecimenCard` (RSC).
- `src/components/shelf/` — `LazyShelfEntrySheet` (shared `next/dynamic` loader + `resolveViewerAuthRedirect()`), `ShelfEntrySheet`, `CatalogShelfQuickAdd`, `FragranceShelfAction`, and `CollectorShelfClient`.
- `public/bottles/` — 12 valid non-zero, non-watermarked bottle images (excludes 0-byte `creed-aventus.jpg` and watermarked `rasasi-hawas-for-him.jpg`).
- `public/icons/` — Gallery Monochrome PWA SVG/PNG icons.
- `tests/unit/` — Vitest pure domain tests.
- `tests/e2e/` — Playwright E2E suite + `global-setup.ts` seeding `TEST_DATABASE_URL`.
- `.agents/skills/verify-fragaddict/` — Project-local `pstack` verification skill (`SKILL.md`, `features/`, `scripts/verify.mjs`).
- `prototype/` — Read-only visual parity reference (`styles.css`, `app.js`, `index.html`). Excluded from TS/ESLint.

## Commands

- `npm run typecheck` — `tsc --noEmit`
- `npm run lint` — `eslint .`
- `npm run test:unit` — `vitest run`
- `npm run build` — `next build`
- `npm run db:push` — `drizzle-kit push` (reads `DATABASE_URL` from `.env.local` or env override)
- `npm run db:seed` — `tsx src/db/seed.ts` (idempotent starter seed)
- `npm run test:e2e` — `playwright test` (boots production server on `:3100` against `TEST_DATABASE_URL`)
- `npm run verify` — Full `verify-fragaddict` harness (typecheck, lint, unit, build, `db:push` on `test`, Playwright E2E, mobile/desktop proof screenshots, `summary.json`; supports `--journey <id>`, `--skip-build`)

## Database (Neon Postgres)

- Project: `fragaddict` (`plain-silence-07364779`, `aws-ap-southeast-1`, Postgres 18, extensions `pg_trgm` + `vector` enabled on `main`).
- Branches: `main` (base), `dev` (`DATABASE_URL`), `test` (`TEST_DATABASE_URL`).
- Env vars in `.env.local` (gitignored, template in `.env.example`): `DATABASE_URL`, `TEST_DATABASE_URL`.

## Cross-Ticket Contracts

1. **Catalog visibility (`#14+`):** `fragrances` carries `status` (`published | pending | rejected | merged`), `aliases`, `submittedByCollectorId`, and `mergedIntoFragranceId`. Every public catalog, search, and Copilot query must apply `publishedFragrancesWhere()`.
2. **Collector bridge (`#18 → #20`):** `collectors` uses nullable unique `authUserId` (Better Auth `user.id`), unique lowercase `handle`, and `role ('collector' | 'admin')`.
3. **`/@[handle]` routing (`#18–#20`):** Routed via `next.config.ts` rewrites (`/@:handle` → `/collectors/:handle`) so Next.js never treats `@handle` as a Parallel Route slot.
4. **Private-note isolation (`#18 → #27`):** Split query DTOs into `PublicShelfEntry` (omits `privateNote` in Drizzle `select`) vs `OwnerShelfEntry` (owner-authenticated edit sheets only). E2E privacy assertions must check raw HTML **and** direct `RSC: 1` (`text/x-component`) payloads for both anonymous and secondary signed-in Collectors.
5. **Edge-only test seams (`#20`, `#23`, `#26`):** Auth test session (`#20`), local R2 storage stub (`#23`), and Vercel AI SDK mock LM + deterministic 768-dim embedder (`#26`).
6. **Cutout blending:** Never add `transform`, `opacity < 1`, or `z-index` on a wrapper containing a `mix-blend-mode: multiply` bottle `<img>`.
7. **`ResponsiveSheet` & icon discipline (`#21+`, `ADR-0006`):** Never unmount or change React `key` on `ResponsiveSheet` on close; keep mobile inputs `>= 16px`; use `contextLabel` strictly for domain labels (never marketing eyebrows); use `@phosphor-icons/react` `weight="light"` default / `"fill"` active (never `weight="bold"`).
8. **Prop-to-state sync & fail-closed edit forms (`#21+`):** Sync client state initialized from filtered server props when props change; keep Save disabled (with Retry) if an on-demand owner note/field fetch fails; preserve omitted (`undefined`) optional fields on server upsert so stale callers cannot wipe data.
9. **Auth return-to-context preservation (`#20+`):** Forward `next` through `/login?next=...` → `/shelf?next=...` → `/onboarding?next=...` via `buildLoginRedirectHref()`, `buildOnboardingRedirectHref()`, and `resolveOnboardingRedirectTarget()`.
