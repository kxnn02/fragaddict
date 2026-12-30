# Admin Role Bootstrapping & RBAC Management Options

> **Decision summary:** Adopt **Option 1 (Idempotent CLI: `npm run admin:grant` / `admin:revoke`)** now for founder bootstrapping and break-glass recovery across Neon `staging` and `production`, then layer **Option 4 (In-App Role Management UI in `/admin`)** once FragAddict onboards additional community moderators. **Reject** env-var email allowlists (critical unverified-email takeover risk given current auth config), Better Auth's `admin` plugin (duplicates `collectors.role`), and routine manual SQL in Neon Console (unaudited, error-prone).

---

## 1. Verified Codebase Baseline

| Layer | Current Implementation | Codebase Reference |
| --- | --- | --- |
| **Auth provider** | Better Auth `^1.7.32` with Drizzle PG adapter (`user`, `session`, `account`, `verification`) and `nextCookies()` plugin only. | [package.json](../../package.json#L23), [src/lib/auth.ts](../../src/lib/auth.ts#L95-L115), [src/db/schema.ts](../../src/db/schema.ts#L175-L232) |
| **Email verification** | `emailAndPassword` has `enabled: true`, `autoSignIn: true`, and **no `requireEmailVerification` or `emailVerification` handler**. `user.emailVerified` defaults to `false`. | [src/lib/auth.ts](../../src/lib/auth.ts#L103-L108), [src/db/schema.ts](../../src/db/schema.ts#L180) |
| **Role storage** | `collectors.role` (`text`, `'collector' \| 'admin'`, default `'collector'`, indexed via `collectors_role_idx`). Linked to Better Auth via unique nullable `collectors.authUserId`. | [src/domain/shelf.ts](../../src/domain/shelf.ts#L19-L20), [src/db/schema.ts](../../src/db/schema.ts#L234-L249) |
| **Onboarding** | `POST /api/onboarding` hardcodes `role: 'collector'` on insert (immune to client payload mass-assignment). | [src/app/api/onboarding/route.ts](../../src/app/api/onboarding/route.ts#L127-L136) |
| **Server-side RBAC** | `isAdminCollector()` checks `collector?.role === 'admin'`. `getCollectorByAuthUserId()` reads `COLLECTOR_SAFE_COLUMNS` directly from Postgres on every request (no stale JWT/cookie role claims). `requireAdminCollector()` returns HTTP `403` + `no-store, private` for signed-out or non-admin callers on `/api/admin/**`; `/admin` checks `getViewerContext()` + `isAdminCollector()`. | [src/domain/admin.ts](../../src/domain/admin.ts#L51-L55), [src/lib/session.ts](../../src/lib/session.ts#L29-L72), [src/lib/admin-api.ts](../../src/lib/admin-api.ts#L11-L39), [src/app/admin/page.tsx](../../src/app/admin/page.tsx#L22-L56) |
| **Audit log table** | **`moderation_audit_logs`** (`moderationAuditLogs`) — note `AGENTS.md` calls it `admin_audit_logs`, but the actual table is `moderation_audit_logs`. `actorCollectorId` is **nullable** (`onDelete: 'set null'`), and `action` / `targetType` are `text` columns (no Postgres enum migration required to add new action/target values). | [src/db/schema.ts](../../src/db/schema.ts#L511-L528), [src/domain/admin.ts](../../src/domain/admin.ts#L21-L44) |

---

## 2. Comparison Matrix

| Option | Security / Attack Surface | Staging & Prod Friction | Auditability (`moderation_audit_logs`) | Alignment with `collectors.role` | Verdict |
| --- | --- | --- | --- | --- | --- |
| **1. Idempotent CLI (`admin:grant` / `admin:revoke`)** | **Strongest.** Zero new HTTP surface; gated by out-of-band DB credentials; can enforce anti-lockout (last-admin check). | **Low.** One repeatable command targeting `DATABASE_URL` (staging or prod); instant effect (no redeploy). | **Native.** Writes immutable row (`actorCollectorId: null`, `metadata.source: 'cli'`). | **Exact fit.** Single source of truth (`collectors.role`). | **Adopt now (Phase 1)** |
| **2. Env-Var Allowlist (`ADMIN_BOOTSTRAP_EMAILS` / `ADMIN_USER_IDS`)** | **Dangerous with emails** (unverified signup takeover); **persistent backdoor** if left in prod env vars. | **High.** `USER_IDS` requires signup → DB lookup → Vercel env edit → redeploy; revocation also requires redeploy. | **Poor.** Runtime checks bypass DB writes and audit logs; creates "invisible admins." | **Split-brain.** Runtime allowlist diverges from `collectors.role`. | **Reject** |
| **3. Better Auth `admin` plugin** | **Wider surface.** Exposes `/api/auth/admin/*` (including `impersonateUser`, `banUser`, `setRole`) not needed today. | **Medium.** Requires schema migration (`user.role`, `banned`, `banReason`, `banExpires`, `session.impersonatedBy`) + env/redeploy for `adminUserIds`. | **Separate.** Better Auth plugin does not write to `moderation_audit_logs`. | **Duplicates state.** Introduces `user.role` alongside `collectors.role` (drift risk). | **Reject for now** |
| **4. In-App Role Management UI (`/admin`)** | **Strong** if guarded by `requireAdminCollector()`, anti-lockout, and self-demotion guard. | **Lowest** for ongoing ops (no DB creds needed for moderator changes), but **cannot bootstrap Day 0**. | **Native.** Records `actorCollectorId`, target collector, `previousRole`/`nextRole`, and reason. | **Exact fit.** Uses existing `/admin` + `requireAdminCollector()` + `collectors.role`. | **Adopt next (Phase 2)** |
| **5. Manual SQL in Neon Console** | **Risky.** Human error (wrong branch, missing `WHERE` clause, accidental lockout). | **Medium.** Manual per branch; not version-controlled or testable. | **None by default.** Easy to forget manual audit insert. | **Direct** (`collectors.role`), but bypasses domain invariants. | **Break-glass only** |

---

## 3. Detailed Option Analysis

### Option 1: Idempotent CLI Script (`npm run admin:grant` / `npm run admin:revoke`)

- **How it works:** A `tsx` script (e.g., `scripts/admin-role.ts`, matching existing `db:seed` and `catalog:build` scripts in [package.json](../../package.json#L12-L15)) connects via `DATABASE_URL` (`createDb()`), resolves the target Collector by `--handle <handle>`, verifies the Collector exists (and optionally links to a Better Auth `user`), updates `collectors.role` inside a transaction, and inserts an immutable `moderation_audit_logs` row.
- **Security / attack surface:**
  - Adds **zero** HTTP endpoints, runtime env-var backdoors, or client-facing attack surface.
  - Privilege boundary is out-of-band Neon DB credentials (held only by the operator), matching OWASP's segregation of duties and least-privilege principles.
  - Because [src/lib/session.ts](../../src/lib/session.ts#L59-L72) reads `collectors.role` from Postgres on every request, both grants and revocations take effect **immediately** on the next request with no cookie/JWT staleness.
  - Can enforce **anti-lockout** in code (refuse `admin:revoke` if the target is the last remaining `role = 'admin'` collector unless `--force` is passed).
- **Operational friction (`staging` & `production`):**
  - Low and repeatable: `DATABASE_URL="<neon-staging-url>" npm run admin:grant -- --handle founder --reason "initial bootstrap"`.
  - Prints the target DB host/branch (redacting credentials) and requires `--confirm` (or interactive prompt) for non-local databases to prevent staging/prod mix-ups.
  - Idempotent: re-running on an already-admin collector is a clean no-op without duplicate audit spam.
- **Auditability:**
  - `moderation_audit_logs.actorCollectorId` is already nullable ([src/db/schema.ts](../../src/db/schema.ts#L514-L516)). Adding `'grant_admin_role' | 'revoke_admin_role'` to `MODERATION_ACTIONS` and `'collector'` to `MODERATION_TARGET_TYPES` ([src/domain/admin.ts](../../src/domain/admin.ts#L21-L44)) lets the CLI write structured audit entries (`actorCollectorId: null`, `targetType: 'collector'`, `targetId: collector.id`, `metadata: { source: 'cli', previousRole, nextRole, reason, operator }`) with **no schema migration**.
- **Alignment:** 100% aligned with `collectors.role`, `isAdminCollector()`, and `requireAdminCollector()`.

### Option 2: Env-Var Allowlist (`ADMIN_BOOTSTRAP_EMAILS` / `ADMIN_USER_IDS`)

- **Security / attack surface:**
  - **Critical vulnerability with `ADMIN_BOOTSTRAP_EMAILS`:** In [src/lib/auth.ts](../../src/lib/auth.ts#L103-L108), Better Auth's `emailAndPassword` is enabled with `autoSignIn: true` and `requireEmailVerification` is **not** enabled (Better Auth defaults `requireEmailVerification` to `false` and `user.emailVerified` to `false`). Any unauthenticated user who knows or guesses a founder's email before they register can sign up with that email/password and immediately hijack admin access.
  - Even if gated on `user.emailVerified === true` (e.g., Google OAuth only), email allowlists remain fragile if email-change or account-linking policies evolve, and violate OWASP guidance against implicit privilege elevation during normal user onboarding.
  - `ADMIN_USER_IDS` avoids email spoofing, but leaves a **permanent hardcoded privilege bypass** in hosting env vars unless manually cleaned up after bootstrap.
- **Operational friction (`staging` & `production`):**
  - `ADMIN_USER_IDS` has high Day-0 friction: the founder must sign up first, then inspect Neon to copy their opaque Better Auth `user.id`, add it to Vercel staging/prod env vars, and trigger a redeploy.
  - Revoking a compromised admin requires editing Vercel env vars and redeploying (minutes of exposure vs. instant DB revocation).
- **Auditability & alignment:**
  - If evaluated at runtime in `isAdminCollector()`, allowlisted users become "invisible admins" whose `collectors.role` is still `'collector'`, breaking DB queries, `/admin` listings, and `moderation_audit_logs` parity.
  - If evaluated only at onboarding (`POST /api/onboarding`), it still cannot promote an already-onboarded Collector without a separate mechanism.

### Option 3: Better Auth Built-In `admin` Plugin (`better-auth/plugins`)

- **How it works (per Better Auth official docs):**
  - Adding `admin({ adminUserIds: [...] })` to `betterAuth({ plugins: [...] })` extends the Better Auth schema with four columns on `user` (`role` defaulting to `"user"`, `banned`, `banReason`, `banExpires`) and one column on `session` (`impersonatedBy`).
  - Exposes `/api/auth/admin/*` endpoints (`setRole`, `listUsers`, `banUser`, `unbanUser`, `impersonateUser`, `revokeUserSession`, `removeUser`).
  - Treats a user as admin if `user.role` matches `adminRoles` (default `["admin"]`) **or** `user.id` is in `adminUserIds`.
- **Security / attack surface:**
  - Significantly expands the auth API surface with high-privilege capabilities FragAddict does not currently need (notably `impersonateUser` and `removeUser`). OWASP ASVS (Access Control / Principle of Least Privilege) advises against enabling unused administrative capabilities.
- **Operational friction & alignment:**
  - **Directly duplicates FragAddict's existing role state:** FragAddict intentionally separates auth identity (`user`) from domain Collector identity (`collectors.role`, Cross-ticket contract #2). Introducing `user.role` creates two sources of truth that can drift (`user.role = 'admin'` while `collectors.role = 'collector'`, or vice versa).
  - Requires Drizzle schema updates (`user` + `session`) and either rewriting `isAdminCollector()` / `requireAdminCollector()` / `/admin` or maintaining synchronization hooks between `user.role` and `collectors.role`.
  - Better Auth's `setRole` does **not** automatically write to `moderation_audit_logs`.
- **When to revisit:** Only if FragAddict later needs platform-wide user banning (`banned`/`banExpires`) or admin session revocation. Even then, keep one canonical role source rather than duplicating state.

### Option 4: In-App Admin Role Management UI (in `/admin`)

- **How it works:** Once at least one admin is bootstrapped via Option 1, an `/admin` "Moderators" tab/section allows existing admins to search Collectors by `@handle` and grant or revoke `admin` via `POST /api/admin/collectors/[id]/role` (guarded by `requireAdminCollector()`).
- **Security / attack surface:**
  - Reuses the exact hardened `requireAdminCollector()` guard ([src/lib/admin-api.ts](../../src/lib/admin-api.ts#L11-L39)) and `PRIVATE_SHELF_HEADERS` (`no-store, private`).
  - Must enforce three server-side invariants:
    1. **No self-demotion** (`target.id !== caller.id`) and **no last-admin revocation** (`COUNT(*) WHERE role = 'admin' > 1`).
    2. **Explicit reason/confirmation** (and optionally fresh-session / re-auth check per OWASP ASVS for privilege changes).
    3. **Target must have a linked `authUserId`** (don't promote unlinked seed/placeholder collectors).
- **Operational friction:**
  - Cannot bootstrap the first admin on Day 0, so it is a **Phase 2 complement** to Option 1.
  - Once live, it removes the need to share Neon DB credentials when onboarding or offboarding trusted community moderators.
- **Auditability & alignment:**
  - Writes immutable `moderation_audit_logs` rows with `actorCollectorId = caller.id`, `action = 'grant_admin_role' | 'revoke_admin_role'`, `targetType = 'collector'`, `targetId = target.id`, and `metadata: { source: 'admin_ui', previousRole, nextRole, reason }`.
  - Immediately visible in `/admin`'s existing Recent Audit Logs feed.

### Option 5: Manual SQL in Neon Console

- **Assessment:** Running `UPDATE collectors SET role = 'admin' WHERE handle = '...'` in Neon Console requires zero code, but has **no audit trail**, **no anti-lockout guard**, **no branch-confirmation guardrail** (easy to run on `main` thinking it's `staging`), and **no test coverage**.
- **Role:** Acceptable strictly as an emergency break-glass fallback if local CLI access is unavailable — never as the standard runbook.

---

## 4. Recommended Implementation Plan

1. **Phase 1 (Immediate — Staging & Production Bootstrap):**
   - Extend `MODERATION_ACTIONS` (`'grant_admin_role'`, `'revoke_admin_role'`) and `MODERATION_TARGET_TYPES` (`'collector'`) in [src/domain/admin.ts](../../src/domain/admin.ts#L21-L44) (plus human-readable labels in `MODERATION_ACTION_LABELS`).
   - Add `scripts/admin-role.ts` + npm scripts `"admin:grant"` and `"admin:revoke"` in [package.json](../../package.json):
     - Accepts `--handle <handle>` (normalized via `normalizeCollectorHandle`), `--reason <text>`, and `--yes` (required when targeting a non-localhost DB).
     - Runs inside `db.transaction()`: checks target exists, checks `authUserId IS NOT NULL` on grant, enforces `adminCount > 1` on revoke (anti-lockout), updates `collectors.role` only if changed (idempotent), and inserts a `moderation_audit_logs` row (`actorCollectorId: null`, `metadata: { source: 'cli', previousRole, nextRole, reason }`).
   - Add unit tests in `tests/unit/` covering idempotency, handle normalization, unlinked-collector rejection, and last-admin lockout protection.
2. **Phase 2 (When Onboarding Additional Moderators):**
   - Add `POST /api/admin/collectors/[id]/role` (guarded by `requireAdminCollector()`) + a compact Moderators section in `/admin` (`AdminQueueClient`) reusing the same transactional role-change service and `moderation_audit_logs` writer.
3. **Auth Hardening Follow-up (Independent of Admin Bootstrap):**
   - Before opening public email/password signups in production, enable `emailVerification` + `emailAndPassword.requireEmailVerification: true` in [src/lib/auth.ts](../../src/lib/auth.ts#L103-L108) so `user.emailVerified` is enforced across the app.

---

## 5. Primary Sources

- **Better Auth Docs — Admin Plugin:** schema extensions (`user.role`, `banned`, `banReason`, `banExpires`, `session.impersonatedBy`), `adminUserIds`, and `setRole` API (`https://www.better-auth.com/docs/plugins/admin`).
- **Better Auth Docs — Email & Password / Email Verification:** `emailVerified` defaults to `false` and `requireEmailVerification` defaults to `false` unless explicitly configured (`https://www.better-auth.com/docs/authentication/email-password`).
- **OWASP Authorization Cheat Sheet:** Default-deny server-side enforcement on every request, principle of least privilege, segregation of administrative duties, and immutable audit logging of role/privilege changes (`https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html`).
- **OWASP ASVS (Access Control & Security Logging):** Operational-level access checks, preventing self-escalation/parameter tampering, re-authentication for high-risk privilege changes, and tamper-evident audit trails recording actor, target, timestamp, and before/after state (`https://owasp.org/www-project-application-security-verification-standard/`).
- **FragAddict Codebase:** [src/db/schema.ts](../../src/db/schema.ts), [src/lib/auth.ts](../../src/lib/auth.ts), [src/lib/session.ts](../../src/lib/session.ts), [src/lib/admin-api.ts](../../src/lib/admin-api.ts), [src/domain/admin.ts](../../src/domain/admin.ts), [src/app/admin/page.tsx](../../src/app/admin/page.tsx), [src/app/api/onboarding/route.ts](../../src/app/api/onboarding/route.ts), [src/db/queries/collectors.ts](../../src/db/queries/collectors.ts).
