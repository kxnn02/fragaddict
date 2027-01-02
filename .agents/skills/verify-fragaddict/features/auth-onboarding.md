# Journey: Better Auth, `@handle` Onboarding & `/login` (`auth-onboarding`)

- **Routes:** `/login`, `/onboarding`, `/shelf`, `/@[handle]`, `/api/auth/[...all]`, `/api/handles/check`, `/api/onboarding`, `/api/test/auth/session`
- **Ticket:** `#20`
- **E2E Spec:** `tests/e2e/auth-onboarding.spec.ts`
- **Proof Captures:**
  - `auth-login` — `/login` (`fullPage: false`) at `390x844` and `1440x900`
  - `auth-login-register` — `/login?tab=register` (`fullPage: false`) at `390x844` and `1440x900`
  - `auth-shelf-signed-out` — `/shelf` (`fullPage: false`) at `390x844` and `1440x900`
  - `auth-onboarding-form` — saved by `tests/e2e/auth-onboarding.spec.ts` after signing in, claiming a valid handle, and selecting 3 starter Fragrances (`390x844` and `1440x900`)

## Preconditions

- Isolated Neon Postgres `test` branch (`TEST_DATABASE_URL`) has Better Auth core tables (`user`, `session`, `account`, `verification`) and `collectors.auth_user_id` FK pushed via `drizzle-kit push`.
- `tests/e2e/global-setup.ts` cleans ephemeral auth rows/collectors while keeping seeded sample Collectors (`@mikoscent`, `@claire.sniffs`, `@jelo.fragcom`) with `authUserId = null` and verifies idempotent seeding (`20 houses`, `20 fragrances`, `6 inspired-by links`, `4 similarity pairs`, `3 collectors`, `30 shelf entries`).
- `playwright.config.ts` passes `FRAGADDICT_TEST_AUTH_ENABLED=1`, `FRAGADDICT_TEST_AUTH_SECRET`, `BETTER_AUTH_SECRET`, and `BETTER_AUTH_URL` to the test web server on `:3100`.

## User Steps Verified

1. Signed-out visitors browse `/`, `/@mikoscent`, and `/shelf` unimpeded; `/shelf` displays `Sign in`, `Claim your @handle`, and all 3 public sample Shelf links (`/@mikoscent`, `/@claire.sniffs`, `/@jelo.fragcom`).
2. Visiting `/onboarding` while signed out redirects to `/login?next=/onboarding`.
3. `/login` renders Gallery Monochrome `Sign in` / `Create account` tabs, `>= 16px` input font sizes, zero horizontal overflow, and zero ecommerce UI; `/login?error=access_denied` renders an inline `role="alert"` message cleanly.
4. Registering via Email creates a Better Auth user/session and navigates to `/onboarding`; signing in via email without a claimed `@handle` (even with `?next=<non-/shelf>`) routes through `/shelf?next=...` and redirects to `/onboarding`.
5. Entering reserved handles (`admin`, `shelf`, `catalog`) or a duplicate handle (`mikoscent`) displays inline `role="alert"` feedback and blocks submission both client-side and server-side.
6. Filtering starter Fragrances by the canonical `Filipino Inspired-By` pill returns matching published Fragrances (`count > 0`); entering a valid unique `@handle`, optional PH location, and picking 3+ published starter Fragrances passes cutout blending checks (zero `transform`, `opacity < 1`, or `z-index` isolation on wrappers around `mix-blend-mode: multiply` bottle photos) and submits to `POST /api/onboarding`, redirecting to `/@[handle]` with all picked entries on the Wall.
7. Visiting `/shelf` while signed in smart-redirects straight to `/@[handle]`; unauthenticated HTML/RSC responses for `/@[handle]` never expose `authUserId`, email, or seeded `privateNote` values.
8. Clicking `Sign out` clears the session cookie, returns header chrome to `Sign in`, and restores the signed-out `/shelf` view; re-logging in via `/login` restores the smart redirect to `/@[handle]`.
9. `POST /api/test/auth/session` creates real Better Auth sessions/cookies for both `role: 'collector'` and `role: 'admin'`, and rejects invalid secrets with HTTP `403`.

## Test-Mode Auth Seam Contract (`#20`–`#27`)

Downstream tickets (`#21`–`#27`) should establish authenticated Playwright sessions via `/api/test/auth/session` instead of calling external OAuth providers:

- **Guard:** Fails closed and strictly gated by `FRAGADDICT_TEST_AUTH_ENABLED === '1'`, `APP_ENV` being neither `staging` nor `production` (`src/domain/env.ts`), AND a non-empty `FRAGADDICT_TEST_AUTH_SECRET` (returns `404` if disabled or secret is unset/empty). Every request must send header `x-test-auth-secret` matching `FRAGADDICT_TEST_AUTH_SECRET` via `crypto.timingSafeEqual` (returns `403` on mismatch).
- **Create / Sign In (`POST /api/test/auth/session`):**
  ```json
  {
    "email": "test.collector@example.test",
    "handle": "test.collector",
    "role": "collector",
    "displayName": "Test Collector",
    "location": "Makati, PH",
    "starterFragranceSlugs": ["lattafa-khamrah", "creed-aventus"]
  }
  ```
  Pass `role: "admin"` for moderator tests (`#24`). The endpoint signs in or signs up through Better Auth (`auth.api.signUpEmail` / `signInEmail`), forwards real signed `Set-Cookie` headers, and links `collectors.authUserId`. Downstream server code reads sessions exclusively via `getCurrentSession()`, `getCurrentCollector()`, or `getViewerContext()` in `src/lib/session.ts`.
- **Cleanup (`DELETE /api/test/auth/session`):** Pass `{ "email": "...", "handle": "..." }` with the same `x-test-auth-secret` header in `afterEach`. Refuses to delete seeded handles (`mikoscent`, `claire.sniffs`, `jelo.fragcom`).
- **Social Providers:** Google OAuth activates automatically when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. Facebook OAuth is pre-wired behind `ENABLE_FACEBOOK_AUTH="true"` plus `FACEBOOK_CLIENT_ID`/`FACEBOOK_CLIENT_SECRET` (disabled by default until Meta Business Verification).

## Core Invariants

- **Published-only starter picker:** Onboarding UI and `POST /api/onboarding` both enforce `publishedFragrancesWhere()`.
- **Reserved route protection:** App routes and system slugs (`admin`, `api`, `auth`, `catalog`, `copilot`, `login`, `onboarding`, `recs`, `settings`, `shelf`, etc.) are rejected client-side and server-side.
- **No public PII / note leaks:** Neither `authUserId`, email, nor `privateNote` is projected onto public `/@[handle]` or `/shelf` payloads.
- **Unified session read path:** Server Components and API route handlers consume `src/lib/session.ts`, which fast-paths anonymous traffic with zero DB queries when no `better-auth` cookie is present.
