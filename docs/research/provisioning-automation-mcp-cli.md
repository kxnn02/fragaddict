# Issue #60 Provisioning Automation Research (MCP vs CLI/API vs Manual UI)

**Context:** Research for GitHub issue [`#60`](https://github.com/kxnn02/fragaddict/issues/60) (*Provision Neon staging branch, staging Git branch & Vercel Hobby rollout*) in `kxnn02/fragaddict`. Local environment currently has `gh` CLI, `npx`, and the **Neon MCP** connected; `vercel`, `wrangler`, `gcloud`, and `neonctl` are not globally installed.

**Bottom Line:** Roughly **half of `#60`** (Neon `staging` branch + connection strings, `db:migrate` / `db:seed:full`, `staging` Git branch push, Vercel env vars / project config / deployment protection, R2 bucket + CORS + `r2.dev` URL, and `admin:grant`) can be automated via **Neon MCP + `npx` CLIs + REST APIs**. The irreducible human-in-the-browser steps are:
1. One-time OAuth logins / token minting & GitHub App installation (Vercel, Cloudflare).
2. Billing / payment-method onboarding (Cloudflare R2 activation, Anthropic Console credits, OpenAI Platform credits).
3. Strictly UI-only credential creation: **Google OAuth 2.0 Web Client + Redirect URI** and **Anthropic API key** (plus OpenAI API key, where UI is faster than bootstrapping an Admin key).

---

## Executive Summary Table (Issue #60 Breakdown)

| Step in #60 | Automatable via MCP? | Automatable via CLI / API? | Hard Human Prerequisite (auth / billing / UI-only) | Recommended Fastest Path |
| :--- | :--- | :--- | :--- | :--- |
| **1. Create Neon `staging` branch off `main` & fetch pooled/unpooled URLs** | **Yes** — Neon MCP already connected (`create_branch`, `get_connection_string`) | **Yes** (`neonctl` / Neon REST API, not needed) | None (Neon MCP write access already connected) | **Neon MCP** (`create_branch` → `get_connection_string`, derive `-pooler` / direct host) |
| **2. Run `db:migrate` & `db:seed:full` on Neon `staging`** | No (local Drizzle/tsx scripts) | **Yes** (`npm run db:migrate`, `npm run db:seed:full`) | None | **Local CLI** with Neon `staging` `DATABASE_URL_UNPOOLED` / `DATABASE_URL` |
| **3. Create & push `staging` Git branch on `origin`** | No | **Yes** (`git checkout -b staging && git push -u origin staging`) | None (`git` + `gh` already authenticated) | **Local Git CLI** |
| **4. Connect `kxnn02/fragaddict` to Vercel Hobby (`master` → Prod, `staging` → Preview, `sin1`, Branch Domain)** | **Partial** — Vercel MCP (`create_git_project`, `create_project`) after browser OAuth | **Yes** (`npx vercel link`, `npx vercel git connect`, Vercel REST API `PATCH /v9/projects/{id}`, `POST/PATCH /v10/projects/{id}/domains`) | **Browser OAuth** (`vercel login` or Dashboard `VERCEL_TOKEN`) + **installing Vercel GitHub App** on `kxnn02/fragaddict` | **Vercel Dashboard import** (1 min, installs GitHub App + links repo) → **CLI/REST API** for `sin1`, env vars & protection |
| **5. Set Staging & Production env vars in Vercel (branch-scoped `preview` → `staging`)** | **Yes** — Vercel MCP (`create_project_env`, `edit_project_env`) | **Yes** (`npx vercel env add <NAME> preview staging` or `POST /v10/projects/{id}/env`) | Vercel auth (`vercel login` or `VERCEL_TOKEN`) | **`npx vercel env add`** (or REST API bulk script) once secrets are collected |
| **6. Disable Preview Deployment Protection (Vercel Auth) on Staging** | **Yes** — Vercel MCP (`update_project_deployment_protection`) | **REST API only** (`PATCH /v1/projects/{id}/deployment-protection` with `{"ssoProtection": null}`); **not** in Vercel CLI | Vercel auth | **Vercel REST API** (`curl`/`fetch` with `VERCEL_TOKEN`) or 1 toggle in Dashboard |
| **7. Cloudflare R2 bucket (`apac`), CORS, public `r2.dev` URL** | **Yes** — Cloudflare API MCP (`https://mcp.cloudflare.com/mcp`) | **Yes** (`npx wrangler r2 bucket create --location apac`, `cors set`, `dev-url enable`) | **Payment method on file** in Cloudflare Dashboard to activate R2 + `wrangler login` / `CLOUDFLARE_API_TOKEN` | Activate R2 in Dashboard once → **`npx wrangler r2 ...`** commands |
| **8. Cloudflare R2 S3 API keys (`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`)** | **Yes** — via Cloudflare API MCP calling Tokens API | **REST API only** (`POST /client/v4/accounts/{id}/tokens` + `sha256(value)`); **not** in Wrangler CLI | Parent API token with *Account API Tokens Edit* (created in Dashboard) | **Cloudflare Dashboard** (R2 → Manage R2 API Tokens → 30 sec, no parent token needed) |
| **9. Google OAuth 2.0 Web Client (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) & Staging Redirect URI** | **No** | **No** — Google has no CLI/API for External Web OAuth clients (legacy IAP OAuth Admin API shut down Mar 19, 2026) | **Strictly UI-only** in Google Cloud Console (`Google Auth Platform > Clients`) | **Manual in Google Cloud Console** (configure consent screen + Web Client + `<STAGING_URL>/api/auth/callback/google`) |
| **10. Anthropic API Key (`ANTHROPIC_API_KEY`) & billing** | **No** | **No** — Admin API has **no** `POST /v1/organizations/api_keys` create endpoint | **Strictly UI-only** in Claude Console (`platform.claude.com`, prepaid credits + key creation) | **Manual in Claude Console** |
| **11. OpenAI API Key (`OPENAI_API_KEY`) & billing** | **No** | **Partial** — Admin API can create service-account keys (`POST /v1/organization/projects/{id}/service_accounts`), *not* billing | **UI-only** for billing/credits and minting initial `sk-admin-...` key in OpenAI Platform | **Manual in OpenAI Platform** (faster than minting an Admin key first) |
| **12. First Collector sign-in + `admin:grant` + Desktop/Mobile smoke test** | **No** | **Partial** — `npm run admin:grant -- --handle <handle> --yes` is CLI; real Google OAuth sign-in & live smoke test require browser | Real user OAuth sign-in on Staging | Sign in via browser → **Local CLI** `admin:grant` → manual/Playwright smoke check |

---

## Provider-by-Provider Findings (Primary Sources)

### 1. Vercel (Official MCP Server, CLI `npx vercel`, & REST API)

- **Official Vercel MCP Server (`https://mcp.vercel.com`):**
  - Exposed as an OAuth-authenticated remote MCP server (`https://mcp.vercel.com`) scoped to the signed-in user's Vercel team permissions ([Vercel MCP Docs](https://vercel.com/docs/mcp/vercel-mcp)).
  - **Capabilities:** Evolved beyond read-only inspection (`list_projects`, `get_project`, `get_project_env`, `get_project_deployment_protection`, logs, runtime errors, analytics, `search_vercel_documentation`) to include **write tools** such as `create_project`, `create_git_project`, `create_project_env`, `edit_project_env`, `update_project_deployment_protection`, and `update_project_protection_bypass` (subject to client support and granted OAuth scopes; sensitive key-minting operations remain excluded).
  - **Limitation for `#60`:** Connecting the MCP still requires an interactive browser OAuth flow, and connecting a GitHub repository still requires the **Vercel GitHub App** to be installed/authorized on `kxnn02/fragaddict`.
- **Vercel CLI (`npx vercel`):**
  - Supports `vercel link` (links local dir or creates project), `vercel git connect [repo-url] --yes`, `vercel env add <name> <environment> [git-branch]` (e.g., `npx vercel env add APP_ENV preview staging`), `vercel pull --environment=preview --git-branch=staging`, and `vercel deploy` ([Vercel CLI `link`](https://vercel.com/docs/cli/link), [Vercel CLI `git`](https://vercel.com/docs/cli/git), [Vercel CLI `env`](https://vercel.com/docs/cli/env)).
  - **Authentication:** Requires either interactive browser OAuth via `npx vercel login` or a personal access token passed via `VERCEL_TOKEN` / `--token` (which must first be created in the Vercel Dashboard) ([Vercel CLI `login`](https://vercel.com/docs/cli/login), [Vercel CLI Global Options](https://vercel.com/docs/cli/global-options)).
  - **GitHub linking caveat:** `vercel git connect` requires the Vercel GitHub App integration to already have permission on the target GitHub account/repo; otherwise browser confirmation is required.
- **Preview Deployment Protection, Branch Domain & Region (`sin1`) via REST API:**
  - **Deployment Protection (Vercel Authentication):** Not configurable via Vercel CLI, **but fully automatable via REST API** (or Vercel MCP) by sending `{"ssoProtection": null}` to `PATCH /v1/projects/{projectId}/deployment-protection` (or `PATCH /v9/projects/{idOrName}`) ([Vercel REST API — Update Project Deployment Protection](https://vercel.com/docs/rest-api/reference/endpoints/projects/update-project-deployment-protection), [Vercel REST API — Update a Project](https://vercel.com/docs/rest-api/reference/endpoints/projects/update-a-project)).
  - **Branch Domain:** Assignable via `POST /v10/projects/{idOrName}/domains` and `PATCH /v10/projects/{idOrName}/domains/{domain}` with `{"gitBranch": "staging"}` ([Vercel REST API — Project Domains](https://vercel.com/docs/rest-api/reference/endpoints/projects/add-a-domain-to-a-project), [Vercel Custom Domains — Branch Domains](https://vercel.com/docs/domains/working-with-domains/add-a-domain)).
  - **Singapore Region (`sin1`):** Configurable via `PATCH /v9/projects/{idOrName}` (`{"serverlessFunctionRegion": "sin1"}`) or declaratively in `vercel.json` (`"regions": ["sin1"]`) ([Vercel Function Regions](https://vercel.com/docs/functions/configuring-functions/region)).

---

### 2. Cloudflare R2 (Official MCP Servers, Wrangler CLI `npx wrangler`, & REST API)

- **Hard Billing Prerequisite (UI-only):**
  - Enabling R2 on a Cloudflare account **strictly requires a valid payment method on file** in the Cloudflare Dashboard (*Manage Account → Billing → Payment Info → Storage & databases → R2*), even when staying within the free tier (10 GB/mo storage, 1M Class A ops, 10M Class B ops) ([Cloudflare R2 Pricing](https://developers.cloudflare.com/r2/pricing/)).
- **Wrangler CLI (`npx wrangler`):**
  - Fully automates bucket provisioning, CORS, and public `r2.dev` URL activation once authenticated via `npx wrangler login` (browser OAuth) or `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` ([Wrangler Commands — R2](https://developers.cloudflare.com/workers/wrangler/commands/#r2)):
    - `npx wrangler r2 bucket create <bucket-name> --location apac` (Asia-Pacific location hint for PH/SG traffic) ([R2 Data Localization / Location Hints](https://developers.cloudflare.com/r2/reference/data-location/)).
    - `npx wrangler r2 bucket cors set <bucket-name> --file cors.json` (required for browser SigV4 presigned `PUT` uploads from the Staging origin) ([R2 CORS](https://developers.cloudflare.com/r2/buckets/cors/)).
    - `npx wrangler r2 bucket dev-url enable <bucket-name>` (enables the public `pub-*.r2.dev` URL for non-production/staging reads) ([R2 Public Buckets — `r2.dev`](https://developers.cloudflare.com/r2/buckets/public-buckets/#managed-public-bucket-access-via-r2dev)).
- **R2 S3-Compatible API Keys (`R2_ACCESS_KEY_ID` & `R2_SECRET_ACCESS_KEY`):**
  - **Not supported by Wrangler CLI.**
  - **Automatable via Cloudflare REST API** (`POST https://api.cloudflare.com/client/v4/accounts/{account_id}/tokens`) using a parent token with *Account API Tokens Edit* permissions and assigning *Workers R2 Storage Bucket Item Read* + *Write* permission groups ([Cloudflare R2 API Tokens](https://developers.cloudflare.com/r2/api/tokens/), [Cloudflare Account API Tokens](https://developers.cloudflare.com/fundamentals/api/get-started/account-owned-tokens/)).
  - **Mandatory credential derivation:** Per Cloudflare's R2 token docs, `R2_ACCESS_KEY_ID` is the API token's `result.id`, and `R2_SECRET_ACCESS_KEY` is the **hex SHA-256 hash** of `result.value` (using the raw token `value` directly fails with `SignatureDoesNotMatch`).
  - **Practical takeaway:** Unless you already keep a parent token with *Account API Tokens Edit*, creating a bucket-scoped R2 API token in the Cloudflare Dashboard takes ~30 seconds and prints both S3 values directly.
- **Official Cloudflare MCP Servers:**
  - **Cloudflare API MCP Server (`https://mcp.cloudflare.com/mcp`):** Unified remote MCP server using Code Mode (`search` / `execute`) over Cloudflare's 2,500+ OpenAPI endpoints—covering R2 bucket creation, CORS, `r2.dev`, and Account Tokens ([Cloudflare Managed Remote MCP Servers](https://developers.cloudflare.com/agents/model-context-protocol/cloudflare/servers-for-cloudflare/)).
  - **Product-specific MCP (`cloudflare/mcp-server-cloudflare`):** Exposes dedicated tools for Workers, KV, D1, and R2 bucket operations ([`cloudflare/mcp-server-cloudflare`](https://github.com/cloudflare/mcp-server-cloudflare)).

---

### 3. Google OAuth 2.0 Web Client (`gcloud` CLI / Google Cloud APIs)

- **Strictly Google Cloud Console UI-only:**
  - External consumer Web Application OAuth 2.0 clients (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) and their **Authorized Redirect URIs** (`<STAGING_URL>/api/auth/callback/google`) **cannot** be created or updated via `gcloud` CLI or any public Google Cloud API. They must be configured manually in the Google Cloud Console under **Google Auth Platform → Branding / Audience / Clients** (formerly *APIs & Services → OAuth consent screen & Credentials*) ([Google Identity — OAuth 2.0 for Web Server Applications](https://developers.google.com/identity/protocols/oauth2/web-server), [Google Auth Platform — Manage OAuth Clients](https://cloud.google.com/auth-platform/docs/manage-clients)).
- **IAP OAuth Clients vs. Standard External Web OAuth Clients:**
  - Historically, Google Cloud exposed `gcloud iap oauth-clients create` and the **IAP OAuth 2.0 Admin API** (`IdentityAwareProxyOAuthService`), which was already restricted to Google Cloud Identity-Aware Proxy (IAP) internal/backend clients rather than general External Web Sign-In apps.
  - Even that API has now been **deprecated (Jan 22, 2025), turned down for new projects (Jan 19, 2026), and permanently shut down (Mar 19, 2026)** ([Google Cloud IAP — Programmatic OAuth Clients Deprecation](https://cloud.google.com/iap/docs/programmatic-oauth-clients)).
  - **Conclusion:** Neither `gcloud` nor Terraform nor any MCP can create `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` or add Staging redirect URIs; this is a hard manual step in Google Cloud Console.

---

### 4. Anthropic & OpenAI API Keys

- **Anthropic (`ANTHROPIC_API_KEY`):**
  - **Billing & key creation are both strictly UI-only** in the **Claude Console** (`platform.claude.com` → *Settings → Billing* for prepaid credits, *API Keys → Create key* for `sk-ant-api03-...`) ([Anthropic Admin API Docs](https://docs.anthropic.com/en/api/administration-api), [Anthropic Console API Keys](https://platform.claude.com/keys/api-keys)).
  - Anthropic's **Admin API** (`/v1/organizations/api_keys`) requires an organization-level Admin key (`sk-ant-admin...`, unavailable on standalone individual accounts) and **only supports listing (`GET`), retrieving (`GET /{id}`), and updating (`POST /{id}`)** existing keys—there is **no `POST /v1/organizations/api_keys` endpoint** to create new API keys programmatically.
- **OpenAI (`OPENAI_API_KEY`):**
  - **Billing is strictly UI-only** in **OpenAI Platform** (`platform.openai.com` → *Settings → Billing*, payment method + prepaid credit balance) ([OpenAI Platform API Keys](https://platform.openai.com/api-keys)).
  - **Programmatic key creation exists via Administration API**, *only* for **Project Service Accounts**: `POST /v1/organization/projects/{project_id}/service_accounts` (returns an unredacted API key on creation) or `POST /v1/organization/projects/{project_id}/service_accounts/{service_account_id}/api_keys` ([OpenAI API Reference — Project Service Accounts](https://platform.openai.com/docs/api-reference/project-service-accounts)).
  - **Practical takeaway:** Because using that endpoint first requires an organization owner to manually mint an **Admin API key (`sk-admin-...`)** in the UI anyway, creating a single project-scoped Staging key directly in `platform.openai.com/api-keys` is strictly faster for `#60`.

---

### 5. Neon Postgres (Already Connected via Neon MCP)

Verified directly against the connected Neon MCP tool schemas in this workspace:

- **`create_branch`:**
  - Parameters: `project_id` (`"plain-silence-07364779"`), `name` (`"staging"`), optional `parent_id` (omit to branch off the project's default branch `main`), optional `compute` autoscaling config (`min_cu`, `max_cu`, `suspend_timeout_seconds`).
  - Automatically attaches a read-write compute endpoint and waits for readiness. Returns branch metadata (`br-...`), **not** a connection string.
- **`get_connection_string`:**
  - Parameters: `project_id` (`"plain-silence-07364779"`), `branch_id` (`"br-..."` from `create_branch`), optional `compute_id`, `database_name` (defaults to `neondb`), `role_name` (defaults to database owner).
  - Requires write access (already enabled on the connected Neon MCP) and returns a Postgres connection string with role password.
- **Pooled (`DATABASE_URL`) vs. Unpooled (`DATABASE_URL_UNPOOLED`):**
  - `get_connection_string` has no `pooled` boolean flag, but per Neon's official connection pooling spec, the pooled and direct/unpooled connection strings use identical credentials and differ **only** by the `-pooler` suffix on the compute endpoint hostname (`ep-<id>-pooler.<region>.aws.neon.tech` vs. `ep-<id>.<region>.aws.neon.tech`) ([Neon Connection Pooling Docs](https://neon.com/docs/connect/connection-pooling)).
  - Both `DATABASE_URL` (with `-pooler`) and `DATABASE_URL_UNPOOLED` (without `-pooler`) can therefore be obtained 100% automatically via Neon MCP with zero Neon Console clicks, then fed directly into `npm run db:migrate`, `npm run db:seed:full`, and `npm run admin:grant -- --handle <handle> --yes`.

---

## Recommended Execution Order for `#60` (Fastest Hybrid Path)

1. **Agent-automated first (zero browser clicks):**
   - Use **Neon MCP** (`create_branch` → `get_connection_string`) to create `staging` off `main` and derive both pooled and unpooled URLs.
   - Run `npm run db:migrate` and `npm run db:seed:full` locally against Neon `staging`.
   - Create and push `staging` Git branch to `origin`.
2. **Founder one-time browser batch (~5–8 minutes total):**
   - **Vercel Dashboard:** Import `kxnn02/fragaddict` on Hobby (installs GitHub App), set Function Region to `sin1`, note the persistent `staging` Branch Domain URL (`https://<staging-url>`), and mint a `VERCEL_TOKEN` (or run `npx vercel login`).
   - **Cloudflare Dashboard:** Confirm payment method & R2 activation; create a bucket-scoped R2 API token (note `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ACCOUNT_ID`). *(Bucket creation, CORS, and `r2.dev` can then be run by the agent via `npx wrangler r2 ...`, or clicked in the same tab.)*
   - **Google Cloud Console:** Configure OAuth consent screen & create Web Application OAuth client with `<STAGING_URL>/api/auth/callback/google` (note `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`).
   - **Anthropic Console & OpenAI Platform:** Confirm prepaid credits and create Staging `ANTHROPIC_API_KEY` + `OPENAI_API_KEY`.
3. **Agent-automated finish:**
   - Configure R2 bucket (`--location apac`), CORS for `<STAGING_URL>`, and `r2.dev` via `npx wrangler r2 ...` (if not done in Dashboard).
   - Generate 32+ char `BETTER_AUTH_SECRET`, push all Staging branch-scoped env vars via `npx vercel env add <KEY> preview staging`, disable Preview Deployment Protection via Vercel REST API (`PATCH /v1/projects/{id}/deployment-protection` with `{"ssoProtection": null}`), and trigger/verify Staging deployment (`/api/health`, `/robots.txt`, `X-Robots-Tag`).
4. **Founder sign-in + Agent `admin:grant`:**
   - Founder signs into Staging once (Email + Google OAuth) to create their Collector profile.
   - Agent runs `npm run admin:grant -- --handle <handle> --yes` against Neon `staging`, then verifies `/admin` and remaining smoke checks.
