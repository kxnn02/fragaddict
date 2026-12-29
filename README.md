<div align="center">
  <img src="assets/icon.svg" width="72" height="72" alt="FragAddict logo" />

  <h1>FragAddict <sub><em>(working codename)</em></sub></h1>

  <p>
    <strong>A Philippines-first, strictly non-ecommerce fragrance catalog, collector shelf showcase, and community + grounded AI recommendation PWA.</strong>
  </p>

  <p>
    <a href="https://github.com/kxnn02/fragaddict/actions/workflows/ci.yml">
      <img src="https://github.com/kxnn02/fragaddict/actions/workflows/ci.yml/badge.svg" alt="CI Status" />
    </a>
    <img src="https://img.shields.io/badge/Next.js-16-black?logo=next.js" alt="Next.js 16" />
    <img src="https://img.shields.io/badge/React-19-149eca?logo=react" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-6-3178c6?logo=typescript" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?logo=tailwindcss" alt="Tailwind CSS v4" />
    <img src="https://img.shields.io/badge/Postgres-Neon_%2B_pgvector-00e599?logo=postgresql" alt="Neon Postgres + pgvector" />
  </p>

  <p>
    <a href="#live-deployment">Live Deployment</a> ·
    <a href="#features">Features</a> ·
    <a href="#tech-stack">Tech Stack</a> ·
    <a href="#getting-started">Getting Started</a> ·
    <a href="#testing-on-a-real-phone">Test on Phone</a> ·
    <a href="#documentation">Docs</a> ·
    <a href="#roadmap">Roadmap</a>
  </p>
</div>

---

## Live Deployment

> **Status:** Not deployed yet *(v1 engineering is feature-complete across `#14`–`#27`; production hosting and domain setup are pending).*
>
> - **Production URL:** *TBD — add your live `https://...` URL here once deployed (e.g., Vercel Hobby).*
> - **Want to test on your real phone right now?** See [Testing on a Real Phone](#testing-on-a-real-phone) below for both instant local Wi-Fi testing and a free Vercel deployment checklist.

---

## Why FragAddict?

Filipino fragrance enthusiasts (**FragCom PH**) lack a clean, trustworthy, ad-free home for their collections:

- **PH-native catalog:** First-class coverage of **Filipino Artisan**, **Filipino Inspired-By**, **Middle Eastern**, and **Global Designer / Niche** houses—with PHP price tiers (`₱`–`₱₱₱₱`) and explicit **Inspired-By Links** vs. **Similarity Votes**.
- **Tropical-climate context:** Reviews rate real Philippine wear contexts (`Commute / Heat`, `Aircon / Office`, `Night Out / Date`, `Rainy / Cool`, `Casual / Everyday`), longevity, and projection instead of Western four-season tags.
- **Strictly non-ecommerce:** No shopping carts, checkout, affiliate storefronts, or Buy/Sell/Swap marketplace—only discovery metadata and *"Official House / Where to Sniff"* references.
- **Public-first discovery:** Browse the catalog, fragrance & house pages, reviews, public `/@[handle]` shelves, and rec requests with **no login required**.

---

## Features

| Area | Route(s) | What's Included |
| :--- | :--- | :--- |
| **Editorial Discover** | `/` | Gallery Monochrome landing, instant search autocomplete, tropical wear-context presets, dupe entry points, and featured community picks. |
| **Typo-Tolerant Catalog** | `/catalog` | `pg_trgm` fuzzy search across house, fragrance name, and aliases; filters for PHP price tier, concentration, wear context, house origin tier, and dupe relationships. |
| **Fragrance & House Pages** | `/fragrances/[slug]`, `/houses/[slug]` | Specimen plinth visual (or bespoke typographic fallback card), olfactory accords & note pyramid, explicit **Inspired-By Links**, **Similarity Votes**, and *"Where to Sniff"* links. |
| **Public Collector Shelf & OG Card** | `/@[handle]`, `/shelf` | Shareable shelf in **Wall**, **Tray**, and **Spotlight** modes across `Owned` / `Wishlist` / `Tried` and `Full Bottle` / `Decant` / `Sample`, deterministic shelf breakdown, and dynamic `1200x630` `next/og` share cards. |
| **2-Tap Shelf Writes & Auth** | `/login`, `/onboarding` | Better Auth (**Google** + **Email**, with Facebook OAuth pre-wired), `@handle` onboarding, 2-tap `ResponsiveSheet` shelf management, and strict owner-only `privateNote` isolation. |
| **Tropical Reviews & Signals** | `/fragrances/[slug]` | One editable review per collector per fragrance with automatic **Ownership Badges** (`Owned Full Bottle`, `Owned Decant`, `Tried`), wear-context filters, and inspired-by ratings. |
| **Human-Only Rec Requests** | `/recs`, `/recs/[id]` | Structured *"Ask FragCom"* threads with attached public shelf snapshots, 1–3 catalog-linked fragrance replies, upvotes, author *"Picked / Helpful"* marks, and 1-tap Wishlist adds. **Zero AI auto-replies.** |
| **Grounded AI Copilot** | `/copilot` | Dedicated workspace with **Vibe / Dupe Finder** (Hybrid RRF over `pgvector` + Postgres full-text), **Shelf Audit** (`shelfHash`-cached), and **What to Wear Today**—strictly Zod-grounded to catalog IDs with a 5/day Manila quota. |
| **Catalog Submissions & Admin** | `/admin` | Any collector can submit a missing fragrance (appears immediately as `Pending` on their own shelf, hidden publicly) with Cloudflare R2 bottle uploads; role-gated `/admin` queue for Approve, Edit, Reject, atomic Duplicate Merge, and flagged content moderation. |

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Framework** | Next.js 16 (App Router), React 19, TypeScript 6 |
| **Styling & UI** | Tailwind CSS v4, `@base-ui/react`, `@phosphor-icons/react`, Gallery Monochrome design system (`DESIGN.md`) |
| **Database & Search** | Neon Postgres 18, Drizzle ORM, `pg_trgm` (fuzzy search), `pgvector` (768-dim Hybrid RRF embeddings) |
| **Authentication** | Better Auth (Google OAuth + Email; Facebook OAuth behind feature flag) |
| **Object Storage** | Cloudflare R2 (AWS SigV4 presigned PUT uploads) |
| **AI Layer** | Vercel AI SDK (`@ai-sdk/anthropic` Claude Haiku / `@ai-sdk/openai` GPT-4.1-mini + `text-embedding-3-small`) |
| **Testing & CI** | Vitest (unit + architectural contract tests), Playwright (E2E + mobile/desktop proof screenshots), GitHub Actions |

---

## Getting Started

### Prerequisites

- **Node.js 20+** and `npm`
- A **Neon Postgres** (or local Postgres 18) database with `pg_trgm` and `vector` extensions enabled

### 1. Install dependencies

```bash
git clone https://github.com/kxnn02/fragaddict.git
cd fragaddict
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env.local` and fill in your credentials:

```bash
cp .env.example .env.local
```

| Variable | Required | Purpose |
| :--- | :---: | :--- |
| `DATABASE_URL` | Yes | Primary Postgres connection string (dev/prod) |
| `TEST_DATABASE_URL` | E2E only | Isolated Postgres branch for Playwright E2E & `npm run verify` |
| `NEXT_PUBLIC_SITE_URL` | Yes | Canonical origin for `next/og` metadata & links (e.g. `http://localhost:3000`) |
| `BETTER_AUTH_SECRET` | Yes | Random string (`>= 32` chars) for Better Auth sessions |
| `BETTER_AUTH_URL` | Yes | Auth callback origin (matches `NEXT_PUBLIC_SITE_URL`) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional | Enables Google sign-in button on `/login` |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` | Optional | Enables Cloudflare R2 bottle photo uploads in Catalog Submissions |
| `COPILOT_AI_PROVIDER`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` | Optional | Powers AI Copilot generation & 768-dim `pgvector` embeddings |
| `FRAGADDICT_TEST_*` | Test only | Edge-only test seams for auth, R2 stub, and $0 AI mock (**never enable in production**) |

### 3. Push schema & seed the starter catalog

```bash
npm run db:push
npm run db:seed
```

### 4. Start the dev server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Testing on a Real Phone

### Option A: Instant Local Wi-Fi Testing ($0, no deployment needed)

1. Start Next.js bound to all network interfaces on your computer:
   ```bash
   npx next dev -H 0.0.0.0 -p 3000
   ```
2. Find your computer's local IP address (on Windows: `ipconfig` → IPv4 Address, e.g. `192.168.1.42`).
3. On your phone (connected to the same Wi-Fi), open `http://192.168.1.42:3000`.
   - *Note:* If your Windows Firewall prompts, allow Node.js on Private networks. Google OAuth requires a registered HTTPS origin, so use Email sign-in or anonymous browsing on LAN.

### Option B: Deploy Free Preview to Vercel (HTTPS + PWA "Add to Home Screen")

1. Import `kxnn02/fragaddict` in [Vercel](https://vercel.com/new) (Hobby tier is free).
2. Add production environment variables (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `NEXT_PUBLIC_SITE_URL`, plus optional Google OAuth / R2 / AI keys).
3. Push schema & seed your production Neon branch (`npm run db:push && npm run db:seed`), then update the **Live Deployment** link at the top of this README.

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Next.js development server |
| `npm run build` | Build production Next.js bundle |
| `npm run start` | Run production Next.js server |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm run lint` | Run ESLint across the repository |
| `npm run db:push` | Push Drizzle schema (`src/db/schema.ts`) to `DATABASE_URL` |
| `npm run db:seed` | Idempotently seed the catalog from `data/prototype-seed.json` |
| `npm run test:unit` | Run Vitest unit & architectural contract tests |
| `npm run test:e2e` | Run Playwright E2E suite against `TEST_DATABASE_URL` |
| `npm run verify` | Run full cold-start verification harness (checks, build, DB push, E2E, mobile/desktop proof screenshots) |

---

## Project Structure

```text
├── src/
│   ├── app/            # Next.js App Router pages & /api routes
│   ├── components/     # UI primitives, shell, discover, catalog, detail, shelf, reviews, recs, copilot, admin
│   ├── config/         # Centralized brand config (src/config/brand.ts)
│   ├── db/             # Drizzle schema, Neon pool, queries/, idempotent seed.ts
│   ├── domain/         # Pure domain enums, Zod schemas, search/shelf/review/recs/copilot helpers
│   └── lib/            # Better Auth, session helpers, R2 storage, AI SDK wrapper, next/og renderer
├── data/               # Starter seed dataset (prototype-seed.json)
├── docs/               # PRD, ADRs (0001–0006), and research reports
├── public/             # Curated bottle cutouts & PWA icons
└── tests/              # Vitest unit/contract tests & Playwright E2E journeys
```

---

## Documentation

- [Product Requirements Document (PRD)](docs/PRD.md)
- [Design System — Gallery Monochrome](DESIGN.md)
- [Domain Glossary](GLOSSARY.md)
- [Architecture Decision Records (ADRs)](docs/adr/)
- [Prototype Catalog Sources](docs/research/prototype-catalog-sources.md)

---

## Roadmap

- [x] **v1 Engineering (`#14`–`#27`):** Discover, Catalog Search, Fragrance/House Detail, Public `/@[handle]` Shelf + OG Card, Better Auth + Onboarding, 2-Tap Shelf Writes, Tropical Reviews & Community Signals, Catalog Submissions + R2, Admin Moderation Queue, Human-Only Rec Requests, and Grounded AI Copilot.
- [ ] **Pre-Launch (`#28`):** Expand starter catalog from 20 to ~500–1,000 PH-validated fragrances + R2 cutouts.
- [ ] **Pre-Launch (`#29`):** Finalize production brand name, domain, and copy voice.
- [ ] **Production Launch:** Provision live hosting, production Neon branch, OAuth/R2/AI credentials, and custom domain.
- [ ] **Post-v1 (`v1.5+`):** Daily Scent-of-the-Day (SOTD) wear calendar & social feed, Taste-Twin similarity scoring, Facebook OAuth (post-Meta verification), and offline service-worker caching.
