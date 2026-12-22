# Hybrid grounded AI Copilot architecture

FragAddict's `Copilot` splits deterministic wardrobe analytics (accord distribution, `Wear Context` gaps, `Bottle Format` counts calculated directly in SQL/TypeScript) from LLM reasoning (`Shelf Audit` picks, `What to Wear Today`, and `Vibe / Dupe Finder`). LLM calls run through the **Vercel AI SDK** (model-agnostic; defaulting to **OpenAI `text-embedding-3-small`** at 768 dimensions in `pgvector` plus **Claude Haiku** or **GPT-4.1-mini** on a paid tier with a hard monthly spend cap, `Shelf`-hash caching, and a 5/day free user quota).

## Considered Options

- **Catalog-notes-only retrieval**: Simpler than re-embedding reviews, but prone to the classic fragrance recommender failure where marketing note pyramids do not reflect real texture or tropical-heat performance.
- **Unconstrained LLM suggestions (allowing uncataloged fragrances)**: Higher perceived breadth on a small starter catalog, but invites hallucinated bottles and dead links instead of driving community engagement.
- **AI auto-replies inside `Rec Request` threads**: Reduces wait time on unanswered posts, but crowds out real collectors and erodes human community feel.

## Consequences

- Retrieval uses Postgres Hybrid Search (Reciprocal Rank Fusion over `pgvector` + full-text search) indexing both catalog profiles and aggregated community `Review`s, so Copilot quality improves organically as `Collector`s review how scents perform in PH heat.
- Outputs are strictly constrained via Zod schemas to verified `Fragrance` IDs returned by retrieval; when catalog matches are sparse, `Copilot` transparently bridges the user to post a human `Rec Request`.
- Private `Shelf Entry` notes are never sent to external LLM providers.
