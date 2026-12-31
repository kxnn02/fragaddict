# FragAddict — $0/Month AI Copilot Models (LLM + 768-Dim Embeddings)

**Decision context:** FragAddict's AI Copilot ([ADR-0005](../adr/0005-hybrid-grounded-ai-copilot.md), [`src/lib/ai/copilot-model.ts`](../../src/lib/ai/copilot-model.ts)) runs on:
- **SDK:** Vercel AI SDK `ai@7.1.22` (currently `@ai-sdk/anthropic`, `@ai-sdk/openai`), strict Zod grounding validation (`fragranceId` allow-list), 5 queries/user/day (Manila midnight reset), `Shelf`-hash caching, and **no private `Shelf Entry` notes ever sent to external LLMs** (Contract #4).
- **Vector store:** Neon Postgres 18 `pgvector` with fixed `vector(768)` column (`fragrance_embeddings` in [`src/db/schema.ts`](../../src/db/schema.ts)).
- **Catalog volume:** ~1,041 published fragrances (~150–250 tokens per `buildFragranceSearchDocument()`, ~160k–260k tokens for a full catalog embed) + live query embeddings.
- **Hard budget constraint:** **$0 upfront / no credit card required** for initial release, with an env-var flip upgrade path to Anthropic/OpenAI later.

---

## 1. Free-Tier LLM Generation Comparison ($0 / No-Card Audit)

| Provider ($0 Tier) | Card Required? | Current Free Models | Free Rate Limits (RPM / RPD / TPM / TPD) | Structured JSON / Zod Reliability | Data Privacy (Free Tier) | Verdict for FragAddict |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Google AI Studio (`@ai-sdk/google`)** | **No** | `gemini-2.5-flash-lite`, `gemini-2.5-flash` | **Flash-Lite:** 15–30 RPM / 1,500 RPD / 1M TPM<br>**Flash:** 10 RPM / 250–500 RPD / 250K TPM | **High** — native `responseSchema` & Vercel AI SDK `Output.object()` | **Caveat:** Unpaid tier prompts/outputs may be human-reviewed and used to train Google models | **Recommended primary** (highest RPD & TPM headroom) |
| **Groq (`@ai-sdk/groq`)** | **No** | `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b`<br>*(Llama 3.3 70B & Llama 4 Scout retired from Free tier)* | **10 RPM / 100 RPD / 8,000 TPM / 200,000 TPD** (org-wide) | **Good** — JSON mode & strict schema supported, but retries risk 8K TPM cap | **Strong** — no training on customer data; zero default retention | **Best privacy fallback**, but tight 100 RPD & 8K TPM caps |
| **Cloudflare Workers AI** (founder already has account) | **No** | Small Llama 3.2 (1B/3B), Qwen, Gemma variants *(frontier models require Paid plan)* | **10,000 Neurons/day** shared across account (resets 00:00 UTC); 300 RPM standard | **Moderate** — JSON mode supported, but 1B–3B models have weaker nuance | **Strong** — Zero Data Retention, no model training | Better reserved for **embeddings** than primary LLM |
| **OpenRouter (`:free`)** | **No** | Rotating `:free` models & `openrouter/free` router | **20 RPM / 50 RPD** unfunded *(1,000 RPD requires $10 credit purchase)* | **Variable** — upstream providers rotate; failed calls count toward 50 RPD | **Variable** — depends on upstream free host | **Too low RPD (50/day)** and unstable for production |
| **Mistral API** | **Yes** | Free tier no longer includes API access (returns `HTTP 402` until card + prepaid credits added) | N/A at $0 | N/A | N/A | **Disqualified** (requires card) |
| **Cerebras** | **Yes** | `gpt-oss-120b`, `qwen-3.8-27b` | One-time **$5 credit expiring in 30 days** (requires card to unlock) | N/A | N/A | **Disqualified** (requires card + 30-day expiry) |
| **GitHub Models** | N/A | **Service retired** (shut down July 30, 2026) | N/A | N/A | N/A | **Disqualified** (retired) |

**Primary sources (LLM):**
- Google Gemini API Rate Limits & Unpaid Services Terms: [ai.google.dev/gemini-api/docs/rate-limits](https://ai.google.dev/gemini-api/docs/rate-limits), [ai.google.dev/gemini-api/terms](https://ai.google.dev/gemini-api/terms), [ai.google.dev/gemini-api/docs/structured-output](https://ai.google.dev/gemini-api/docs/structured-output)
- Vercel AI SDK Google Provider: [ai-sdk.dev/providers/ai-sdk-providers/google-generative-ai](https://ai-sdk.dev/providers/ai-sdk-providers/google-generative-ai)
- Groq Rate Limits, Models & Data Privacy: [console.groq.com/docs/rate-limits](https://console.groq.com/docs/rate-limits), [console.groq.com/docs/models](https://console.groq.com/docs/models), [console.groq.com/docs/legal/customer-data](https://console.groq.com/docs/legal/customer-data)
- Cloudflare Workers AI Pricing, Limits & Privacy: [developers.cloudflare.com/workers-ai/platform/pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), [developers.cloudflare.com/workers-ai/platform/limits](https://developers.cloudflare.com/workers-ai/platform/limits/), [developers.cloudflare.com/workers-ai/privacy](https://developers.cloudflare.com/workers-ai/privacy/)
- OpenRouter Rate Limits: [openrouter.ai/docs/api-reference/limits](https://openrouter.ai/docs/api-reference/limits)
- Mistral Billing/Limits: [docs.mistral.ai/deployment/laplateforme/tier](https://docs.mistral.ai/deployment/laplateforme/tier/)
- Cerebras Free Trial & Limits: [inference-docs.cerebras.ai/support/rate-limits](https://inference-docs.cerebras.ai/support/rate-limits)
- GitHub Models Retirement: [docs.github.com/en/github-models](https://docs.github.com/en/github-models)

---

## 2. Free-Tier 768-Dim Embeddings Comparison

Must output **exactly 768 dimensions** to fit `fragrance_embeddings.embedding vector(768)` without schema migration, and must embed **~1,041 catalog documents** (~200k tokens) + live user queries.

| Provider ($0 Tier) | Model & 768-Dim Support | Card Required? | Free Limits | Can Embed 1,041 Fragrances in 1 Seed Run? | Notes & Gotchas |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Google AI Studio (`@ai-sdk/google`)** | `gemini-embedding-001` with `outputDimensionality: 768` (MRL)<br>*(Note: `text-embedding-004` is deprecated/shut down -> 404)* | **No** | **100 RPM / 30,000 TPM / 1,000 RPD** | **Yes, ONLY if batched (`embedMany`)** — 1,041 single calls exceed 1,000 RPD! Batching 50–100 texts/call uses **11–21 requests** (~7–9 min throttled for 30K TPM). | Supports `taskType: 'RETRIEVAL_DOCUMENT'` vs `'RETRIEVAL_QUERY'` and 2,048-token inputs (no truncation on long review summaries). |
| **Cloudflare Workers AI** (REST `/ai/v1/embeddings`) | `@cf/baai/bge-base-en-v1.5` (**native 768-dim**)<br>*(also newer `embeddinggemma` variants; check active `@cf/` catalog)* | **No** (founder already has account) | **10,000 Neurons/day** (~6,058 Neurons / 1M input tokens); ~300 RPM | **Yes — trivially!** ~200k tokens ≈ **1,212 Neurons** (~12% of daily free tier) in seconds. | OpenAI-compatible `/ai/v1/embeddings` works with existing `@ai-sdk/openai`! **Caveat:** 512-token max input per doc (truncate long review excerpts cleanly); prefer `cls` pooling consistently. |
| **Jina AI** | `jina-embeddings-v2-base-en` (native 768-dim, 8K context) / MRL models | **No** | **10M free tokens one-time** (non-commercial), 100 RPM / 100K TPM | Yes (~2% of 10M pool) | One-time token pool (not recurring daily free tier); non-commercial only. |
| **Cohere Trial** | `embed-v4.0` supports 256/512/1024/1536 (**no 768-dim** on v4) | **No** | 1,000 calls/month (eval only) | No (wrong dims on v4; monthly cap too low) | **Disqualified** for 768-dim production use. |
| **Mistral / Hugging Face** | `mistral-embed` is 1024-dim + paid; HF Inference Providers removed free tier | **Yes** | $0 API tier removed | No | **Disqualified**. |

**Primary sources (Embeddings):**
- Google Gemini Embeddings & MRL `outputDimensionality`: [ai.google.dev/gemini-api/docs/embeddings](https://ai.google.dev/gemini-api/docs/embeddings), [ai.google.dev/gemini-api/docs/deprecations](https://ai.google.dev/gemini-api/docs/deprecations)
- Vercel AI SDK `embedMany` + Google provider options: [ai-sdk.dev/docs/ai-sdk-core/embeddings](https://ai-sdk.dev/docs/ai-sdk-core/embeddings)
- Cloudflare Workers AI `bge-base-en-v1.5` & OpenAI-compatible endpoint: [developers.cloudflare.com/workers-ai/models/bge-base-en-v1.5](https://developers.cloudflare.com/workers-ai/models/bge-base-en-v1.5/), [developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/)
- Jina AI Embeddings: [jina.ai/embeddings](https://jina.ai/embeddings/)
- Cohere Embed v4: [docs.cohere.com/docs/models#embed](https://docs.cohere.com/docs/models#embed)
- Hugging Face Inference Providers: [huggingface.co/docs/inference-providers](https://huggingface.co/docs/inference-providers/index)

---

## 3. Architecture Recommendation: Top Zero-Cost Combos

### Combo 1 (Recommended Default): **Single-Key Google AI Studio (`@ai-sdk/google`)**
- **LLM:** `gemini-2.5-flash-lite` (default for 1,500 RPD = **300 full-quota users/day**) or `gemini-2.5-flash` (higher reasoning quality, 250–500 RPD = **50–100 full-quota users/day**).
- **Embeddings:** `gemini-embedding-001` (`outputDimensionality: 768`, `RETRIEVAL_DOCUMENT` for catalog sync, `RETRIEVAL_QUERY` for search).
- **Why it wins:**
  1. **One API key** (`GOOGLE_GENERATIVE_AI_API_KEY`), zero credit card, first-party `@ai-sdk/google` support in Vercel AI SDK v7.
  2. **Highest free daily LLM quota** by far (15x Groq's RPD, 30x OpenRouter's RPD).
  3. **2,048-token embedding window** handles `buildFragranceSearchDocument()` with 6 review excerpts without truncation.
  4. **Zero-friction paid upgrade:** Attaching a Google Cloud billing account to the same project immediately switches to Paid Services terms (**no model training**) and lifts rate limits without changing a line of code—or flip `COPILOT_AI_PROVIDER=anthropic` later.
- **Privacy note:** Because Google's Unpaid Services terms allow training/human review on free-tier requests, keep Contract #4 enforced (zero `privateNote` or PII sent) and note in Copilot UI/privacy policy that free-tier prompts are processed by Google AI.

### Combo 2 (Best Hybrid with Existing Cloudflare Account): **Google AI Studio (LLM) + Cloudflare Workers AI (`@cf/baai/bge-base-en-v1.5` Embeddings)**
- **LLM:** `gemini-2.5-flash-lite` / `gemini-2.5-flash` (`@ai-sdk/google`).
- **Embeddings:** `@cf/baai/bge-base-en-v1.5` via Cloudflare's OpenAI-compatible `/ai/v1/embeddings` endpoint using the **already-installed `@ai-sdk/openai`** package (`createOpenAI({ baseURL, apiKey })`).
- **Why consider it:** Full 1,041-fragrance re-indexing takes **seconds** (~1,212 of 10,000 free Neurons, no 30K TPM wait), uses your existing Cloudflare account, and keeps catalog embeddings under Cloudflare's Zero Data Retention policy. Requires truncating `searchDocument` to ≤ 512 tokens (~1,800 chars).

### Combo 3 (Strict Zero-Training $0): **Groq Free (`openai/gpt-oss-120b` / `qwen/qwen3.8-27b`) + Cloudflare Workers AI (`@cf/baai/bge-base-en-v1.5`)**
- Both providers guarantee **no model training and zero default retention** on $0 tiers, with no credit card.
- **Limitation:** Groq's 100 RPD (~20 full-quota users/day) and **8,000 TPM** cap are tight for Copilot prompts (~1.5k–2.5k input tokens/call), making this viable only for very early closed-beta traffic.

---

## 4. Exact Code Changes for Clean Provider Switching

To support Google AI Studio (and optionally Cloudflare Workers AI embeddings) alongside existing Anthropic/OpenAI via env vars:

1. **Install `@ai-sdk/google`** (`npm i @ai-sdk/google` matching `ai@7.x`).
2. **[`src/lib/ai/copilot-model.ts`](../../src/lib/ai/copilot-model.ts):**
   - **LLM resolver (`resolveLiveLanguageModel()`):** Support `COPILOT_AI_PROVIDER=google | anthropic | openai` (with auto-fallback checking `GOOGLE_GENERATIVE_AI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`). Default Google model: `process.env.COPILOT_GOOGLE_MODEL || 'gemini-2.5-flash-lite'` (or `'gemini-2.5-flash'`).
   - **Embedding resolver (`embedCopilotText()` + new `embedCopilotTexts()` using `embedMany()`):** Support `COPILOT_EMBEDDING_PROVIDER=google | cloudflare | openai` (and update `shouldUseDeterministicEmbedder()` so it checks the configured embedding provider's key instead of only `OPENAI_API_KEY`!).
     - For `google`: `google.embedding('gemini-embedding-001')` with `providerOptions: { google: { outputDimensionality: COPILOT_EMBEDDING_DIMENSIONS, taskType } }` (`RETRIEVAL_DOCUMENT` for sync, `RETRIEVAL_QUERY` for queries).
     - For `cloudflare`: `createOpenAI({ baseURL: \`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1\`, apiKey }).embedding('@cf/baai/bge-base-en-v1.5')`.
   - **Optional hardening:** Keep `generateText()` + `extractJsonObject()` + strict Zod allow-list validation (uniform with `MockLanguageModelV3`), or adopt `Output.object()` for live providers while preserving the post-parse allow-list check.
3. **[`src/db/queries/copilot.ts`](../../src/db/queries/copilot.ts):**
   - **Batch `syncPublishedFragranceEmbeddings()`:** Replace the per-row `await embedCopilotText(searchDocument)` loop with chunked `embedCopilotTexts()` (`embedMany`, batch size 50–100, with optional inter-batch pacing for Google's 30K TPM free limit) so 1,041 fragrances use **11–21 requests** instead of 1,041.
   - **Model-scoped `contentHash`:** Include the active embedding model ID in `hashSearchDocument(`${embeddingModelKey}:${searchDocument}`)` so flipping `COPILOT_EMBEDDING_PROVIDER` (e.g., `google` -> `openai` later) automatically invalidates and re-embeds all rows cleanly without mixing incompatible vector spaces in `pgvector`.
4. **[`AGENTS.md`](../../AGENTS.md) & [`.env.example`](../../.env.example):**
   - Document `COPILOT_AI_PROVIDER`, `COPILOT_EMBEDDING_PROVIDER`, `GOOGLE_GENERATIVE_AI_API_KEY`, `COPILOT_GOOGLE_MODEL` (and optional `CLOUDFLARE_AI_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`).
