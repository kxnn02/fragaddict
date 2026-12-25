# FragAddict v1 — Product Requirements Document (PRD)

**Status:** Draft v1.0  
**Domain Vocabulary:** [GLOSSARY.md](../GLOSSARY.md)  
**Architecture Decisions:** [ADR-0001](./adr/0001-ph-first-catalog-and-tropical-context.md) · [ADR-0002](./adr/0002-non-ecommerce-boundary.md) · [ADR-0003](./adr/0003-moderated-catalog-with-instant-pending-entries.md) · [ADR-0004](./adr/0004-core-web-and-data-stack.md) · [ADR-0005](./adr/0005-hybrid-grounded-ai-copilot.md) · [ADR-0006](./adr/0006-ui-primitives-and-component-architecture.md)
**Visual Design System:** [DESIGN.md](../DESIGN.md)

---

## 1. Vision & Problem Statement

### The Problem
Filipino fragrance enthusiasts (**FragCom PH**) have no dedicated, trustworthy, non-commercial home for cataloging their collection, reading honest tropical-climate reviews, and getting personalized suggestions:

- **Global encyclopedias miss the Philippine shelf:** Fragrantica and Parfumo omit Filipino artisan and inspired-by **House**s, lag behind Middle Eastern clone releases, and rate performance using four-season Western tags (*Spring / Summer / Fall / Winter*) that do not reflect 34°C humid commutes or air-conditioned offices.
- **Existing platforms suffer from poor UX and low trust:** Fragrantica is cluttered with intrusive ads, early-2000s UI, and pre-release review bombing. TikTok discovery is heavily skewed by affiliate-driven hype.
- **Community advice is fragmented and unstructured:** Collectors post *"Rate my collection / what should I buy next?"* threads across `r/fragheadph` and Facebook groups with messy text-only replies that are hard to browse, compare, or save.
- **Generic AI recommenders fail fragrance enthusiasts:** Standard quizzes and chatbots match flat marketing note pyramids and default to the same five designer clichés without understanding real texture, humidity performance, or what a **Collector** already owns.

### The Vision
**FragAddict** is a Philippines-first, strictly non-ecommerce **Fragrance** catalog, **Shelf** showcase, and community + AI recommendation platform. It combines the clean social collection craft of Letterboxd/Literal with PH-native fragrance cataloging (global designer/niche, Middle Eastern clones, and local Filipino **House**s), tropical **Review** signals, human-only **Rec Request**s, and a catalog-grounded AI **Copilot**.

---

## 2. Target Audience & Wedge

### Primary Audience (v1 Launch)
- **Active PH Collectors (`r/fragheadph`, Facebook FragCom groups, #PerfumeTok PH):** Own a mix of `Full Bottle`s, `Decant`s, and `Sample`s across designer, Middle Eastern, and local Filipino **House**s. Want a high-craft public **Shelf** link to share, honest climate-relevant **Review**s, and grounded next-bottle suggestions.
- **Budget-Conscious / Everyday PH Explorers:** Research dupes, clones, and everyday scents (`EDP`, `EDT`, `Cologne`, `Perfume Oil`, `Body Mist`) before buying decants or full bottles elsewhere.

### Strategic Wedge (ADR-0001)
Win the Philippines first by offering what no global platform has:
1. First-class coverage of global, Middle Eastern, and Filipino **House**s (including explicit **Inspired-By Link**s).
2. Tropical **Wear Context** ratings instead of four-season ratings.
3. Native support for `Full Bottle`, `Decant`, and `Sample` **Bottle Format**s.
4. High-craft, editorial, shareable **Shelf** links built for mobile browsers.

---

## 3. Core Product Principles & Hard Boundaries

1. **Strict Non-Ecommerce Boundary (ADR-0002):** No shopping cart, no checkout, no seller listings, no peer-to-peer Buy/Sell/Swap marketplace. **Price Tier** bands and optional "Official House / Where to Sniff" links exist solely as discovery metadata.
2. **Public-First Discovery:** Browsing the catalog, **Fragrance** pages, **Review**s, public **Shelf** profiles, and **Rec Request**s requires **no login** (maximizing SEO and zero-friction sharing on Reddit, Facebook, and TikTok). Login is required only to create a **Shelf**, write **Review**s, post/reply to **Rec Request**s, vote, or run **Copilot**.
3. **High-Craft, Non-Generic UI:** FragAddict must feel bespoke and editorial—never like a generic SaaS template or an ad-cluttered forum. Single perfected signature theme in v1.
4. **Trust Over Volume:** Automatic **Ownership Badge**s on **Review**s, one editable **Review** per **Collector** per **Fragrance**, and 100% human-only **Rec Request**s.

---

## 4. Core Features & Functional Requirements (v1)

### 4.1 Fragrance Catalog & Encyclopedia
- **Dual-Loop Role:** Serves as both the structured backbone for **Shelf** / **Rec Request** / **Copilot** and as SEO-indexable **Fragrance** pages for search and link traffic.
- **Fragrance Entry Schema:**
  - **House** (with origin/tier classification: Global Designer, Global Niche, Middle Eastern, Filipino Artisan, Filipino Inspired-By, Mass-Market).
  - Name, **Concentration** (`Extrait`, `EDP`, `EDT`, `Cologne`, `Perfume Oil`, `Body Mist`), launch year (optional).
  - Olfactory profile: primary accords + notes (top, heart, base where applicable) + concise description.
  - Approximate PHP **Price Tier**: `₱` (< ₱1,000), `₱₱` (₱1,000–₱3,000), `₱₱₱` (₱3,000–₱8,000), `₱₱₱₱` (₱8,000+).
  - Optional non-commerce **"Official House / Where to Sniff"** reference link(s) or physical counter info.
  - Visual asset: curated bottle cutout stored in Cloudflare R2, or bespoke typographic fallback card when no approved image exists yet.
- **Clone & Similarity Modeling:**
  - **Inspired-By Link:** Explicit directed link from a clone/inspired **Fragrance** to its target original **Fragrance**, with community ratings on *Closeness* and *Performance vs. Original*.
  - **Similarity Vote:** Crowdsourced upvotable association between any two **Fragrance** entries that smell alike without being explicit clones.
- **Search & Filtering:** Typo-tolerant fuzzy search (`pg_trgm`) across **House**, **Fragrance** name, and aliases; filters for **Price Tier**, **Concentration**, **Wear Context**, **House** origin, and *Has Dupes / Is Dupe Of*.
- **Catalog Submission Flow (ADR-0003):**
  - Any signed-in **Collector** can submit a missing **Fragrance** (House, Name, Concentration, optional Inspired-By Link, notes, photo).
  - Immediately appears on the submitter's own **Shelf** marked `Pending` so onboarding never dead-ends.
  - Hidden from public search/catalog until approved—or merged cleanly into an existing canonical **Fragrance** (automatically repointing the submitter's **Shelf Entry**)—via the Admin Moderation Queue.

### 4.2 Collector Profile & Shelf Showcase
- **Public URL:** Clean shareable handle URL (`/@handle`) with dynamically generated Open Graph (`next/og`) **Shelf** preview cards for Reddit, Facebook, and TikTok sharing.
- **Fast 2-Tap Shelf Management:**
  - Add any **Fragrance** as a **Shelf Entry** with Status (`Owned`, `Wishlist`, `Tried`) and **Bottle Format** (`Full Bottle`, `Decant`, `Sample`).
  - Optional personal 1–5 rating and **private note** (visible only to the **Collector**; never exposed publicly or sent to LLMs).
- **Deterministic Shelf Insights (Instant & Free):**
  - Always-available SQL/TypeScript breakdown of a **Collector**'s `Owned` **Shelf**: dominant accords, **Wear Context** coverage/gaps, **Bottle Format** mix, and **House** breakdown.

### 4.3 Reviews & Tropical Context Signals
- **One Editable Review per Collector per Fragrance:** Allows a **Collector** to refine their **Review** over time (e.g., after wear-testing in different weather or bottle maceration) without spamming duplicates.
- **Compact PH-Native Review Form:**
  - Overall Rating (`1–5`).
  - **Wear Context** tags (multi-select): `Commute / Heat`, `Aircon / Office`, `Night Out / Date`, `Rainy / Cool`, `Casual / Everyday`.
  - Longevity pill (`<2h`, `2–4h`, `4–6h`, `6–8h`, `8h+`) & Projection pill (`Skin Scent`, `Moderate`, `Strong`, `Beast Mode`).
  - Optional written commentary.
- **Trust & Filtering:**
  - Automatic **Ownership Badge** (`Owned Full Bottle`, `Owned Decant`, `Tried`) derived from the reviewer's **Shelf Entry**.
  - Filter toggle on every **Fragrance** page for **"Owned / Tried only"** and by **Wear Context**.

### 4.4 Human-Only Rec Requests ("Ask FragCom")
- **Structured Posting:** A **Collector** creates a **Rec Request** with a title/prompt, optional structured filters (**Price Tier** budget, target **Wear Context**, preferred/avoided notes), and their **Shelf** automatically attached for context.
- **Catalog-Linked Replies:** Other **Collector**s reply with **1–3 tagged catalog Fragrances** plus a concise explanation of why each fits.
- **Community Actions:**
  - Replies are upvotable by **Collector**s.
  - The request author can mark a reply as **"Picked / Helpful"**.
  - Any viewer can **1-click add** a recommended **Fragrance** straight to their own `Wishlist`.
- **100% Human Guarantee (ADR-0005):** No automated AI bot replies appear inside **Rec Request** threads.

### 4.5 AI Copilot (Dedicated, Grounded Assistant)
- **Three Focused Tools (ADR-0005):**
  1. **Shelf Audit:** Combines deterministic **Shelf** gaps with catalog-grounded picks (*"You have 4 heavy sweet scents and 0 `Commute / Heat` picks—here are 3 options that fill the gap"*). Cached per **Collector** via `shelfHash` until their **Shelf** changes.
  2. **What to Wear Today:** Selects from the **Collector**'s *own* `Owned` **Shelf** based on chosen PH context/weather and explains why.
  3. **Vibe / Dupe Finder:** Natural-language catalog search (e.g., *"clean soapy skin scent for 35°C Manila commute under ₱1,500"*) grounded in Hybrid Search (Reciprocal Rank Fusion over `pgvector` + Postgres full-text) indexing both catalog olfactory profiles and aggregated community **Review**s.
- **Anti-Hallucination & Cost Guardrails:**
  - Strict Zod schema validation limiting all recommended items to verified `Fragrance` IDs returned by retrieval.
  - Sparse catalog matches transparently bridge the **Collector** to post a human **Rec Request** rather than inventing uncataloged perfumes.
  - Per-user daily quota (5 LLM calls/day on free tier) + hard monthly provider spend cap ($5–$10/mo).

### 4.6 Authentication & Moderation
- **Auth (Better Auth):** Google OAuth + Email live on Day 1, unique `@handle` chosen at onboarding; Facebook OAuth pre-wired to enable once Meta Business Verification & App Review complete (ADR-0004).
- **Moderation Queue (Admin):**
  - Approve, edit, reject, or **merge duplicate** `Catalog Submission`s.
  - Review and hide flagged spam/abusive **Review**s and **Rec Request**s submitted via a Report/Flag button.

---

## 5. Key User Flows & v1 Screen Map

### Mobile PWA Navigation Shell (4 Primary Tabs)
1. **Discover (`/`)** — Editorial discovery landing: instant search bar, quick tropical **Wear Context** / dupe entry points, featured community **Rec Request**s, trending/recently reviewed **Fragrance**s, and CTA to build your **Shelf**. Submitting search or filters transitions to `/catalog`.
2. **Recs (`/recs`, `/recs/[id]`)** — Human-only **Rec Request** feed filterable by **Wear Context** & **Price Tier**; detail page shows the requester's attached **Shelf** snapshot alongside catalog-linked human replies.
3. **Copilot (`/copilot`)** — Dedicated workspace housing `Shelf Audit`, `What to Wear Today`, and `Vibe / Dupe Finder` with transparent daily quota indicator.
4. **Shelf (`/shelf` → `/@[handle]`)** — Signed-in **Collector**'s personal **Shelf** (or sign-in prompt when logged out). Public shareable **Shelf** profiles live at `/@[handle]` with `Owned` / `Wishlist` / `Tried` tabs, **Bottle Format** filter, deterministic **Shelf** breakdown summary, recent **Review**s, and Share Card link.

### Additional Dedicated Routes (4)
5. **Catalog Search & Filters (`/catalog`)** — Typo-tolerant fuzzy search (`pg_trgm`) and filters for **Price Tier**, **Concentration**, **Wear Context**, **House** origin tier, and *Has Dupes / Is Dupe Of*.
6. **Fragrance Detail (`/fragrances/[slug]`)** — Hero specimen visual (or typographic fallback card), **House** & **Concentration** & **Price Tier**, olfactory profile, **Inspired-By Link** / Dupes comparison block, **Similarity Vote**s, aggregated **Wear Context** & performance bars, 2-tap **Add to Shelf**, and **Review** list with **Ownership Badge** filter.
7. **House Detail (`/houses/[slug]`)** — Dedicated **House** page showcasing a Filipino, Middle Eastern, or global **House**'s origin tier, full cataloged **Fragrance** lineup, and non-commerce "Official House / Where to Sniff" references.
8. **Auth & Onboarding (`/login`) & Admin Moderation (`/admin`)** — `/login` handles Google/Email (and future Facebook) OAuth redirects plus first-run `@handle` + add-3-scents onboarding; `/admin` is a role-gated queue for pending `Catalog Submission`s (approve/merge/reject) and flagged content.

### Lightweight Creation Sheets / Modals (Not Separate Routes)
- 2-tap **Add/Edit `Shelf Entry`** sheet
- Compact **Write/Edit `Review`** sheet
- **`Catalog Submission`** modal/sheet (instant `Pending` entry on submitter's **Shelf**)
- **Post `Rec Request`** modal/sheet

---

## 6. Technical Architecture Summary (ADR-0004 & ADR-0005)

- **Framework & UI Layer:** Next.js (App Router), TypeScript, Tailwind CSS v4, `next/og`, `@base-ui/react` + selective owned `shadcn/ui` (`--base base`), `@phosphor-icons/react`, CSS-first motion ([ADR-0006](./adr/0006-ui-primitives-and-component-architecture.md)).
- **Database & Search:** Neon Postgres + Drizzle ORM + `pg_trgm` (fuzzy search) + `pgvector` (768-dim embeddings, Hybrid RRF search).
- **Object Storage:** Cloudflare R2 (curated cutouts + moderated submission uploads).
- **Authentication:** Better Auth (Google + Email Day 1; Facebook post-Meta-verification).
- **AI Layer:** Vercel AI SDK + OpenAI `text-embedding-3-small` (768 dims) + paid-tier Claude Haiku or GPT-4.1-mini (model-agnostic, 1-line swap).

---

## 7. Explicit Out of Scope for v1

- Shopping cart, checkout, affiliate storefront, or Buy/Sell/Swap marketplace.
- Daily Scent-of-the-Day (SOTD) wear calendar and social activity feed *(planned for v1.5)*.
- Automated Taste-Twin similarity scoring across **Collector**s *(planned once user density supports it)*.
- Deep spreadsheet inventory fields (cost-per-wear, exact price paid, fill-level ml sliders, batch code decoders, maceration timers).
- Native iOS / Android apps *(installable mobile-first PWA shell in v1; offline service-worker caching deferred to post-v1)*.
- Dual Light/Dark theme toggle *(single perfected signature theme in v1)*.
- Unverified AI auto-replies inside human **Rec Request** threads.

---

## 8. Open Validation & Pre-Build Gates

Before engineering tickets begin, two intentionally open workstreams must be completed:

1. **Visual Direction & 3-Screen Prototype Validation (Q13a–Q13c) — *Resolved*:**
   - Grounded in primary-source visual research ([visual-references.md](./research/visual-references.md), [perfume-web-inspo.md](./research/perfume-web-inspo.md)) and a verified 20-`Fragrance` PH/Middle Eastern/global seed ([prototype-seed.json](../data/prototype-seed.json)).
   - Validated via clickable 3-screen browser prototype (`prototype/`) across **Discover**, **Fragrance Detail**, and **Collector Shelf** (Wall A, Tray B, Spotlight C).
   - Locked **Gallery Monochrome** ("The Gallery Plinth") as the single signature theme in [DESIGN.md](../DESIGN.md) and UI primitives in [ADR-0006](./adr/0006-ui-primitives-and-component-architecture.md).
2. **Day-1 Curated Catalog Validation (Q23):**
   - Validate the target ~500–1,000 PH-relevant starter **Fragrance** list directly against live TikTok PH, Shopee/TikTok Shop bestsellers, and `r/fragheadph` (treating earlier web-search trend summaries strictly as unverified hypotheses).
   - Prepare clean seed data (normalized names, **Concentration**, notes/accords, **Price Tier**, pre-wired **Inspired-By Link**s, and rights-safe bottle cutouts where available).

---

## 9. Launch Success Signals (Early MVP)

- **Onboarding Completion:** % of signed-up **Collector**s who add ≥ 3 **Shelf Entry** items in their first session.
- **Organic Sharing Loop:** Clicks/visits arriving via shared `/@handle` **Shelf** links and `/fragrances/[slug]` pages from Reddit, Facebook, and TikTok.
- **Catalog Fit:** Low rate of failed searches + healthy volume of approved `Catalog Submission`s for local/niche releases.
- **Community Quality:** Ratio of **Review**s carrying an `Owned` / `Tried` **Ownership Badge** and % of **Rec Request**s receiving ≥ 2 catalog-linked human replies.
- **Unit Economics:** Hosting + AI **Copilot** spend staying within the lean MVP budget (< $10/mo during early growth).
