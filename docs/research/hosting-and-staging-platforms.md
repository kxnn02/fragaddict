# Hosting & Staging Platform Research (Q1)

**Context:** FragAddict is a Philippines-first Next.js 16.5.3 App Router application backed by Neon Postgres 18 (`aws-ap-southeast-1`, Singapore) via `pg.Pool` + Drizzle ORM (`src/db/index.ts`), Cloudflare R2 (SigV4 presigned PUT URLs), Better Auth (database sessions), `next/og` (`/@[handle]/opengraph-image`), `images: { unoptimized: true }`, `next.config.ts` rewrites (`/@:handle` → `/collectors/:handle`), and Vercel AI SDK (`@ai-sdk/anthropic`, `@ai-sdk/openai`, 768-dim embeddings).

**Decided Topology:** `staging` branch → persistent public (`noindex`) Staging URL backed by a dedicated Neon `staging` branch and real external services; `master` branch → Production.

---

## Executive Comparison Table

| Dimension | Vercel (Hobby / Pro) | Cloudflare Workers + OpenNext (`@opennextjs/cloudflare`) | Railway (Hobby / Pro) | Fly.io (Free / Developer PAYG) |
| :--- | :--- | :--- | :--- | :--- |
| **Entry Price** | **$0/mo** (Hobby) · **$20/seat/mo** (Pro, incl. $20 usage credit) | **$0/mo** (Free) · **$5/mo** (Workers Paid, incl. 10M req + 30M CPU-ms) | **$5/mo** (Hobby, incl. $5 usage credit) · **$20/mo** (Pro, incl. $20 credit) | **$0/mo** (Free: $5/mo credit w/ card) · **$0 base + PAYG** (Developer) |
| **Commercial / Public Indie Launch on Entry Tier?** | **No on Hobby** (strictly non-commercial). **Yes on Pro ($20/mo).** | **Yes** on both Free and Paid (subject to hard limits on Free). | **Yes on Hobby ($5/mo)** for your own indie/business app (no third-party client hosting). | **Personal/hobby on Free**; **Yes on Developer PAYG** (~$4–$9/mo in `sin`). |
| **Staging (`staging`) + Prod (`master`)** | **Native.** Hobby: Branch Domain (`staging.*`) + branch-scoped Preview env vars. Pro: named Custom Environments. | **Native.** Workers Builds Git CI/CD + branch Preview URLs + separate Wrangler env / Hyperdrive bindings. | **Native.** Isolated `staging` & `production` environments in one project, each bound to a Git branch with scoped env vars. | **Manual.** Separate Fly apps (`fragaddict-staging`, `fragaddict-prod`) deployed via GitHub Actions + `flyctl`. |
| **Singapore / SEA Region** | **Yes (`sin1`)** on Hobby (single region) & Pro. | **Global edge + Smart Placement** (routes Worker execution near Neon `aws-ap-southeast-1`). | **Yes (`asia-southeast1-eqsg3a`)** on Hobby & Pro. | **Yes (`sin`)** (~1.27× US compute multiplier; $0.04/GB APAC egress). |
| **Next.js 16.5 + `next/og`** | **First-class (zero adapter).** Native `next/og`, rewrites, App Router. | **Adapter-dependent.** Next.js 16 supported via Adapter API, but `next/og` (Satori/WASM) needs Paid CPU (>10ms) & careful caching/bundling. | **First-class (`next start`).** Standard Node.js container; zero adapter risk. | **First-class (`next start` / `standalone`).** Standard Docker/Node.js container; zero adapter risk. |
| **`pg.Pool` + Neon Compatibility** | **Good with minor edit.** Fluid Compute requires `attachDatabasePool(pool)` from `@vercel/functions` + smaller `max` pool. | **Requires refactor.** Must use Cloudflare Hyperdrive binding + per-request `pg` client (no global TCP pool across isolates). | **Drop-in (`0` code changes).** Long-lived Node process keeps `src/db/index.ts` `pg.Pool` warm next to Neon `ap-southeast-1`. | **Drop-in (`0` code changes).** Long-lived Node process keeps `src/db/index.ts` `pg.Pool` warm next to Neon `ap-southeast-1`. |
| **AI Copilot Latency / Timeouts** | **300s default** (Hobby max 300s; Pro max 800s) with Fluid Compute (no CPU charge during LLM I/O wait). | **30s default / 5 min max CPU** on Paid (I/O wait doesn't count as CPU). **10ms CPU on Free** is too tight for SSR/`next/og`. | **No serverless timeout** (standard HTTP server). | **No serverless timeout** (standard HTTP server). |
| **Overage / Spend Cap Protection** | **Hobby:** hard stop. **Pro:** Spend Management can auto-pause deployments at budget cap. | **Free:** hard stop at 100k req/day. **Paid:** metered overages ($0.30/M req, $0.02/M CPU-ms), $0 egress. | **Hard Usage Limits** (auto-stops workloads at configured dollar cap) + Soft alerts. | **No hard spend cap** (email spend alerts only; accidental bills rely on support forgiveness). |
| **Operational Overhead** | **Lowest** (zero infra, Git push). | **Medium** (Wrangler config, OpenNext adapter upgrades, Hyperdrive bindings). | **Low** (Git push, Railpack/Nixpacks or Dockerfile, single dashboard). | **Medium-High** (Dockerfile, `fly.toml` per env, GitHub Actions CD, manual machine sizing). |

---

## Platform Deep-Dives

### 1. Vercel

- **Pricing & Commercial Terms:**
  - **Hobby ($0/mo)** is strictly restricted to *personal and non-commercial use* under Vercel's Hobby Plan terms and Fair Use Guidelines ([Vercel Pricing](https://vercel.com/pricing), [Vercel Hobby Plan](https://vercel.com/docs/plans/hobby), [Vercel Fair Use Guidelines](https://vercel.com/docs/limits/fair-use-guidelines)). Even if FragAddict has no revenue on day one, any commercial or monetized indie launch (ads, affiliate links, paid tiers, or business entity) requires **Pro ($20/deploying seat/month)**, which includes a $20 monthly usage credit and Spend Management with optional auto-pause ([Vercel Spend Management](https://vercel.com/docs/spend-management)).
- **Staging & Production Topology:**
  - **Hobby:** Named Custom Environments are Pro/Enterprise-only, *but* Hobby supports **Branch Domains** (binding `staging.fragaddict.com` to the `staging` branch under Preview) and **branch-scoped Preview environment variables** ([Vercel Environments](https://vercel.com/docs/deployments/environments), [Vercel Environment Variables](https://vercel.com/docs/environment-variables)).
  - **Pro:** Unlocks first-class named **Custom Environments** (`staging`) with dedicated branch tracking, isolated env vars, and environment-specific deployment protection.
- **Singapore Region & Latency:**
  - Supports **Singapore (`sin1`)** on both Hobby (single project region) and Pro ([Vercel Function Regions](https://vercel.com/docs/functions/configuring-functions/region)). On Pro, `sin1` Fluid Compute is metered at $0.16/Active CPU hour and $0.0133/GB-hour provisioned memory ([Vercel Functions Pricing](https://vercel.com/docs/functions/usage-and-pricing)).
- **Next.js 16.5, `next/og`, `pg.Pool`, and AI SDK:**
  - **Next.js 16.5 & `next/og`:** Zero-friction reference platform; `next.config.ts` rewrites and `next/og` work natively. Because FragAddict sets `images: { unoptimized: true }`, it avoids Vercel Image Optimization overages.
  - **`pg.Pool` + Neon:** Fluid Compute (enabled by default for Node.js) allows standard `pg.Pool` TCP connections, *provided* you wrap the pool with `attachDatabasePool(pool)` from `@vercel/functions` so idle connections drain before instance suspension ([Vercel Fluid Compute](https://vercel.com/docs/fluid-compute), [Vercel Connection Pooling Guide](https://vercel.com/guides/connection-pooling-with-functions), [Neon + Vercel Fluid Compute](https://neon.com/docs/guides/vercel-connection-methods)). `src/db/index.ts` would need a small update (`attachDatabasePool` + lowering `max` or using Neon's `-pooler` string).
  - **AI Copilot Timeouts:** Fluid Compute defaults to **300s** `maxDuration` on Hobby and Pro (up to **800s** on Pro) and pauses Active CPU billing while awaiting Anthropic/OpenAI network I/O ([Vercel Function Duration](https://vercel.com/docs/functions/configuring-functions/duration)).
- **Key Gotchas:**
  - Hard $20/mo floor as soon as FragAddict becomes commercial (even for a solo founder).
  - Metered Fast Data Transfer / Edge Requests on Pro can surprise if unmonitored (mitigated by Spend Management auto-pause and serving bottle uploads directly from R2).

---

### 2. Cloudflare Workers via OpenNext (`@opennextjs/cloudflare`)

- **Pricing & Commercial Terms:**
  - **Workers Free ($0/mo):** 100,000 requests/day, **10 ms CPU time/invocation**, 100,000 Hyperdrive queries/day; commercial use is permitted within limits ([Cloudflare Workers Pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Cloudflare Workers Limits](https://developers.cloudflare.com/workers/platform/limits/)). However, **10 ms CPU is too tight** for Next.js 16 SSR + `next/og` rasterization (Satori + Yoga WASM), making Free impractical beyond trivial smoke tests.
  - **Workers Paid ($5/mo base):** Includes **10M requests/mo**, **30M CPU-ms/mo**, **zero egress fees**, Hyperdrive included, and **30s default / up to 5 min max CPU time** per request (I/O wait for Neon or Anthropic/OpenAI does *not* count toward CPU time). Overages are $0.30/M requests and $0.02/M CPU-ms.
- **Staging & Production Topology:**
  - Cloudflare Workers Builds integrates with GitHub for branch deployments and **Preview URLs** ([Cloudflare Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/)). You map `staging` and `master` to separate Wrangler environments (`wrangler.jsonc`) with distinct Hyperdrive IDs pointing to Neon `staging` vs `main`.
- **Singapore Region & Latency:**
  - Workers run on Cloudflare's global edge (including Manila and Singapore PoPs). Enabling **Smart Placement** (`placement: { mode: "smart" }`) dynamically runs the Worker close to Neon `aws-ap-southeast-1` to avoid multi-query round-trip penalties ([Cloudflare Smart Placement](https://developers.cloudflare.com/workers/configuration/smart-placement/)).
- **Next.js 16.5, `next/og`, `pg.Pool`, and AI SDK:**
  - **Next.js 16.5:** Officially supported by `@opennextjs/cloudflare` via Next.js's Adapter API, requiring Node 20.9+, `nodejs_compat`, and Wrangler `>= 3.99` ([OpenNext Cloudflare Docs](https://opennext.js.org/cloudflare)). Worker uncompressed script limit is unified at **64 MiB** across plans ([Cloudflare Limits](https://developers.cloudflare.com/workers/platform/limits/)).
  - **`next/og`:** Works under `nodejs_compat`, but Satori + Yoga WASM significantly increases Worker bundle size and CPU consumption, requires `fetch()` (not `fs`) for fonts/assets, must be aggressively edge-cached, and has historically surfaced esbuild identifier-collision bugs in OpenNext upgrades ([OpenNext Cloudflare Known Issues](https://opennext.js.org/cloudflare/known-issues)).
  - **`pg.Pool` + Neon:** Cannot keep a global `pg.Pool` across isolate requests. Requires refactoring `src/db/index.ts` to bind **Cloudflare Hyperdrive** (pointing at a *direct*, non-pooled Neon connection string) and creating a lightweight `pg` client/pool per request ([Cloudflare Hyperdrive + Neon](https://developers.cloudflare.com/hyperdrive/examples/neon/)).
- **Key Gotchas:**
  - Highest Next.js adapter maintenance risk: Next.js 16.5 patch upgrades, Turbopack changes, Better Auth Node crypto/session edges, and `next/og` bundling must be tested against `@opennextjs/cloudflare` on every upgrade.
  - Lock-in to Wrangler/Hyperdrive bindings (`getCloudflareContext({ async: true })`) if you ever move back to standard Node.

---

### 3. Railway

- **Pricing & Commercial Terms:**
  - **Hobby ($5/mo):** Includes **$5/mo of resource credits** (if usage is ≤ $5, you pay $5 flat; excess is metered). Up to 48 vCPU / 48 GB RAM per service ([Railway Pricing Plans](https://docs.railway.com/reference/pricing/plans), [Railway Pricing](https://railway.com/pricing)).
  - **Pro ($20/mo):** Includes **$20/mo of resource credits**, unlimited workspace seats, higher limits, and team controls.
  - **Metered Resource Rates:** RAM **$10/GB/mo**, CPU **$20/vCPU/mo**, Volume **$0.15/GB/mo**, Egress **$0.05/GB** (billed per-second for *actual* memory/CPU consumed, not reserved container size).
  - **Commercial Use:** Railway's Terms of Service permit *"internal, personal, and/or business use"* across plans — meaning a solo founder can legally run an indie commercial app on the **$5/mo Hobby plan** (third-party agency/client hosting requires Pro; reselling compute is forbidden) ([Railway Terms of Service](https://railway.com/legal/terms)).
  - **Cost Controls:** Supports both soft email alerts and **Hard Usage Limits** that automatically take workloads offline at your chosen dollar ceiling ([Railway Usage Limits](https://docs.railway.com/guides/usage-limits)).
- **Staging & Production Topology:**
  - **First-class native support:** One Railway project holds both a persistent `production` environment (bound to `master`) and a persistent `staging` environment (bound to `staging`), each with isolated environment variables, custom domains, and independent deploy triggers ([Railway Environments](https://docs.railway.com/guides/environments)).
  - **Serverless / App Sleeping** can be enabled on `staging` to scale to zero after ~5–10 minutes of outbound network inactivity ([Railway Serverless / App Sleeping](https://docs.railway.com/reference/app-sleeping)). *Caveat:* Next.js telemetry (`NEXT_TELEMETRY_DISABLED=1`) and idle `pg.Pool` keepalives must be disabled/tuned on staging or outbound packets will keep the staging container awake.
- **Singapore Region & Latency:**
  - Native **Southeast Asia Metal (Singapore)** region (`asia-southeast1-eqsg3a`) available on **both Hobby and Pro** ([Railway Regions](https://docs.railway.com/reference/regions)), sitting directly beside Neon `aws-ap-southeast-1` with no regional price multiplier.
- **Next.js 16.5, `next/og`, `pg.Pool`, and AI SDK:**
  - **Zero-change drop-in:** Runs standard `next start` (or `output: 'standalone'`) on Node.js. Next.js 16.5 App Router, `next.config.ts` rewrites, `next/og`, Better Auth, and Vercel AI SDK work identically to local `npm run build && npm run start` with **no serverless timeouts**.
  - **`pg.Pool` + Neon:** `src/db/index.ts` works out of the box with stable long-lived TCP pooling and zero cold-start connection storms.
- **Estimated Early-Stage Cost:**
  - Typical idle/low-traffic Next.js Node process consumes ~150–300 MB RAM and ~0.01–0.05 vCPU average = **~$2–$4/mo** for Production + **~$0.50–$2/mo** for Staging (especially with Serverless enabled) → **~$5–$8/mo total** on Hobby.
- **Key Gotchas:**
  - No built-in global CDN/edge cache in front of `next start` (pair with Cloudflare DNS proxy in front of your custom domain for free edge caching of `/_next/static/*`, `/bottles/*`, and `next/og` responses, which also slashes Railway's $0.05/GB egress).
  - Single-instance deploys briefly restart unless you enable zero-downtime healthchecks (`healthcheckPath` in `railway.json`).

---

### 4. Fly.io

- **Pricing & Commercial Terms:**
  - **Free Plan ($0/mo):** Personal organizations with a credit card on file receive **$5/mo of usage credit** (up to 3 Machines, 1 user). Once usage exceeds $5, the org moves to **Developer (pay-as-you-go)** and bills from the first cent ([Fly.io Pricing](https://fly.io/docs/about/pricing/)). *(Note: Fly.io's legacy "under-$5 bill waiver" applies only to orgs created before December 1, 2026.)*
  - **Singapore (`sin`) Rates:** Compute carries a **~1.269× multiplier** over US East baseline. An always-on `shared-cpu-1x` (512 MB RAM) in `sin` costs **~$3.50–$4.50/mo** (1 GB RAM ~**$8.50/mo**), plus **$0.04/GB** Asia-Pacific egress and $0.15/GB/mo RootFS storage ([Fly.io Regions](https://fly.io/docs/reference/regions/)).
  - **Auto-Stop:** `auto_stop_machines = "stop"` (or `"suspend"`) stops compute billing on HTTP idle and cold-starts on the next request (~1–2s), dropping a low-traffic Staging app to **~$0.50–$1.50/mo** ([Fly.io Autostop/Autostart](https://fly.io/docs/launch/autostop-autostart/)).
- **Staging & Production Topology:**
  - **No native Git-branch environment UI.** You maintain two Fly apps (`fragaddict-staging`, `fragaddict-prod`), two `fly.*.toml` configs, and a GitHub Actions workflow running `flyctl deploy --remote-only` on pushes to `staging` and `master` ([Fly.io Next.js Guide](https://fly.io/docs/js/frameworks/nextjs/)).
- **Next.js 16.5, `next/og`, `pg.Pool`, and AI SDK:**
  - **Zero-change drop-in:** Standard Dockerized Node.js (`output: 'standalone'`), full `pg.Pool` stability next to Neon `aws-ap-southeast-1`, native `next/og`, and no serverless timeouts.
- **Key Gotchas:**
  - **No hard spending cap** — only email spend alerts ([Fly.io Billing](https://fly.io/docs/about/pricing/)). A traffic spike or bot scrape will keep billing.
  - Higher DevOps overhead than Railway or Vercel (managing Dockerfiles, `fly.toml`, remote builders, secrets per app, and GitHub Actions CD).

---

## Concrete Recommendation for FragAddict

### Recommended Primary Choice: **Railway (Hobby $5/mo) + Cloudflare DNS/CDN (Free)**

1. **Best fit for FragAddict's exact stack (`0` rewrites):** `src/db/index.ts` (`pg.Pool` + Drizzle), Next.js 16.5.3 App Router, `next/og`, `next.config.ts` rewrites, Better Auth, and AI SDK streaming/latency all run on standard Node.js `next start` in **Singapore (`asia-southeast1-eqsg3a`)** right next to Neon `aws-ap-southeast-1`. No OpenNext adapter risk, no Hyperdrive refactor, no Fluid Compute pool hooks, and no serverless timeouts.
2. **Best fit for the decided Staging + Production topology:** One Railway project with native `staging` (`staging` branch) and `production` (`master` branch) environments, isolated env vars, and zero GitHub Actions deploy boilerplate.
3. **Best fit for an indie PH budget & commercial safety:** **$5/mo flat floor** (credits cover ~$5 of actual per-second RAM/CPU usage), **commercial indie launch explicitly allowed** on Hobby, and **Hard Usage Limits** eliminate surprise-bill anxiety. Putting Cloudflare Free DNS proxy in front of `fragaddict.com` caches static assets + `next/og` images at Manila/Singapore PoPs and keeps Railway egress near $0.

### Pre-Launch / Pre-Commercial Alternative: **Vercel Hobby ($0/mo) → Railway Hobby ($5/mo) or Vercel Pro ($20/mo)**
- If you want **$0/mo during private/non-commercial staging & beta**, Vercel Hobby works today (`sin1` region, Branch Domain for `staging`, branch-scoped Preview env vars, 300s Fluid Compute timeout) with one tiny code change: adding `attachDatabasePool(pool)` to `src/db/index.ts`.
- **Switch trigger:** The moment FragAddict opens for any commercial/monetized use, Vercel forces a jump to **$20/mo (Pro)**. If staying at **$5–$8/mo** matters more than Vercel's managed DX, start directly on **Railway Hobby ($5/mo)** so staging and production never have to migrate later.

### Scale-Up Path (Once Revenue / Traffic Justifies $20+/mo)
- **Stay on Railway Pro ($20/mo):** Add team seats, multiple replicas in `asia-southeast1`, and optional multi-region expansion — keeping full Docker/Node portability and zero vendor lock-in.
- **Or graduate to Vercel Pro ($20/seat/mo):** Worth it if you later adopt Next.js features tightly coupled to Vercel's CDN/ISR layer (e.g., heavy global ISR, Preview Comments for a multi-person team, or Vercel WAF/Firewall) and don't mind per-seat pricing.
- **Why not Cloudflare OpenNext or Fly.io right now:**
  - **Cloudflare + OpenNext** costs the same **$5/mo** floor as Railway (Workers Free's 10 ms CPU cap won't reliably run SSR + `next/og`) while adding Hyperdrive refactoring and ongoing Next.js 16 adapter/WASM maintenance risk.
  - **Fly.io** has comparable `sin` pricing to Railway, but lacks native branch environments, requires manual GitHub Actions CD, and offers **no hard spend cap**.
