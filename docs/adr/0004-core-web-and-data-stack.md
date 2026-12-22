# Core web, data, storage, and auth stack

FragAddict is built as a single-repo full-stack web application using **Next.js (App Router)**, **TypeScript**, and **Tailwind CSS**, backed by **Neon Postgres** (with **Drizzle ORM**, `pg_trgm`, and `pgvector`), **Cloudflare R2** for bottle/submission imagery, and **Better Auth** for authentication.

## Considered Options

- **TanStack Start / SvelteKit**: Lower Vercel lock-in, but lack Next.js's built-in `next/og` dynamic Open Graph card pipeline (critical for sharing `Shelf` links on Reddit, Facebook, and TikTok) and have smaller UI ecosystems for high-craft frontend work.
- **Supabase all-in-one**: Bundles auth and storage, but its free tier caps Postgres at 500 MB (tight for `pg_trgm` + `pgvector`), hard-pauses after 7 days of inactivity, lacks DB branching, and caps storage at 1 GB vs. Cloudflare R2's 10 GB with $0 egress.
- **Separate search engine (Meilisearch / Algolia)**: Unnecessary cost and sync complexity for a curated starter catalog of ~500–1,000 fragrances when Postgres `pg_trgm` + `pgvector` covers both fuzzy and semantic search.

## Consequences

- Authentication launches with **Google OAuth + Email** on Day 1 via Better Auth, with **Facebook OAuth** pre-wired to enable once Meta Business Verification (DTI/SEC registration) and App Review are completed, avoiding launch delays.
- All bottle imagery is stored in Cloudflare R2 and referenced by URL in Postgres rather than hotlinking external fragrance databases.
