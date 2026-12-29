---
name: verify-fragaddict
description: "Cold-start verification harness for FragAddict. Boots the production Next.js app against the isolated Neon Postgres test branch, verifies idempotent seeding, runs Playwright E2E tests, captures mobile (390x844) and desktop (1440x900) proof screenshots, and records diagnostics in summary.json. Use before claiming any ticket complete or running milestone drift audits."
---

# verify-fragaddict

Project-local agent verification harness modeled on the `pstack` (`create-verification-skill`) pattern. Any coding agent entering this repository cold can follow this runbook to verify changes against real Postgres and visually inspect rendered proof screenshots.

## Cold-Start Setup & Environment Rules

1. **Prerequisites:** Node.js, `npm install`, and `.env.local` (gitignored; template in `.env.example`).
2. **Database Isolation (Neon Postgres):**
   - Project: `fragaddict` (`plain-silence-07364779`, `aws-ap-southeast-1`, Postgres 18, `pg_trgm` + `vector` enabled on `main`).
   - Branches: `main` (base), `dev` (`DATABASE_URL`), `test` (`TEST_DATABASE_URL`).
   - `scripts/verify.mjs` fails fast if `TEST_DATABASE_URL` is missing or equal to `DATABASE_URL`.
3. **Browser Binary:** Chromium installed via `npx playwright install chromium`.

## How to Run Verification

### Fast Local Inner Loop (Default During Ticket Work — Saves Time & Tokens)

During implementation and fix loops, keep stdout lean and verify only the affected slice locally — **let GitHub Actions CI run the full cross-journey regression suite (against localhost `pgvector:pg18` Postgres, 0 LLM tokens) after pushing**:

- **Single registered journey (recommended before opening a PR):**
  ```powershell
  npm run verify -- --journey <id>
  ```
- **Ultra-fast iteration (skip redundant `typecheck`/`lint`/`unit` or reuse `.next/` build):**
  ```powershell
  npm run verify -- --journey <id> --skip-checks --skip-build
  ```
- **Compact Playwright output (minimal stdout tokens for agents):**
  ```powershell
  $env:PLAYWRIGHT_REPORTER='dot'; npm run verify -- --journey <id> --skip-checks
  ```
- **Custom output directory / ports (parallel worktrees):**
  ```powershell
  $env:PLAYWRIGHT_PORT='3110'; $env:VERIFY_SCREENSHOT_PORT='3111'; npm run verify -- --journey <id> --out .verification-artifacts/custom
  ```

### Full Suite (Milestone Drift Audits or Shared-Shell Refactors)

- **Full verification suite (all journeys + all proof screenshots):**
  ```powershell
  npm run verify
  ```

## Evidence Artifacts Produced

Every run writes to `.verification-artifacts/latest/` (gitignored):

- `summary.json` — Step statuses and timings, Playwright pass/fail exit code, plus per-capture diagnostics (`status`, `overflow`, `imageCount`, `brokenImages`, `consoleErrors`, `pageErrors`, `screenshotPath`).
- `<capture>-mobile-390x844.png` — Mobile PWA viewport (`390x844`, `isMobile: true`, `hasTouch: true`).
- `<capture>-desktop-1440x900.png` — Desktop viewport (`1440x900`).

### Visual Inspection Checklist

After `npm run verify` passes, inspect the captured PNGs directly with `read_file` and verify Gallery Monochrome (`DESIGN.md`) parity:

- Warm Alabaster ground (`#F7F6F3`), stepped Stone Plinth (`#ECEAE4`), crisp `1px` Bone hairlines (`#DDDAD1`).
- `Baskervville` serif reserved strictly for olfactory titles/`@handle`s; `Hanken Grotesk` sans for controls and tabular specs.
- Zero broken images and zero solid white-box `mix-blend-mode: multiply` artifacts on photographed cutouts.
- Typographic specimen fallback cards render intentionally with top 3 notes and 3-segment accord strips.
- Zero horizontal overflow and zero ecommerce UI (`Add to Cart`, `Checkout`, `Buy Now`, `Shop Now`).
- Responsive navigation shell: 4-tab bottom bar on mobile (`390x844`), inline top nav on desktop (`1440x900`).

## Extending for Future Tickets (Zero Core Harness Rewrites)

When a new vertical slice lands (`#16`–`#27`), extend the journey map without editing `scripts/verify.mjs`:

1. Create `.agents/skills/verify-fragaddict/features/<journey-id>.md` documenting route(s), preconditions, user steps, invariants, and expected proof.
2. Add a row to `.agents/skills/verify-fragaddict/features/INDEX.md`.
3. Append one entry to `.agents/skills/verify-fragaddict/features/journeys.json`:
   ```json
   {
     "id": "<journey-id>",
     "title": "<Short Title>",
     "ticket": "#<num>",
     "doc": "features/<journey-id>.md",
     "spec": "tests/e2e/<journey-id>.spec.ts",
     "captures": [
       { "name": "<capture-name>", "path": "/<route>", "fullPage": true }
     ]
   }
   ```
4. Add `tests/e2e/<journey-id>.spec.ts` and run `npm run verify -- --journey <journey-id>`.

## Test-Mode Auth Seam (`#20+`)

Authenticated Playwright specs (`#20`–`#27`) sign in as `collector` or `admin` users via `POST /api/test/auth/session` (and clean up via `DELETE /api/test/auth/session`) without calling external OAuth providers. The route fails closed (`404`) unless `FRAGADDICT_TEST_AUTH_ENABLED="1"`, `VERCEL_ENV !== "production"`, and `FRAGADDICT_TEST_AUTH_SECRET` is non-empty, and always requires header `x-test-auth-secret` (`403` on mismatch; wired automatically by `playwright.config.ts`). See [`features/auth-onboarding.md`](./features/auth-onboarding.md) for the request/cleanup contract and `src/lib/session.ts` for the unified server session helpers.

## Periodic Drift Audit Checklist (Slices 1, 2, 3)

1. Run `npm run verify` across all registered journeys in `features/journeys.json`.
2. Open every generated screenshot and compare against `DESIGN.md` and each `features/<id>.md`.
3. Classify mismatches strictly as **doc drift** (update the journey doc only) or **product regression** (file/fix the bug—never weaken assertions silently to make a failing audit green).
