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
- `src/domain/env.ts` — Canonical `APP_ENV` resolver (`development | test | staging | production`), deployed-env fail-closed predicates, `metadataBase` URL resolver, and Staging SEO policy helpers (`#56`).
- `src/domain/catalog.ts` — Canonical catalog enums, accord colors, `DISCOVER_FEATURED_ORDER`, and `inferWearContextsFromProfile()`.
- `src/domain/catalog-search.ts` — Typo-tolerant search normalization, alias matching, and filter parsers.
- `src/domain/auth.ts` — Handle validation, reserved slugs, callback URL sanitization, onboarding redirect builders, and `isTestAuthSeamEnabled()`.
- `src/domain/shelf.ts` — Shelf enums, `PublicShelfEntry` / `OwnerShelfEntry` / `ViewerShelfEntryBadge` / `OwnerShelfEntryDetail` DTOs, `ShelfEntryUpsertSchema`, and breakdown/OG helpers.
- `src/domain/reviews.ts` — Review & Community Signal enums, Ownership Badge derivation, review/inspired-by aggregate helpers, and Zod schemas.
- `src/domain/submissions.ts` — Catalog Submission & R2 bottle photo upload validation schemas, slug builders, magic-byte checks, and storage stub seam guard.
- `src/domain/admin.ts` — Admin Moderation Queue enums, Zod schemas, canonical slug builders, and atomic Shelf Entry / Review merge conflict resolvers (`#24`).
- `src/domain/recs.ts` — Human-Only Rec Request & Catalog-Linked Reply DTOs, filter/sort helpers, and Zod schemas.
- `src/domain/copilot.ts` — Grounded AI Copilot constants, deterministic 768-dim embedder, Hybrid RRF + sparse detection, 5/day Manila quota helpers, and strict Zod output constraints (`#26`).
- `src/lib/auth.ts` — Better Auth server configuration (`Google` + `Email`).
- `src/lib/session.ts` — Server auth/session helpers (`getCurrentSession()`, `getCurrentCollector()`, `getViewerContext()`, `getSessionFromHeaders()`).
- `src/lib/shelf-api.ts` — Shared Shelf API route helpers (`PRIVATE_SHELF_HEADERS`, `FragranceIdSchema`, auth/param guards, path revalidation).
- `src/lib/admin-api.ts` — Admin API route guard (`requireAdminCollector`) returning HTTP 403 for non-admin/signed-out callers and moderation cache revalidation (`#24`).
- `src/lib/copilot-api.ts` — Shared Copilot API route helpers (`copilotQuotaExceededResponse`, `parseCopilotRequestBody`, `handleCopilotGenerationFailure`).
- `src/lib/health.ts` — Lightweight database readiness probe (`SELECT 1`) powering `GET /api/health` (`#56`).
- `src/proxy.ts` — Next.js 16 request proxy emitting `X-Robots-Tag: noindex, nofollow` whenever `APP_ENV !== "production"` (`#56`).
- `src/lib/og/shelf-og-card.tsx` — Dynamic `1200x630` Shelf Open Graph share card renderer (`next/og`).
- `src/lib/storage/r2.ts` — Cloudflare R2 AWS SigV4 presigned PUT adapter and edge-only local storage test stub (`#23`).
- `src/lib/ai/copilot-model.ts` — Model-agnostic Vercel AI SDK wrapper (Claude Haiku / GPT-4.1-mini + OpenAI 768-dim embeddings) with edge-only mock LM + deterministic embedder test seam (`#26`).
- `src/db/index.ts` — `createDb()`, `getDb()`, `closeDb()` (`pg` Pool + Drizzle ORM).
- `src/db/schema.ts` — Drizzle Postgres tables (`houses`, `fragrances`, `inspired_by_links`, `similarity_votes`, `collectors`, `shelf_entries`, `reviews`, `rec_requests`, `rec_replies`, `rec_reply_fragrances`, `rec_reply_upvotes`, `rec_reply_reports`, `admin_audit_logs`, `copilot_usage_events`, `shelf_audit_cache`, auth tables).
- `src/db/queries/catalog.ts` — `publishedFragrancesWhere()`, Discover catalog, typo-tolerant search/autocomplete, and Fragrance/House detail queries.
- `src/db/queries/collectors.ts` — Collector lookup, handle availability, and onboarding mutations.
- `src/db/queries/shelf.ts` — Public shelf/directory queries (omitting `privateNote`) and owner-authenticated Shelf Entry CRUD.
- `src/db/queries/reviews.ts` — Live Fragrance Reviews (with dynamic `LEFT JOIN shelf_entries` Ownership Badge derivation), Similarity Vote toggles, Inspired-By Link ratings, and Review reports.
- `src/db/queries/submissions.ts` — Published House picker query and transactional pending Catalog Submission + instant Pending Shelf Entry creator.
- `src/db/queries/admin.ts` — Admin Moderation Queue snapshot, Approve / Edit & Approve / Reject / atomic Duplicate Merge, flagged content moderation, and immutable audit logs (`#24`).
- `src/db/queries/recs.ts` — Public Rec Request feed/detail queries, Owned Shelf snapshot builder (omitting `privateNote`), catalog-linked replies, upvote/pick toggles, and reply reports.
- `src/db/queries/copilot.ts` — 768-dim `pgvector` embedding sync (profile + aggregated Review impressions), Postgres Hybrid RRF retrieval (`publishedFragrancesWhere()`), and atomic 5/day quota tracking (`#26`).
- `src/db/seed.ts` — Idempotent CLI + exported `seedCatalog(db)` loader reading `data/prototype-seed.json`.
- `src/app/` — Next.js App Router routes (`/` Discover, `/catalog`, `/fragrances/[slug]`, `/houses/[slug]`, `/@[handle]` via `/collectors/[handle]` + OG card, `/shelf`, `/login`, `/onboarding`, `/recs`, `/copilot`, `/admin`, `/api/*`).
- `src/components/shell/` — `AppShell`, `NavLinks`, and `CollectorNavActions`.
- `src/components/ui/` — Owned primitives (`ResponsiveSheet` over Base UI `Drawer`/`Dialog`, `ToastProvider` over Base UI `Toast`).
- `src/components/auth/` — `LoginClient` and `OnboardingClient`.
- `src/components/catalog/` — `CatalogControls` and `CatalogSearchAutocomplete`.
- `src/components/detail/` — `FragranceHeroVisual`, `InspiredByCard`, `InspiredBySection`, `SimilarityVotesSection`, and `ReferenceLinksBox`.
- `src/components/reviews/` — `FragranceReviewsProvider`, `ReviewSheet`, `LazyReviewSheet`, `ReportReviewSheet`, `LazyReportReviewSheet`, `InspiredByRatingSheet`, and `LazyInspiredByRatingSheet`.
- `src/components/recs/` — `RecsFeedClient`, `PostRecRequestSheet`, `LazyPostRecRequestSheet`, `RecThreadClient`, `FragranceComboboxPicker` (Base UI `ComboboxChips`), `ReportRecReplySheet`, and `LazyReportRecReplySheet`.
- `src/components/discover/` — `DiscoverControls`, `CatalogSpecimenCard`, and `SpecimenPlinth`.
- `src/components/shelf/` — `LazyShelfEntrySheet`, `ShelfEntrySheet`, `CatalogShelfQuickAdd`, `FragranceShelfAction`, `CollectorShelfClient`, `OwnedShelfBreakdown`, and `ShelfArtifact`.
- `src/components/submissions/` — `LazySubmitFragranceSheet`, `SubmitFragranceSheet`, and `CatalogSubmitTrigger`.
- `src/components/admin/` — Code-split `LazyAdminQueueClient` and `AdminQueueClient` moderation console (`#24`).
- `src/components/copilot/` — `CopilotClient` Vibe / Dupe Finder with 2-tap Add to Shelf, quota indicator, and `/recs` sparse-match bridge (`#26`).
- `public/bottles/` — 12 valid non-zero, non-watermarked bottle images (excludes 0-byte `creed-aventus.jpg` and watermarked `rasasi-hawas-for-him.jpg`).
- `public/icons/` — Gallery Monochrome PWA SVG/PNG icons.
- `tests/unit/` — Vitest pure domain & architectural contract tests (`architecture-contracts.test.ts`).
- `tests/e2e/` — Playwright E2E suite + `global-setup.ts` seeding `TEST_DATABASE_URL`.
- `.husky/pre-commit` — Local commit brake (`lint-staged` ESLint + `typecheck` + `test:unit`).
- `.github/workflows/ci.yml` — Parallel PR/push CI (`checks` + isolated localhost `pgvector:pg18` `e2e-verify` with Chromium/Next caches and proof screenshot artifacts).
- `.agents/skills/verify-fragaddict/` — Project-local `pstack` verification skill (`SKILL.md`, `features/`, `scripts/verify.mjs`).
- `prototype/` — Read-only visual parity reference (`styles.css`, `app.js`, `index.html`). Excluded from TS/ESLint.

## Commands

- `npm run typecheck` — `tsc --noEmit`
- `npm run lint` — `eslint .`
- `npm run test:unit` — `vitest run` (includes architectural contract tests)
- `npm run test:integration` — `vitest run --config vitest.integration.config.ts` (real-Postgres service & Admin CLI tests against `TEST_DATABASE_URL`)
- `npm run build` — `next build`
- `npm run db:generate` — `drizzle-kit generate` (generate versioned SQL migrations in `drizzle/` for any schema change)
- `npm run db:migrate` — `tsx src/db/migrate.ts` (applies versioned Drizzle migrations using `DATABASE_URL_UNPOOLED ?? DATABASE_URL`, ensures `pg_trgm` + `vector`)
- `npm run db:push` — `drizzle-kit push` (local dev scratch only; never use on shared `staging`/`main` DBs)
- `npm run db:seed` — `tsx src/db/seed.ts` (idempotent starter seed; `npm run db:seed:full` seeds the expanded PH catalog)
- `npm run admin:grant` / `npm run admin:revoke` — Day-0 / break-glass Admin role CLI (`--handle <handle> [--reason <text>] [--yes]`; `--yes` required for non-local DB hosts)
- `npm run test:e2e` — `playwright test` (boots prod server on `PLAYWRIGHT_PORT`, default `:3100`, against `TEST_DATABASE_URL`; supports `PLAYWRIGHT_REPORTER=dot|line|list`)
- `npm run verify` — Full `verify-fragaddict` harness (typecheck, lint, unit, build, `db:migrate` on `test`, Playwright E2E, mobile/desktop proof screenshots on `VERIFY_SCREENSHOT_PORT`, default `:3101`, `summary.json`; supports `--journey <id>`, `--skip-checks`, `--skip-build`, `--out <dir>`)

## Database (Neon Postgres)

- Project: `fragaddict` (`plain-silence-07364779`, `aws-ap-southeast-1`, Postgres 18, extensions `pg_trgm` + `vector` enabled on `main`).
- Branches: `main` (Production), `staging` (Vercel Staging preview), `dev` (local `DATABASE_URL`), `test` (`TEST_DATABASE_URL`).
- Env vars in `.env.local` (gitignored, template in `.env.example`): `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `TEST_DATABASE_URL`.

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
10. **Speed, token & review discipline:** Keep one fresh thread/context per ticket and pass issue/file pointers instead of raw dumps; size process to blast radius (tiny fix → direct edit + targeted unit test; single ticket → `$implement`; 2–3+ unblocked tickets → `$implement-spec` in worktrees). In parallel `$implement-spec` worktrees, run DB-free checks only (`typecheck`, `lint`, `test:unit`, `build`) and run DB/E2E checks (`db:migrate`, `test:integration`, Playwright) sequentially on the integration branch or in CI to avoid `TEST_DATABASE_URL` contention. Perform clean zero-conflict merges directly in the coordinator (reserve merger subagents for conflicts). Locally run targeted checks (`npx vitest run <file>`, `npm run verify -- --journey <id>`) and inspect only affected journey PNGs; rely on GitHub Actions CI (localhost `pgvector:pg18`, 0 LLM tokens) for the full cross-journey regression sweep. Tier cold `$code-review` models (Standards on medium reasoning, Spec on high reasoning); cap automated fix loops at 2 tries; run `$retro` + `$deslop` every ~4–5 PRs and codify repeated mistakes in `tests/unit/architecture-contracts.test.ts`.
11. **Two-branch release train & versioned migrations (`#55+`, `ADR-0007`):** Always base `$implement` and `$implement-spec` feature/integration branches off `origin/staging` (not `origin/master`) and open feature/spec PRs targeting **`--base staging`** so CI runs and merges auto-deploy to Vercel Staging (`https://fragaddict-git-staging-kxnn02s-projects.vercel.app`, `APP_ENV=staging`, Neon `staging`). Promote verified Staging changes to Production (`master`) exclusively via a `staging` → `master` promotion PR (`gh pr create --base master --head staging`). Any edit to `src/db/schema.ts` must include a versioned Drizzle SQL migration generated via `npm run db:generate` so Vercel's `npm run db:migrate && npm run build` applies it automatically on Staging and Production.
