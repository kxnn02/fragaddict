# Best 100% Free ($0.00, Zero Deposit) LLM + 768-Dim Embedding Stack for FragAddict

**Date:** December 31, 2026  
**Scope:** Primary-source verification of $0.00 upfront (no credit card / no $5 prepay / no surprise overage) LLM + 768-dim embedding stacks for FragAddict's initial release.  
**Workload Baseline:**
- **LLM (`src/lib/ai/copilot-model.ts`):** Vercel AI SDK (`ai` `^7.1.22`, `@ai-sdk/openai` `^4.0.145`). Currently calls `generateText()` with JSON prompt instructions + `extractJsonObject()` + strict Zod `safeParse()` (supports upgrading to `response_format: json_schema` / `Output.object()`). Estimate: **~1,500 input tokens + ~500 output tokens (~2,000 total tokens) per Copilot request**; 5 requests/collector/day Manila quota.
- **Embeddings (`src/db/queries/copilot.ts`):** `vector(768)` in Neon `pgvector`. One-time catalog backfill for **~1,041 fragrances (~200,000 tokens total)** + live user query embeddings (**~10–30 tokens/query**).

---

## Executive Recommendation

**Winner (Best Overall 100% $0.00 Stack): All-Cloudflare Workers AI**
- **LLM:** `@cf/google/gemma-4-26b-a4b-it` (**~366 Copilot requests/day** inside 10,000 free Neurons/day; 256K context; Zero Data Retention; OpenAI-compatible `/ai/v1/chat/completions`).  
  *(Alternative if you want strictly non-thinking/low-reasoning token predictability: `@cf/openai/gpt-oss-20b` at **~244 requests/day** with `reasoning: low`, or `@cf/zai-org/glm-4.7-flash` at **~378 requests/day**.)*
- **768-Dim Embeddings:** `@cf/baai/bge-base-en-v1.5` (native 768-dim, OpenAI-compatible `/ai/v1/embeddings`, **1,212 Neurons one-time backfill** + **~12–64 Neurons/day**), **OR** `@cf/google/embeddinggemma-2` (native 768-dim, 8,192-token context, native REST `/ai/run/`, **31 Neurons one-time backfill** + **~1.6 Neurons/day**).
- **Why it wins:** Founder already has a Cloudflare account (R2 enabled), **zero new accounts**, **zero new npm dependencies** (uses already-installed `@ai-sdk/openai` via `baseURL`), **Zero Data Retention**, and **hard-capped at 10,000 Neurons/day** on Workers Free ($0.00 overage — enabling R2 does **not** activate Workers Paid).

**Runner-Up (Highest Reasoning & Strict `json_schema` Reliability): Groq Free (`openai/gpt-oss-120b` → `openai/gpt-oss-20b`) + Cloudflare Workers AI Embeddings**
- **Capacity:** **100 Copilot requests/day** per model (**200 req/day** with automatic `120b → 20b` fallback) at $0.00, with **guaranteed constrained-decoding `json_schema` (`strict: true`)**, while Cloudflare's 10,000 free Neurons/day cover 768-dim embeddings (and optional LLM overflow).
- **Critical late-2026 update:** Groq **retired** `llama-3.3-70b-versatile` and `llama-3.1-8b-instant` on **August 16, 2026**, and `qwen/qwen3-32b` on **July 17, 2026**. Only `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, and `qwen/qwen3.8-27b` remain on Groq Free.

---

## 1. Cloudflare Workers AI (10,000 Free Neurons/Day)

### 1.1 Hard Cap & Billing Safety (R2 Card vs. Workers Free)
- **Daily Free Allocation:** Both **Workers Free** and **Workers Paid** include **10,000 Neurons per day** at no charge, resetting daily at **00:00 UTC**.  
  *Source:* [Cloudflare Workers AI Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) (updated 2026-12-23).
- **Hard Stop on Workers Free ($0.00 Overage):** Cloudflare's pricing doc explicitly states:
  > *"All limits reset daily at 00:00 UTC. If you exceed any one of the above limits, further operations will fail with an error."*  
  > *"To use more than 10,000 Neurons per day, you need to sign up for the Workers Paid plan."*  
  On **Workers Free**, the pricing table lists overage as `N/A - Upgrade to Workers Paid`. Exceeding 10,000 Neurons/day **fails closed with an error** and incurs **$0.00** in charges.
- **Does adding a card for R2 auto-enable Workers AI billing? NO.**
  - Cloudflare R2 is an **independent account-level subscription** billed strictly on its own storage and Class A/B operations (free tier: 10 GB-month storage, 1M Class A ops, 10M Class B ops, $0 egress).  
    *Source:* [Cloudflare R2 Pricing](https://developers.cloudflare.com/r2/pricing/) (`"applies regardless of your Workers plan"`).
  - Workers Paid is a **separate $5/month subscription** (`Workers Paid plan`) that you must explicitly opt into.  
    *Source:* [Cloudflare Workers Pricing](https://developers.cloudflare.com/workers/platform/pricing/).
  - **Verification step for the founder:** In Cloudflare Dashboard → **Workers & Pages → Plans**, confirm the account is on **Workers Free** (not Workers Paid). As long as Workers Free is active, Workers AI cannot bill overages even with a payment method on file for R2.
- **Paid-Only Models to Avoid on Free:** Cloudflare's pricing doc explicitly excludes frontier models (`@cf/moonshotai/kimi-k2.6`, `kimi-k2.7-code`, `@cf/zai-org/glm-5.2`, `glm-5.3`, `glm-5.3-flash`, `@cf/deepseek-ai/deepseek-v4-*`, `@cf/thinkingmachines/inkling-2-small`) from Workers Free — these require Workers Paid or prepaid AI Gateway credits. All models in the table below are **Workers Free eligible**.
- **Rate Limits:** Text Generation = **300 RPM**; Text Embeddings = **3,000 RPM** (1,500 RPM for `bge-large-en-v1.5`).  
  *Source:* [Cloudflare Workers AI Limits](https://developers.cloudflare.com/workers-ai/platform/limits/).
- **Privacy:** All active models below carry **Zero Data Retention** (`Zero data retention: Yes`).

### 1.2 Exact Published Neuron Rates & FragAddict Copilot Capacity
*Formula:* Assuming **1,500 input tokens (`0.0015M`) + 500 output tokens (`0.0005M`)** per Copilot request:  
`Neurons/req = (0.0015 × Input Neurons/M) + (0.0005 × Output Neurons/M)`  
`Requests/day = floor(10,000 / Neurons/req)`

| Model ID | Active in Dec 2026 Catalog? | Neurons / 1M Input | Neurons / 1M Output | Neurons / Req (1.5k in / 500 out) | Max Copilot Req / Day (10k Free) | Max Active Collectors / Day (5 req/day) | Notes |
| --- | :---: | ---: | ---: | ---: | ---: | ---: | --- |
| `@cf/zai-org/glm-4.7-flash` | **Yes** | 5,500 | 36,400 | **26.45** | **378** | **75** | 131K ctx, Function calling, Reasoning, ZDR |
| `@cf/google/gemma-4-26b-a4b-it` | **Yes** | 9,091 | 27,273 | **27.27** | **366** | **73** | 256K ctx, OpenAI-compat, Function calling, Reasoning, ZDR |
| `@cf/openai/gpt-oss-20b` | **Yes** | 18,182 | 27,273 | **40.91** | **244** | **48** | 128K ctx, Reasoning (`low\|medium\|high`), Function calling, ZDR |
| `@cf/openai/gpt-oss-120b` | **Yes** | 31,818 | 68,182 | **81.82** | **122** | **24** | High reasoning, ZDR |
| `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | **Yes** | 26,668 | 204,805 | **142.40** | **70** | **14** | 24K ctx, Function calling, ZDR (output-heavy cost) |
| `@cf/qwen/qwen3.8-27b` | **Yes** | 40,909 | 290,909 | **206.82** | **48** | **9** | Vision + agentic, expensive output Neurons |
| `@cf/meta/llama-3.1-8b-instruct-fp8-fast` | *Legacy*<sup>1</sup> | 4,119 | 34,868 | **23.61** | **423** | **84** | Still in pricing table, but removed from active `llms.txt` index |
| `@cf/qwen/qwen3-30b-a3b-fp8` | *Legacy*<sup>1</sup> | 4,625 | 30,475 | **22.18** | **450** | **90** | Still in pricing table, but removed from active `llms.txt` index |
| `@cf/google/gemma-3-12b-it` | *Legacy*<sup>1</sup> | 31,371 | 50,560 | **72.34** | **138** | **27** | Superseded by `@cf/google/gemma-4-26b-a4b-it` |

<sup>1</sup> *Source verification:* Pricing rows appear in [Cloudflare Workers AI Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) (2026-12-23), but their individual model pages return HTTP 404 and they are absent from [Cloudflare Workers AI Model Index (`llms.txt`)](https://developers.cloudflare.com/workers-ai/llms.txt). Do **not** build a new launch on retired/legacy model IDs.

> **Reasoning-token caveat:** `@cf/google/gemma-4-26b-a4b-it`, `@cf/zai-org/glm-4.7-flash`, and `@cf/openai/gpt-oss-20b` are reasoning-capable models. Reasoning tokens count as output tokens. For `gpt-oss-20b`, pass `reasoning: { effort: "low" }` (or set a `max_tokens` ceiling) so reasoning tokens don't double output Neuron burn; even if reasoning adds +500 output tokens (1,000 total out), `gemma-4-26b-a4b-it` still delivers **~244 req/day** (`40.91 Neurons/req`).

### 1.3 Cloudflare 768-Dim Embeddings Math (1,041 Fragrances + Daily Queries)

| Embedding Model | Output Dims | Max Input Tokens | Neurons / 1M Input | Cost for 1,041 Fragrances (~200k tokens, one-time) | Cost for 100 Queries/Day (~2k tokens/day) | Cost for 350 Queries/Day (~10.5k tokens/day) | OpenAI `/v1/embeddings` Compatible? |
| --- | :---: | ---: | ---: | ---: | ---: | ---: | :---: |
| `@cf/baai/bge-base-en-v1.5` | **768** | 512 | **6,058** ($0.067/M) | **1,212 Neurons** (12.1% of 1 day) | **12.1 Neurons/day** (0.12%) | **63.6 Neurons/day** (0.64%) | **Yes** |
| `@cf/google/embeddinggemma-2` | **768** | 8,192 | **154** ($0.0017/M) | **31 Neurons** (0.31% of 1 day) | **0.31 Neurons/day** (0.003%) | **1.62 Neurons/day** (0.016%) | Native REST `/ai/run/`<sup>2</sup> |

*Sources:* [bge-base-en-v1.5 Docs](https://developers.cloudflare.com/workers-ai/models/bge-base-en-v1.5/), [embeddinggemma-2 Docs](https://developers.cloudflare.com/workers-ai/models/embeddinggemma-2/), [OpenAI Compatible Endpoints](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/).  
<sup>2</sup> `@cf/google/embeddinggemma-2` is **39× cheaper in Neurons**, has a **16× larger context window** (8,192 vs 512 tokens, so long fragrance descriptions + community review excerpts never truncate), and supports task-prefixed retrieval (`"task: search result | query: ..."`), using a simple `fetch()` to `https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/ai/run/@cf/google/embeddinggemma-2`. Meanwhile `@cf/baai/bge-base-en-v1.5` drops straight into `@ai-sdk/openai`'s `createOpenAI({ baseURL }).embedding('@cf/baai/bge-base-en-v1.5')`.

---

## 2. Groq Free Tier (No Credit Card, $0.00)

### 2.1 Major 2026 Model Deprecations
Per [Groq Model Deprecations](https://console.groq.com/docs/deprecations), the older Llama and Qwen3 models commonly cited in 2025 guides have been **shut down**:
- `llama-3.1-8b-instant` — **Shut down 2026-08-16** (replaced by `openai/gpt-oss-20b`).
- `llama-3.3-70b-versatile` — **Shut down 2026-08-16** (replaced by `openai/gpt-oss-120b` or Qwen 3.x).
- `qwen/qwen3-32b` — **Shut down 2026-07-17** (replaced by `openai/gpt-oss-120b`).

### 2.2 Currently Active Groq Free Plan Models & Rate Limits
Per [Groq Rate Limits](https://console.groq.com/docs/rate-limits) and [Groq Structured Outputs](https://console.groq.com/docs/structured-outputs):

| Model ID | RPM | RPD | TPM | TPD | `json_schema` (`strict: true`) | `json_object` | FragAddict Capacity (~2,000 tok/req) |
| --- | ---: | ---: | ---: | ---: | :---: | :---: | --- |
| `openai/gpt-oss-120b` | 10 | **100** | 8,000 | **200,000** | **Yes (Guaranteed)** | Yes | **100 req/day** (max 4 req/min via TPM) |
| `openai/gpt-oss-20b` | 10 | **100** | 8,000 | **200,000** | **Yes (Guaranteed)** | Yes | **100 req/day** (max 4 req/min via TPM) |
| `qwen/qwen3.8-27b` | 10 | **100** | 8,000 | **200,000** | Best-effort (`strict: false`) | Yes | **100 req/day** (max 4 req/min via TPM) |

*Note:* Non-LLM models also on Free tier: `whisper-large-v3`, `whisper-large-v3-turbo`, `canopylabs/orpheus-*`, `meta-llama/llama-prompt-guard-2-*`, `openai/gpt-oss-safeguard-20b`. Groq does **not** host an embedding model.

### 2.3 FragAddict Capacity & Billing Safety on Groq Free
- **Per-model capacity:** At ~1,500 input + ~500 output = **2,000 tokens/req**, both RPD (`100`) and TPD (`200,000 / 2,000 = 100`) align at **100 Copilot requests/day** (= **20 active collectors/day** hitting the 5/day limit).
- **TPM bottleneck:** `8,000 TPM / 2,000 tokens` = **4 concurrent requests/minute** (tighter than the 10 RPM cap).
- **Multi-model fallback trick:** Because Groq enforces rate limits per model, configuring `openai/gpt-oss-120b` → fallback `openai/gpt-oss-20b` on HTTP 429 yields **200 Copilot requests/day** (40 active collectors/day) with 100% strict `json_schema` compliance.
- **Zero billing risk:** Free tier requires **no credit card** and hard-throttles with HTTP `429` when limits are reached.

---

## 3. Google AI Studio Free Tier Check — Why Did the Founder See a "$5 Recharge" Prompt?

Per official primary docs ([Gemini API Billing](https://ai.google.dev/gemini-api/docs/billing), [Gemini API Pricing](https://ai.google.dev/gemini-api/docs/pricing), [Available Regions](https://ai.google.dev/gemini-api/docs/available-regions), [Project Verification](https://ai.google.dev/gemini-api/docs/verification)):

1. **The Free Tier STILL EXISTS at $0.00 (no credit card), and the Philippines IS officially supported.**
   - Free-tier eligible models currently include: `Gemini 3.8 Flash`, `Gemini 3.5 Flash-Lite`, `Gemini 3.1 Flash-Lite`, `Gemini 2.5 Flash-Lite`, `Gemini Embedding 2`, `Gemini Embedding`, `Gemma 4`, `Gemini Helium`, and `Gemini Hydrogen`.
2. **Why the "$5 recharge" prompt appeared:** Google AI Studio moved Paid Tier onboarding to **Prepay billing**, where upgrading to **Tier 1** requires a **minimum $5 USD prepay credit purchase**. A founder hits this prompt in three exact scenarios:
   - **Clicked "Set up billing" / Tier 1 upgrade** in AI Studio (which immediately prompts the $5 minimum Prepay purchase).
   - **Selected a Paid-only model** (e.g., `Gemini 3.1 Pro Preview`, `Gemini Carbon`, `Gemini Neon`, or Nano Banana 2/3 image models — all marked `Not available` on the Free Tier).
   - **Hit Project Verification (`403 FREE_TIER_VERIFICATION_REQUIRED`):** Google now requires mobile QR-code verification for additional projects or projects created outside AI Studio; the error message explicitly offers two choices: verify at `aistudio.google.com/verify` **OR** *"set up billing at `aistudio.google.com/billing` to use the paid tier instead"* — which leads directly to the $5 prepay prompt.
3. **Why Google AI Studio Free Tier is still NOT recommended over Cloudflare/Groq for FragAddict:**
   - **Privacy trade-off:** Google explicitly states that Free Tier prompts and responses **may be reviewed by human raters and used to improve Google products** ([Gemini API Pricing](https://ai.google.dev/gemini-api/docs/pricing)). Even though FragAddict never sends `privateNote` to the LLM (Contract #4), Cloudflare Workers AI gives **Zero Data Retention** on its Free tier.

---

## 4. Other 100% Free ($0, No Card) Providers — Reality Check

| Provider | Free Allowance (Primary Source) | Card Required? | Hidden Caps / Dealbreakers for FragAddict | Primary Source |
| --- | --- | :---: | --- | --- |
| **OpenRouter (`:free`)** | **50 RPD** / 20 RPM on `:free` models (jumps to 1,000 RPD only after depositing **$10** lifetime credits) | No | **50 RPD** is only 10 active collectors/day; `:free` upstream providers often log prompts for training unless filtered. | [OpenRouter Limits](https://openrouter.ai/docs/api/reference/limits) |
| **SambaNova Free** | **20 RPM, 20 RPD, 200K TPD** per model (e.g., `gpt-oss-120b`, `Meta-Llama-3.3-70B-Instruct`, `gemma-4-31B-it`) | No | **20 RPD** is a smoke-test cap (only 4 collectors/day). | [SambaNova Rate Limits](https://docs.sambanova.ai/docs/en/get-started/rate-limits) |
| **Cohere Trial** | **1,000 API calls/month** (~33/day), 20 RPM | No | **Explicitly non-commercial / non-production** — ToS forbids live production apps on Trial keys. | [Cohere Rate Limits](https://docs.cohere.com/docs/rate-limits) |
| **NVIDIA NIM (`build.nvidia.com`)** | Rate-limited prototyping tier (~40 RPM on hosted catalog, HTTP 429 on limit) | No | **Prototyping/evaluation only** (no production SLA; models & quotas rotate without notice). | [NVIDIA NIM Docs](https://docs.api.nvidia.com/) |
| **Hugging Face Inference Providers** | **$0.00 / None** for Free accounts (`Free Users: None — credits purchase required`) | Yes (or PRO $9/mo) | **No longer free** — legacy $0.10/mo free allowance has been removed. | [HF Inference Providers Pricing](https://huggingface.co/docs/inference-providers/pricing) |

---

## 5. Final Ranking: Top 3 100% $0.00 Stacks for FragAddict

| Rank | Stack | Daily Copilot Capacity (~1.5k in / 500 out) | Quality & Zod JSON Reliability | Accidental Billing Risk | Setup Friction & Codebase Fit (`src/lib/ai/copilot-model.ts`) | Upgrade Path |
| :---: | --- | --- | --- | --- | --- | --- |
| **#1** | **All-Cloudflare Workers AI**<br>LLM: `@cf/google/gemma-4-26b-a4b-it`<br>Embed: `@cf/baai/bge-base-en-v1.5` *(or `@cf/google/embeddinggemma-2`)* | **~366 req/day** (~73 collectors/day)<br>*(~244 req/day if reasoning adds +500 out tokens)*<br>Embed backfill: 1,212 Neurons (BGE) or **31 Neurons** (EmbeddingGemma-2) | **High** — Gemma 4 26B MoE (Gemini 3 lineage), 256K ctx, Zero Data Retention, OpenAI-compat `/ai/v1`, JSON Mode + existing Zod `safeParse()` | **Zero** — Workers Free hard-stops at 10,000 Neurons/day; R2 billing is completely separate | **Lowest** — Founder already has Cloudflare; **0 new accounts**, **0 new npm deps** (uses existing `@ai-sdk/openai` with Cloudflare `baseURL`) | Flip to **Workers Paid ($5/mo)** → $0.011 / 1k Neurons (~$0.0003/req), **zero code changes** |
| **#2** | **Hybrid: Groq Free + Cloudflare Embeddings**<br>LLM: `openai/gpt-oss-120b` → fallback `openai/gpt-oss-20b`<br>Embed: `@cf/google/embeddinggemma-2` *(or `bge-base-en-v1.5`)* | **100 req/day** (single model) or **200 req/day** (with `120b → 20b` fallback); 4 req/min TPM cap.<br>10k CF Neurons/day left almost 100% free (can also act as 3rd-tier LLM overflow!) | **Highest** — 120B reasoning model + **constrained-decoding `json_schema` (`strict: true`)** guarantees 100% valid Zod output | **Zero** — Groq Free requires no card (HTTP 429 cap); Cloudflare Workers Free hard-caps at 10k Neurons/day | **Low** — 1 new free Groq key; **0 new npm deps** (Groq & CF both use `@ai-sdk/openai` `baseURL`); tiny fallback helper | Add Groq Developer tier (pay-as-you-go) or swap env var to Anthropic/OpenAI |
| **#3** | **All-Cloudflare Lean / High-Volume**<br>LLM: `@cf/zai-org/glm-4.7-flash` *(or `@cf/openai/gpt-oss-20b`)*<br>Embed: `@cf/google/embeddinggemma-2` | **~378 req/day** (`glm-4.7-flash`) or **~244 req/day** (`gpt-oss-20b`) + **31 Neurons** one-time backfill | **Good** — Strong multilingual/Taglish & instruction following (`glm-4.7-flash` covers 100+ languages), ZDR; relies on existing `extractJsonObject()` + Zod guard | **Zero** — Same Workers Free hard cap (10,000 Neurons/day) | **Low** — 0 new accounts; `embeddinggemma-2` uses a ~15-line `fetch()` wrapper to `/ai/run/@cf/google/embeddinggemma-2` | Same **Workers Paid ($5/mo)** seamless upgrade |

### Practical Implementation Note for `src/lib/ai/copilot-model.ts`
- `src/lib/ai/copilot-model.ts` already imports `createOpenAI` from `@ai-sdk/openai` and validates all outputs via `extractJsonObject(result.text)` + Zod `safeParse()`.
- Supporting **Stack #1 (All-Cloudflare)** requires only:
  1. Adding `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` (with **Workers AI: Read/Edit** permission) to env.
  2. Pointing `createOpenAI({ apiKey: CLOUDFLARE_API_TOKEN, baseURL: \`https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/ai/v1\` })` at `@cf/google/gemma-4-26b-a4b-it` (chat) and `@cf/baai/bge-base-en-v1.5` (embeddings) — or a tiny `fetch()` helper for `@cf/google/embeddinggemma-2` if you want 8,192-token context + 39× lower embedding Neurons.
- If you want **maximum quality + maximum free capacity combined**, run **Stack #2 with Stack #1 as overflow**: Groq Free (`openai/gpt-oss-120b` → `openai/gpt-oss-20b`, 200 req/day) → Cloudflare Workers AI (`@cf/google/gemma-4-26b-a4b-it`, +366 req/day) = **~566 Copilot requests/day (~113 active collectors/day) at $0.00** with zero billing risk.
