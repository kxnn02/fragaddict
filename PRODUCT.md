# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js (App Router), TypeScript, Tailwind CSS v4, `@base-ui/react` + selective owned `shadcn/ui` (`--base base`), `@phosphor-icons/react`, CSS-first motion, `next/og` for dynamic Open Graph cards, Neon Postgres with Drizzle ORM (`pg_trgm` fuzzy search + `pgvector` 768-dim embeddings), Cloudflare R2 for bottle and submission imagery, Better Auth (Google OAuth + Email Day 1; Facebook OAuth pre-wired pending Meta Business Verification & App Review), and Vercel AI SDK (OpenAI `text-embedding-3-small` + paid-tier Claude Haiku or GPT-4.1-mini).

## Users

- **Active PH Collectors (`r/fragheadph`, Facebook FragCom groups, #PerfumeTok PH):** Own a mix of `Full Bottle`, `Decant`, and `Sample` items across global designer/niche, Middle Eastern clone, and Filipino houses. They want a clean public `Shelf` link to share in community threads, honest tropical-climate `Review`s, and grounded next-bottle suggestions.
- **Budget-Conscious / Everyday PH Explorers:** Research dupes, clones, and everyday scents (`EDP`, `EDT`, `Cologne`, `Perfume Oil`, `Body Mist`) before purchasing decants or full bottles elsewhere.

## Product Purpose

FragAddict is a Philippines-first, strictly non-ecommerce `Fragrance` catalog, `Shelf` showcase, and community + AI recommendation platform. It exists to give Filipino fragrance enthusiasts a trustworthy, ad-free, non-commercial home for cataloging collections, reading tropical-climate performance reviews, and getting grounded recommendations without affiliate hype or four-season Western bias.

**v1 launch success signals:**
- Onboarding completion: share of signed-up `Collector`s adding at least 3 `Shelf Entry` items in their first session.
- Organic sharing loop: visits arriving via shared `/@handle` `Shelf` links and `/fragrances/[slug]` pages from Reddit, Facebook, and TikTok.
- Catalog fit: low failed-search rate and healthy volume of approved `Catalog Submission`s for local and niche releases.
- Community quality: high ratio of `Review`s carrying an `Owned` / `Tried` `Ownership Badge` and `Rec Request`s receiving at least 2 catalog-linked human replies.
- Lean unit economics: hosting and AI `Copilot` spend staying within `< $10/mo` during early MVP growth.

## Positioning

Unlike global encyclopedias (Fragrantica, Parfumo) and affiliate-skewed social discovery (TikTok), FragAddict combines four Philippines-native capabilities that neighboring platforms omit or dilute:
1. First-class coverage of global designer/niche, Middle Eastern clone, and Filipino artisan/inspired-by `House`s with explicit community-rated `Inspired-By Link`s (*Closeness* and *Performance vs. Original*).
2. Tropical `Wear Context` ratings (`Commute / Heat`, `Aircon / Office`, `Night Out / Date`, `Rainy / Cool`, `Casual / Everyday`) instead of Western four-season tags.
3. Native tracking of `Full Bottle`, `Decant`, and `Sample` `Bottle Format`s with automatic `Ownership Badge`s on `Review`s.
4. Strict separation between 100% human-only `Rec Request` threads and a dedicated, catalog-grounded AI `Copilot` backed by both catalog data and community reviews.

## Operating Context

- **Discovery & sharing loop:** Primarily accessed in mobile web browsers in the Philippines, often opened directly from links shared in `r/fragheadph`, Facebook FragCom groups, and TikTok; dynamic Open Graph preview cards for `/@handle` `Shelf` profiles and SEO-indexable `/fragrances/[slug]` pages drive organic discovery.
- **Public-first browsing:** Viewing the catalog, `Fragrance` pages, `Review`s, public `Shelf` profiles, and `Rec Request`s requires no login. Authentication is required only to maintain a `Shelf`, write `Review`s, submit `Catalog Submission`s, post/reply to `Rec Request`s, vote, or run `Copilot`.
- **Canonical domain vocabulary ([GLOSSARY.md](GLOSSARY.md)):** Use `House`, `Fragrance`, `Concentration`, `Price Tier`, `Catalog Submission`, `Inspired-By Link`, `Similarity Vote`, `Collector`, `Shelf`, `Shelf Entry`, `Bottle Format`, `Rec Request`, `Copilot`, `Review`, `Wear Context`, and `Ownership Badge` consistently across product surfaces and data models. Avoid deprecated synonyms (`brand`, `perfume`, `SKU`, `dupe tag`, `wardrobe`, `takal`, `chatbot`, `season`).

## Capabilities and Constraints

**Confirmed v1 capabilities & screen map:**
- **v1 Screen Architecture (8 routes + 4 sheets/modals):**
  - *4 Mobile PWA Bottom-Nav Tabs:* **Discover** (`/`), **Recs** (`/recs`, `/recs/[id]`), **Copilot** (`/copilot`), and **Shelf** (`/shelf` → `/@[handle]`).
  - *4 Dedicated Routes:* **Catalog Search & Filters** (`/catalog`), **Fragrance Detail** (`/fragrances/[slug]`), **House Detail** (`/houses/[slug]`), plus **Auth/Onboarding** (`/login`) and role-gated **Admin Moderation** (`/admin`).
  - *4 Creation Sheets/Modals:* 2-tap Add/Edit `Shelf Entry`, Write/Edit `Review`, `Catalog Submission`, and Post `Rec Request`.
- **PWA Scope (v1):** Installable mobile-first web app (web app manifest, standalone mobile ergonomics, fast SSR/ISR loads); offline service-worker caching is deferred to post-v1.
- **Catalog & Search:** `House` origin tiers (Global Designer, Global Niche, Middle Eastern, Filipino Artisan, Filipino Inspired-By, Mass-Market); `Concentration` (`Extrait`, `EDP`, `EDT`, `Cologne`, `Perfume Oil`, `Body Mist`); PHP `Price Tier` bands (`₱` < ₱1,000, `₱₱` ₱1,000–₱3,000, `₱₱₱` ₱3,000–₱8,000, `₱₱₱₱` ₱8,000+); accords/notes; optional non-commerce "Official House / Where to Sniff" references; `Inspired-By Link`s and `Similarity Vote`s; typo-tolerant fuzzy search (`pg_trgm`) and filters; moderated `Catalog Submission`s that appear immediately on the submitter's own `Shelf` as `Pending` until approved or merged via `/admin`.
- **Collector Shelf (`/@[handle]`):** 2-tap `Shelf Entry` management (`Owned`, `Wishlist`, `Tried` + `Bottle Format`), optional personal 1–5 rating and strictly private notes, deterministic SQL/TypeScript `Shelf` breakdown (dominant accords, `Wear Context` gaps, `Bottle Format` mix, `House` breakdown), and shareable OG preview cards.
- **Reviews:** One editable `Review` per `Collector` per `Fragrance` with 1–5 rating, multi-select `Wear Context`, longevity (`<2h` to `8h+`), projection (`Skin Scent` to `Beast Mode`), optional commentary, automatic `Ownership Badge`, and "Owned / Tried only" + `Wear Context` filters.
- **Human-Only Rec Requests (`/recs`):** Structured prompts with optional `Price Tier`, `Wear Context`, and note filters plus auto-attached requester `Shelf`; catalog-linked human replies (1–3 `Fragrance` tags), upvotes, "Picked / Helpful" marker, and 1-click add to `Wishlist`.
- **AI Copilot (`/copilot`):** Three catalog-grounded tools — `Shelf Audit` (cached by `shelfHash`), `What to Wear Today` (from the `Collector`'s `Owned` `Shelf`), and `Vibe / Dupe Finder` (Hybrid RRF search over `pgvector` + Postgres full-text indexing catalog profiles and aggregated `Review`s). Strictly Zod-constrained to verified `Fragrance` IDs; sparse matches bridge to posting a human `Rec Request`. Free-tier quota of 5 LLM calls/day and hard monthly spend cap ($5–$10/mo).
- **Moderation (`/admin`):** Pending `Catalog Submission` queue (approve, edit, reject, or merge duplicates with automatic `Shelf Entry` repointing) and flagged content queue.

**Hard constraints & out-of-scope for v1:**
- Strictly non-ecommerce: no shopping cart, checkout, seller listings, affiliate storefront, or Buy/Sell/Swap marketplace.
- Private `Shelf Entry` notes are never exposed publicly or sent to external LLM providers.
- No AI auto-replies inside human `Rec Request` threads.
- All bottle imagery is hosted in Cloudflare R2 (never hotlinked from external fragrance databases); missing bottle images fall back cleanly without broken media.
- Single signature theme in v1 (no Light/Dark toggle).
- Out of scope for v1: daily SOTD calendar/activity feed (v1.5), Taste-Twin scoring, spreadsheet inventory fields (cost-per-wear, exact price paid, fill-level sliders, batch decoders, maceration timers), and native iOS/Android apps.

**Explicitly undecided / open:**
- **Product / PWA Name:** Not finalized yet (`FragAddict` is currently a working codename only — treat any wordmark/name as swappable until finalized).
- Final UI copy voice and language register (English vs. Taglish) — confirm before finalizing marketing or onboarding copy.
- Day-1 curated starter catalog validation (~500–1,000 PH-relevant `Fragrance` entries per PRD §8 Q23) — pending live validation against TikTok PH, Shopee/TikTok Shop bestsellers, and `r/fragheadph`.

## Brand Commitments

- **Working Codename (Unfinalized):** `FragAddict` is a temporary placeholder name from [PRD.md](docs/PRD.md) and [GLOSSARY.md](GLOSSARY.md); final PWA name is still open.
- **Existing Assets:** [assets/icon.svg](assets/icon.svg) is only a default project placeholder; no final wordmark, logo, or brand kit exists yet.
- **Voice & Copy Register:** Open / undecided (confirm before writing final brand or landing copy).

## Evidence on Hand

- **Planning, Design & Architecture Docs:** [docs/PRD.md](docs/PRD.md), [DESIGN.md](DESIGN.md), [GLOSSARY.md](GLOSSARY.md), and ADRs [0001](docs/adr/0001-ph-first-catalog-and-tropical-context.md)–[0006](docs/adr/0006-ui-primitives-and-component-architecture.md).
- **Real-Source Prototype Research & Seed:**
  - [docs/research/visual-references.md](docs/research/visual-references.md), [docs/research/perfume-web-inspo.md](docs/research/perfume-web-inspo.md), & [docs/research/ui-component-library-research.md](docs/research/ui-component-library-research.md) — primary-source visual, perfume-house, and UI primitive research.
  - [data/prototype-seed.json](data/prototype-seed.json) & [docs/research/prototype-catalog-sources.md](docs/research/prototype-catalog-sources.md) — 20 primary-source verified real `Fragrance`s across 20 `House`s (7 Filipino, 6 Middle Eastern, 7 Global; all 6 `Concentration`s and 4 PHP `Price Tier`s; 14 verified reference images + 6 intentional `typographic-fallback` cards; 6 verified `Inspired-By Link` pairs; 5 entries explicitly flagged `needsSpotCheck`), plus clearly labeled `isPrototypeSample: true` sample `Collector` `Shelf`s, `Review`s, and community vote scores.
- **Absences (do not fabricate):** The full Day-1 ~500–1,000 curated catalog (PRD §8 Q23), production rights-safe bottle cutouts in Cloudflare R2, real live user reviews, testimonials, and verified performance benchmarks do not exist yet. Prototype sample reviews/collectors must always stay labeled as prototype data.

## Product Principles

1. **Philippines-first realism over global defaults:** Model Filipino houses, Middle Eastern clones, `Decant`/`Sample` ownership, PHP `Price Tier` bands, and tropical `Wear Context` as primary structure, never afterthoughts.
2. **Trust over volume:** Keep the platform strictly non-ecommerce, verify hands-on context with automatic `Ownership Badge`s, enforce one editable `Review` per `Fragrance`, and keep `Rec Request` threads 100% human.
3. **Zero-dead-end onboarding with clean public data:** Allow instant `Pending` `Shelf Entry` creation for uncataloged scents without polluting public search before moderation.
4. **Grounded intelligence, never fabricated taste:** Keep deterministic `Shelf` insights instant and free; strictly ground `Copilot` recommendations in verified catalog IDs and real community reviews, bridging sparse matches back to human `Collector`s.
5. **Public-first, shareable mobile craft:** Every public `Shelf` and `Fragrance` page should load fast on PH mobile connections and share cleanly without requiring login to browse.

## Accessibility & Inclusion

- **Standard:** WCAG 2.1 AA baseline across all public and authenticated web surfaces.
- **Device & network reality:** Prioritize Philippine mobile browsers and lean data usage (fast initial loads, restrained image weight via R2, resilient fallbacks when bottle photography is unavailable).
