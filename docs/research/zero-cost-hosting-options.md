# FragAddict — $0/Month Hosting Options (Primary-Source Technical Comparison)

**Decision context:** FragAddict is a Philippines-first, non-ecommerce community fragrance catalog and shelf app ([ADR-0002](../adr/0002-non-ecommerce-boundary.md)) built on:
- **Runtime:** Next.js 16.5.3 App Router (`next/og` for `/@[handle]/opengraph-image`, `images: { unoptimized: true }`, `next.config.ts` rewrites `/@:handle` -> `/collectors/:handle`)
- **Database:** Neon Postgres 18 (`aws-ap-southeast-1`, Singapore) via `pg` Pool + Drizzle ORM + `pg_trgm` + `pgvector`
- **Storage / Auth / AI:** Cloudflare R2 (SigV4 presigned PUT), Better Auth (Google OAuth + Email/Password DB sessions), Vercel AI SDK (`@ai-sdk/anthropic`, `@ai-sdk/openai`, 768-dim embeddings)
- **Target topology:** `staging` branch -> persistent public Staging URL (`noindex`) backed by Neon `staging` branch; `master` branch -> Production backed by Neon `main`; real external services on Staging; default platform HTTPS subdomains for now
- **Hard budget constraint:** **$0/month**

---

## Executive Comparison ($0/Month Tiers)

| Platform ($0 Tier) | Next.js 16 + `next/og` | Singapore (`ap-southeast-1`) Co-location | Both `staging` + `master` at $0? | Commercial Use Allowed? | Card Required / Overage Behavior | Verdict for FragAddict |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Vercel Hobby** | Native 1st-party (`300s` Fluid Compute) | **Yes** (`sin1`, single region) | **Yes** (Branch Domain + branch-scoped Preview env vars + auto `noindex`) | **No** (personal/non-commercial only; *FragAddict qualifies while $0-revenue / non-monetized*) | No card; **hard pause** on cap (no surprise bills) | **Recommended now** |
| **Netlify Free** | Yes (OpenNext adapter) | **No** (Functions locked to US `cmh` on Free; `sin` is Pro+) | **Yes** (Branch deploys = 0 credits; Prod deploys = 15 credits each) | **Yes** | No card; **hard pause** at 300 credits/mo | Viable fallback, but ~230ms DB RTT + tight 300-credit cap |
| **Render Free Web Service** | Yes (`next start` Node) | **Yes** (`singapore`) | **Fragile** (750 hrs/mo shared across workspace; 5 GB/mo egress) | Prototype/hobby intended | No card -> **hard pause**; adding card enables overages | **Avoid for Prod** (15m sleep + ~60s cold starts break UX, OAuth & OG crawlers) |
| **Cloudflare Workers Free** (OpenNext + Hyperdrive) | **Broken** (`next/og` & heavy SSR hit 10ms CPU limit) | **Yes** (Global edge + Manila/SG PoPs) | **Yes** (100 scripts, 100k req/day shared) | **Yes** | No card; **hard stop** on limits | **Disqualified at $0** (`10ms` CPU crashes `next/og`) |
| **OCI Always Free ARM** (Ampere A1 + Docker/Coolify) | Yes (`next start` Node) | **Yes** (`ap-singapore-1`, Home Region) | **Yes** (both containers on 2 OCPU / 12 GB RAM VM) | **Yes** (no SLA) | **Card strictly required**; PAYG upgrade often needed for SG capacity | **Best $0 commercial escape hatch**, high ops & provisioning friction |
| **Fly.io / Koyeb / HF Spaces** | Docker / Node | Fly: `sin` (paid risk); Koyeb: `was`/`fra` only; HF: US | **No** (Koyeb = 1 service; Fly crosses $5 easily with 2 Node apps) | Mixed | Fly/Koyeb require card/paid plan for new setups | **Not viable** |

---

## Deep-Dive by Option

### 1. Vercel Hobby ($0/mo) — Best Fit Today

**Primary sources:** [Hobby Plan](https://vercel.com/docs/plans/hobby), [Fair Use Guidelines](https://vercel.com/docs/limits/fair-use-guidelines), [Terms of Service](https://vercel.com/legal/terms), [Fluid Compute](https://vercel.com/docs/fluid-compute), [Function Duration](https://vercel.com/docs/functions/configuring-functions/duration), [Function Regions](https://vercel.com/docs/functions/configuring-functions/region), [Environment Variables](https://vercel.com/docs/environment-variables), [Search Engine Indexing](https://vercel.com/docs/deployments/preview-deployments#search-engine-indexing).

- **Limits & Compute:**
  - **100 GB** Fast Data Transfer, **10 GB** Fast Origin Transfer, **1,000,000** Edge Requests, **1,000,000** Function Invocations, **4 hours** Active CPU, **360 GB-hrs** Provisioned Memory, **100** deployments/day.
  - **Fluid Compute (default on Hobby):** **300 seconds** default and maximum function duration — plenty of headroom for AI Copilot calls, embeddings, and waking a paused Neon branch.
  - **Neon `pg` Pool safety:** Fluid Compute reuses warm instances across concurrent requests; call `attachDatabasePool(pool)` from `@vercel/functions` in `src/db/index.ts` so Vercel gracefully closes idle Postgres connections before suspending an instance.
- **Singapore Co-location (`sin1`):**
  - Hobby supports **1 function region** (defaults to `iad1`). Set `"regions": ["sin1"]` in `vercel.json` (or Project Settings -> Functions -> `sin1`) to co-locate compute directly in `ap-southeast-1` alongside Neon Postgres.
- **`staging` + `master` Topology at $0:**
  - `master` deploys to Production; `staging` automatically gets a persistent Branch Domain (`<project>-git-staging-<scope>.vercel.app`).
  - **Branch-specific Preview environment variables** are supported on **Hobby**: scope `DATABASE_URL` (Neon `staging`), `BETTER_AUTH_URL`, and R2/OAuth staging vars specifically to the `staging` branch under Preview.
  - **Automatic `noindex`:** Vercel automatically adds `X-Robots-Tag: noindex` to all `*.vercel.app` Preview/Branch deployments (and also to the default production `*.vercel.app` domain until a custom domain is attached). Still set explicit `robots: { index: false, follow: false }` in Next.js metadata when `VERCEL_ENV !== "production"` so Staging remains `noindex` if a custom `staging.*` domain is added later.
- **Non-Commercial Clause Audit vs. FragAddict:**
  - Vercel's Terms state: *"You shall only use the Services under a Hobby plan for your personal or non-commercial use."* Commercial use is defined as any deployment used for financial gain (business/agency sites, ads, affiliate revenue, paid tiers, checkout flows, or lead-gen for a business).
  - Under FragAddict's [ADR-0002](../adr/0002-non-ecommerce-boundary.md), FragAddict has **no cart, no checkout, no seller listings, no affiliate links, no ads, and $0 revenue** — it is a personal, non-monetized community catalog/shelf project. Under Vercel's published guidelines, **it qualifies for Hobby today**.
  - **Hard boundary:** The moment FragAddict adds ads, sponsorships, affiliate links, paid memberships, or operates under a commercial entity, it **must** migrate off Vercel Hobby (Vercel reserves the right to suspend commercial sites on Hobby without notice).
- **Hidden $0 Gotchas:**
  - No credit card required; exceeding monthly caps **pauses** the Hobby team/feature until the 30-day cycle resets (zero surprise bills).
  - Because default `*.vercel.app` production domains receive `X-Robots-Tag: noindex`, Google will not index Production until you attach a custom domain (~$10/yr when ready).

---

### 2. Netlify Free ($0/mo) — Commercial-Friendly, Wrong Region & Tight Credits

**Primary sources:** [Netlify Pricing](https://www.netlify.com/pricing/), [Functions Region Docs](https://docs.netlify.com/functions/optional-configuration/#region), [Next.js on Netlify](https://docs.netlify.com/frameworks/next-js/overview/).

- **Next.js 16 & `next/og`:** Supported via Netlify's open-source OpenNext adapter (App Router, RSC, streaming, `next/og`).
- **Branch Deploys (`staging` + `master`):** Supported cleanly; **Branch Deploys and Deploy Previews cost 0 credits**.
- **Commercial Use:** Explicitly permitted on Free. No credit card required; hard stop when monthly credits run out.
- **Two Dealbreakers for FragAddict:**
  1. **No Singapore region on Free:** Customizing serverless Function regions (`sin` / `ap-southeast-1`) is restricted to **Pro and Enterprise plans**. Free-plan functions run in US East (Ohio `cmh`), adding ~220–260ms network RTT per SQL query to Neon Singapore — compounding severely on SSR routes with Better Auth session queries + Drizzle joins.
  2. **300 Credits/Month Shared Pool:** Under Netlify's unified credit model, **each Production deploy costs 15 credits**, bandwidth costs **20 credits/GB**, compute costs **10 credits/GB-hr**, and web requests cost **2 credits/10k**. Shipping 10 production releases in a month burns 150 credits (50% of the entire monthly budget) before serving a single user; hitting 300 credits pauses the site for the rest of the cycle.

---

### 3. Render Free Web Service ($0/mo) — Cold Starts Break Real Users

**Primary sources:** [Render Free Tier Docs](https://render.com/docs/free), [Render Pricing](https://render.com/pricing), [Render Regions](https://render.com/docs/regions).

- **What works:** Supports **Singapore (`singapore`)**, runs standard persistent Node (`next start`) with native `pg` Pool and `next/og` (512 MB RAM), and requires no credit card to start (without a card, services pause at limits; adding a card enables overage billing).
- **Dealbreakers for FragAddict:**
  1. **15-minute idle spin-down + ~50–60s cold start:** Render puts Free web services to sleep after 15 minutes with no inbound traffic and serves a Render loading page for ~1 minute on wake. For FragAddict, this breaks first-impression UX, causes **social share / Open Graph crawlers** (Facebook, Discord, X, Messenger) to time out fetching `/@[handle]/opengraph-image`, and risks **Google OAuth callback** UX failures on cold wake.
  2. **Shared 750 instance hours/month:** A single always-on month is 744 hours. Running **both** `staging` and `master` on one workspace works only while both sleep frequently; any sustained Prod traffic exhausts the 750-hour pool and suspends both environments.
  3. **5 GB/month outbound bandwidth** on the Hobby workspace (tight for bottle photography + OG cards) and 500 build minutes/month.

---

### 4. Cloudflare Workers Free ($0/mo) via `@opennextjs/cloudflare` + Hyperdrive

**Primary sources:** [Workers Pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Workers Limits](https://developers.cloudflare.com/workers/platform/limits/), [Hyperdrive Limits](https://developers.cloudflare.com/hyperdrive/platform/limits/), [OpenNext Cloudflare](https://opennext.js.org/cloudflare).

- **What works:** Commercial use allowed, no credit card required, global edge (Manila + Singapore PoPs), **100,000 requests/day**, **100 scripts** (easy `staging` + `master`), **Hyperdrive Free** (**100,000 queries/day**, 10 DB configs, 20 origin connections to Neon). Cloudflare also **removed the old 3 MB compressed bundle cap** — both Free and Paid now allow **64 MiB uncompressed**. `@opennextjs/cloudflare` supports Next.js 16.
- **Dealbreaker at $0 — The 10ms CPU Wall:**
  - Workers Free enforces a strict **10 ms CPU time limit per invocation** (active JS/WASM execution, excluding network I/O wait).
  - **`next/og` (`ImageResponse`)** uses Satori + `resvg` WASM to lay out JSX and rasterize a `1200x630` PNG, consuming **hundreds of milliseconds of CPU**. On Workers Free, `/@[handle]/opengraph-image` deterministically fails with CPU limit exceeded (`Error 1102` / `503`). Heavy Next.js 16 RSC/SSR + Drizzle + Better Auth serialization can also trip 10ms CPU.
  - **Fix requires leaving $0:** Upgrading to **Workers Paid ($5/mo)** raises CPU time up to 5 minutes (30M CPU-ms/mo included), making OpenNext + Hyperdrive a strong *low-cost* commercial option later, though still with more adapter maintenance than Vercel.

---

### 5. Oracle Cloud Infrastructure (OCI) Always Free ARM VM ($0/mo)

**Primary sources:** [OCI Always Free Resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm), [Oracle Cloud Services Agreement](https://www.oracle.com/contracts/cloud-services/).

- **What works:** True $0 forever, **commercial use permitted** (no SLA), Singapore Home Region (`ap-singapore-1`) co-located with Neon, full Docker/Node (`next start`) with **zero cold starts**, **zero CPU ceilings**, native `pg` Pool, native `next/og`, and **10 TB/month** outbound transfer. You can run both `staging` and `master` containers on one VM via Docker Compose + Caddy or Coolify/Dokploy.
- **Critical 2025/2026 Limits & Friction:**
  1. **Updated Ampere A1 Allocation:** Oracle adjusted Always Free Ampere A1 from the legacy 4 OCPU / 24 GB RAM (3,000 OCPU-hrs) to **1,500 OCPU-hours and 9,000 GB-hours/month** — i.e., **2 OCPU / 12 GB RAM 24/7**. (Still plenty for Staging + Prod Next.js, but provisioning 4 OCPU / 24 GB 24/7 will exceed free limits.)
  2. **Credit Card & Provisioning Friction:** Requires a valid credit card (debit/virtual cards frequently rejected in SEA). Singapore `ap-singapore-1` frequently returns `Out of host capacity` for Free Tier A1 shapes unless you upgrade the account to **Pay-As-You-Go (PAYG)** while staying within Always Free limits — which reintroduces accidental-billing risk if a volume/egress/compute resource exceeds free caps.
  3. **7-Day Idle Reclamation Policy:** OCI can reclaim/stop Always Free A1 instances if, over 7 consecutive days, 95th-percentile CPU < 20%, network < 20%, **and** memory < 20%.
  4. **Ops Overhead:** You own OS security patches, reverse proxy/TLS, zero-downtime deploys, log rotation, and uptime recovery.

---

### 6. Quick Verdicts: Fly.io, Koyeb, Hugging Face Spaces

- **Fly.io** ([Pricing](https://fly.io/docs/about/pricing/)): Legacy accounts (pre–Dec 1, 2026) had an all-or-nothing under-$5 bill waiver; new accounts get a strict $5/mo usage allowance on the Free plan with a credit card required for full usage. Running **two** Next.js 16 Node servers (`staging` + `master`) in `sin` with enough RAM (512MB–1GB each) plus egress easily crosses $5/mo and triggers charges. Not a safe strict-$0 option.
- **Koyeb Free** ([Pricing](https://www.koyeb.com/pricing), [Free Tier Docs](https://www.koyeb.com/docs/build-and-deploy/free-tier)): Capped at **1 free web service** (0.1 vCPU, 512 MB RAM, 1h scale-to-zero) and **restricted to Washington (`was`) and Frankfurt (`fra`)** — no Singapore region, cannot host both Staging and Prod, and new org sign-ups increasingly gate behind paid plans/payment methods.
- **Hugging Face Spaces** ([Docker Spaces](https://huggingface.co/docs/hub/spaces-sdks-docker)): Offers free CPU Basic Docker containers (2 vCPU / 16 GB RAM), but designed for ML demos — US-hosted, sleeps after 48h inactivity, iframe/hub framing quirks, and unsuitable for production Google OAuth + OG card web-app hosting.

---

## Recommendation for FragAddict

### Immediate Launch ($0/month): **Vercel Hobby**
Vercel Hobby is the **only** strict-$0 platform that satisfies every FragAddict requirement simultaneously without degrading UX, breaking `next/og`, adding ~230ms cross-ocean DB latency, or requiring a credit card and VM administration:

1. **Co-located Singapore compute:** Add `"regions": ["sin1"]` to `vercel.json` (single-region Hobby setting) so SSR and API routes run in `ap-southeast-1` alongside Neon Postgres.
2. **Fluid Compute + Neon pooling:** Keep Fluid Compute enabled (300s timeout on Hobby) and wire `attachDatabasePool(pool)` from `@vercel/functions` into `src/db/index.ts`.
3. **Staging + Prod on one project:**
   - `master` -> Production (`DATABASE_URL` = Neon `main`)
   - `staging` -> Branch Domain (`<project>-git-staging-<scope>.vercel.app`), with branch-scoped Preview env vars pointing `DATABASE_URL` to Neon `staging`, plus explicit app-level `noindex` whenever `VERCEL_ENV !== "production"`.
4. **Zero billing risk:** No credit card on file; hard pause on cap.

### When to Leave $0 (Exact Migration Triggers)
Plan a clean, zero-lock-in exit (FragAddict is standard Next.js + Drizzle + `pg` + R2 + Better Auth) only when one of these occurs:

| Trigger | Best Target | Estimated Cost |
| :--- | :--- | :--- |
| **Any monetization** (ads, affiliates, sponsors, paid tier, commercial entity) — *violates Vercel Hobby ToS* | **Cloudflare Workers Paid** (OpenNext + Hyperdrive) *or* **OCI Always Free ARM** (2 OCPU / 12 GB + Docker/Coolify) *or* **Vercel Pro** | **$5/mo** (CF) / **$0/mo** (OCI) / **$20/mo** (Vercel Pro) |
| **Traffic outgrows Vercel Hobby caps** (>100 GB transfer, >4 hrs Active CPU, or >1M invocations/mo) | **Cloudflare Workers Paid** ($5/mo) or **Hetzner/DO Singapore VPS** (~$5–$7/mo) or **OCI Always Free ARM** ($0/mo) | **$0–$7/mo** |
| **Want Google Search indexing on Production** (Vercel sends `X-Robots-Tag: noindex` on default `*.vercel.app` URLs) | Attach a custom domain to Vercel Hobby (hosting stays **$0/mo**) | **~$10/yr** (domain registrar only) |
