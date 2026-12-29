# Primary-Source Research: How Top Software Engineers Ship Apps with AI Agents

**Project:** FragAddict  
**Date:** December 2026  
**Scope:** Primary-source synthesis of how respected practicing engineers structure AI-assisted shipping workflows, verification loops, parallelism, and automation — and concrete takeaways mapped directly to FragAddict's existing stack (`Next.js`, `Neon Postgres`, `GitHub Issues`, `verify-fragaddict`, `mattpocock/skills`, and T3 Code).

---

## Executive Synthesis: The 6 Convergent Rules

Across seven independent builders with very different styles (from Lauren Tan's structured `pstack` playbooks to Peter Steinberger's no-ceremony CLI grids), **six principles converge almost unanimously**:

1. **The bottleneck moved from writing code to verifying code.** Code generation is now cheap; *trustworthy, verified* code still has a cost ([Simon Willison](https://simonwillison.net/guides/agentic-engineering-patterns/code-is-cheap/), [Lauren Tan / pstack](https://github.com/cursor/plugins/tree/main/pstack)).
2. **Go deep on one agent before parallelizing.** Parallelizing an unverified loop only produces slop faster ("accelerators without brakes make a slop cannon") ([Lauren Tan / pstack](https://github.com/cursor/plugins/tree/main/pstack), [Matt Pocock / `software-factory`](https://github.com/mattpocock/skills)).
3. **Engineer the harness from every failure.** Whenever an agent makes a mistake, turn the fix into a permanent rule (`AGENTS.md`), lint check, type constraint, or automated test so it can never recur ([Mitchell Hashimoto](https://mitchellh.com/writing/my-ai-adoption-journey)).
4. **Specs & bounded data shapes beat vague prompts.** High-leverage human time goes into interviewing out ambiguity (`$grill-me` / `spec.md`), naming data shapes, and defining acceptance criteria *before* agents write code ([Harper Reed](https://harper.blog/2025/02/16/my-llm-codegen-workflow-atm/), [Matt Pocock](https://github.com/mattpocock/skills)).
5. **Cold, independent verification beats self-grading.** Use real runtime verification (Playwright, DB seeds, `curl`, screenshots) plus a fresh review agent — ideally on a different model or a multi-model panel — to inspect diffs against the spec ([Lauren Tan / pstack](https://github.com/cursor/plugins/tree/main/pstack), [Simon Willison](https://simonwillison.net/guides/agentic-engineering-patterns/)).
6. **Build the workshop before the dark factory.** Human attention and architectural coherence remain the true pacing limit. Keep humans at the final PR merge checkpoint until automated brakes have proven themselves ([Armin Ronacher](https://lucumr.pocoo.org/), [Matt Pocock](https://github.com/mattpocock/skills)).

---

## 1. Builder Profiles (Primary Sources)

### 1.1 Lauren Tan (`@poteto` — React Core Team / Cursor; ex-Meta, Netflix)
- **Primary source:** [`cursor/plugins/pstack`](https://github.com/cursor/plugins/tree/main/pstack) (`README.md`, playbooks, and skills).
- **Core thesis:** *"If you want to go fast, go deep first."* The goal is not maximizing lines of code — it is writing *less, higher-quality, verifiable* code so you can achieve **"fearless parallelism."**
- **Key workflow mechanics:**
  - **Task playbooks (`/poteto-mode`):** Routes work into explicit engineering playbooks (`feature`, `bug-fix`, `visual-parity`, `perf`, `hillclimb`, `autopilot-stack`, `autopilot-full`, `babysit`, `opening-a-pr`) rather than ad-hoc prompting.
  - **Proof-first runtime verification:** Agents must reproduce bugs and prove fixes against the live app (browser, screenshots, runtime traces) before claiming completion. *(FragAddict's `.agents/skills/verify-fragaddict` is already built on this exact `pstack` pattern.)*
  - **Multi-model review panels & escalation:** Uses different frontier models for their strengths — e.g. a 3-model review panel checking code-ready heads, and automatic escalation to a different model if two runs on the same brief fail.
  - **`autopilot-stack` vs. `autopilot-full`:** `autopilot-stack` builds and independently verifies stacked PRs (with briefing-style PR descriptions and small ordered commits) and leaves the final merge to the human operator.

### 1.2 Mitchell Hashimoto (Creator of Vagrant, Terraform, Ghostty)
- **Primary source:** [My AI Adoption Journey](https://mitchellh.com/writing/my-ai-adoption-journey) (`mitchellh.com`, Feb 2026).
- **Core thesis:** **Harness Engineering** — treat every agent failure as a defect in your environment, not just a bad prompt.
- **Six-step adoption ladder:**
  1. *Drop the Chatbot* (use agents that edit files and run commands directly).
  2. *Reproduce Your Own Work* (build calibrated intuition for where agents succeed/fail).
  3. *End-of-Day Agents* (queue research, bug triage, or exploratory tasks before stepping away).
  4. *Outsource the Slam Dunks* (delegate bounded, easily verifiable tasks).
  5. *Engineer the Harness* (turn every repeated correction into `AGENTS.md` rules, linters, and test scripts).
  6. *Always Have an Agent Running* (keep background work moving while doing deep human work — with **notifications turned off** so *you* pull status on your schedule instead of being context-switched).

### 1.3 Simon Willison (Creator of Datasette, Co-creator of Django)
- **Primary source:** [Agentic Engineering Patterns](https://simonwillison.net/guides/agentic-engineering-patterns/) (`simonwillison.net`).
- **Core thesis:** **Agentic Engineering** (distinct from vibe coding) means using code-executing agents combined with disciplined software engineering habits.
- **Key workflow mechanics:**
  - **Red/Green TDD as the anchor:** Require the agent to write a failing test first, verify it fails, then implement until green. Turn every manually discovered bug into a permanent regression test.
  - **Executable UI verification:** Give agents clear instructions to boot the server and test interactively via Playwright or `curl`.
  - **Compound Engineering Loop & Tech-Debt Zero:** Because agents make refactors cheap, clean up friction and pay down tech debt immediately instead of letting it accumulate; "hoard" working patterns and scripts so agents can recombine them.

### 1.4 Matt Pocock (`mattpocock/skills` / AI Hero)
- **Primary source:** [`github.com/mattpocock/skills`](https://github.com/mattpocock/skills) (also installed locally in `~/.agents/skills/`).
- **Core thesis:** Small, composable skills chained around an issue tracker — human-steered at design time, delegated at build time.
- **Key workflow mechanics:**
  - **Spine:** `$wayfinder` / `$research` → `$grill-with-docs` → `$to-spec` → `$to-tickets` (GitHub sub-issues + native `blocked-by` graph) → `$implement-spec` (parallel worktrees at the unblocked DAG frontier) → `$code-review` → `$deslop` → `$pr` → `$retro`.
  - **Chief of Staff & Wiki memory (`$chief-of-staff`):** Keep the main conversation clean for decisions and interviews; delegate hands-on work via context pointers (issue numbers, commits, files); maintain a dated wiki so institutional knowledge survives compaction.
  - **Brakes before factory (`$software-factory`):** Three brakes — deterministic checks, cold automated review, and human PR review. Add one trigger at a time, cap retry loops, and turn human review catches into new automated checks.

### 1.5 Peter Steinberger (`@steipete` — Founder of PSPDFKit, Creator of OpenClaw)
- **Primary sources:** [Just Talk To It](https://steipete.me/posts/just-talk-to-it) (Oct 2025) and [Shipping at Inference-Speed](https://steipete.me/posts/2025/shipping-at-inference-speed) (Dec 2025).
- **Core thesis:** Minimize ceremony, think in **blast radius**, and let fast CLI loops + parallel sessions run at inference speed.
- **Key workflow mechanics:**
  - **Blast-radius sizing:** Match process weight to risk. Small, low-blast-radius changes don't need elaborate specs — just talk plainly to the agent and verify. High-blast-radius architectural work gets deeper planning.
  - **3–8 parallel CLI sessions:** Run multiple independent terminal agents simultaneously rather than waiting idly on one slow turn.
  - **Prefer plain CLIs over heavy MCP bloat:** Agents excel at native CLI tools (`gh`, test runners, scripts) that keep context lean and composable.

### 1.6 Armin Ronacher (Creator of Flask & Jinja; CTO at Earendil)
- **Primary source:** [Armin Ronacher's Thoughts and Writings](https://lucumr.pocoo.org/) (2025–2026 essays, incl. *AI and Irontown*, *What is Codemode*, and *Endings and Beginnings*).
- **Core thesis:** **"Build the workshop before the software factory."**
- **Key workflow mechanics:**
  - **Human attention is the scarcity:** Generating 100 prototypes or dozens of PRs is easy; sustaining and coherently evolving a real product is gated by human comprehension.
  - **Lean on Unix/native primitives:** Clean file layouts, plain text diffs, SQL, and bash/CLI execution outlast bespoke, over-abstracted agent frameworks because frontier models keep improving on native primitives.

### 1.7 Harper Reed (Engineering Leader / CTO)
- **Primary source:** [My LLM codegen workflow atm](https://harper.blog/2025/02/16/my-llm-codegen-workflow-atm/) (`harper.blog`, Feb 2025).
- **Core thesis:** Front-load clarity through structured Q&A before writing a single line of code.
- **Key workflow mechanics:**
  - Interview loop (*ask one question at a time* until every edge case is resolved) → `spec.md` → granular step plan (`prompt_plan.md` / `todo.md`) → discrete, stateful execution loops against tests.

---

## 2. Takeaways Directly Applicable to FragAddict

| Takeaway | Source(s) | FragAddict Status Today | Concrete Upgrade |
| :--- | :--- | :--- | :--- |
| **Proof-first cold-start verification** | Lauren Tan (`pstack`), Simon Willison | **Strong** (`npm run verify` + Playwright + Neon `test` branch) | Enforce `npm run verify` in CI on every PR and require it before any agent marks a ticket done. |
| **Harness engineering (mistakes → rules)** | Mitchell Hashimoto, Matt Pocock (`$retro`) | **Partial** (`AGENTS.md` has good rules, e.g. PowerShell `gh` rule, cutout blending rule) | Run `$retro` every ~5 PRs and add `$setup-pre-commit` + GitHub Actions CI so rules are enforced automatically, not just read. |
| **DAG parallelism in isolated worktrees** | Lauren Tan (`autopilot-stack`), Matt Pocock (`$implement-spec`), Peter Steinberger | **Unused** (issues `#22`–`#27` are already `ready-for-agent`, but run sequentially/manually) | Use `$implement-spec` or T3 Code `delegate_task` (`isolation: "worktree"`) to run 2–3 unblocked tickets in parallel. |
| **Cold / multi-model review panel** | Lauren Tan (`pstack`), Matt Pocock (`$code-review`) | **Unused** | After an agent finishes a ticket, delegate review to a fresh subagent (or a different model in T3 Code) that reads only the diff + GitHub issue + `AGENTS.md`. |
| **Blast-radius routing** | Peter Steinberger, Lauren Tan | **Partial** | Use heavy `$grill-me` → `$to-spec` → `$to-tickets` for new features/data models; use lightweight `$implement` for small fixes/polish. |
| **End-of-day / AFK queue + pull-based check-ins** | Mitchell Hashimoto, Matt Pocock (`$afk`) | **Unused** | Queue 1–2 well-scoped tickets or an `$afk` polish/audit run before stepping away; review a crisp 2-minute PR brief when back instead of babysitting live output. |
| **Workshop before dark factory** | Armin Ronacher, Matt Pocock (`$software-factory`) | **On track** | Keep human merge approval on every PR (`autopilot-stack` style). Only add event-driven board automation (like `super-board`) once CI + worktree runs are boringly reliable. |

---

## 3. Production Engineering Teams & Craft Methodologies (Expanded Primary Research)

Beyond individual builders, several engineering organizations and methodology authors published primary-source accounts of scaling agentic workflows while preserving code quality:

### 3.1 OpenAI — *Harness Engineering: Leveraging Codex in an Agent-First World*
- **Primary source:** [openai.com/index/harness-engineering/](https://openai.com/index/harness-engineering/)
- **Key findings (from scaling an agent-first repo to ~1M LOC):**
  - **`AGENTS.md` must be a ~100-line Table of Contents, not an encyclopedia:** Monolithic manuals starve context, dilute priorities, and rot. Put deep truths in structured `docs/` and keep `AGENTS.md` as a map.
  - **Mechanical invariants beat prose rules:** If a rule matters (layer boundaries, security filters, naming), encode it as a **custom lint rule or structural test** whose failure message explicitly tells the agent *why* it failed and *how* to fix it.
  - **Garbage-collection / doc-gardening agents:** Because agents ship fast, drift accumulates silently. Run periodic cleanup passes that detect stale docs, dead code, and duplicated patterns and open small hygiene PRs.

### 3.2 Stripe — *Minions: One-Shot, End-to-End Coding Agents*
- **Primary source:** [stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents)
- **Key findings (1,000+ merged agent PRs/week):**
  - **Blueprints (deterministic + agentic interleaving):** Don't leave rigid steps (branching, linting, typechecking, CI, PR creation) to LLM discretion. Interleave deterministic steps with agentic problem-solving nodes so guardrails can never be skipped.
  - **Isolated environments ("cattle, not pets"):** Unattended/parallel agents need isolated devboxes/databases so they never collide on ports, files, or shared database state.
  - **Fast local feedback + hard CI retry caps:** Keep local linters/typechecks under ~5 seconds and cap CI fix rounds (e.g., max 2 rounds) so iteration cost stays bounded and agents don't spin endlessly.

### 3.3 Anthropic — *Effective Harnesses for Long-Running Agents* & *Claude Code Best Practices*
- **Primary sources:** Anthropic Engineering (`anthropic.com/engineering/effective-harnesses-for-long-running-agents`, `anthropic.com/engineering/claude-code-best-practices`).
- **Key findings:**
  - **Initializer + Worker split with structured state:** Use a planning/initializer phase to produce durable structured artifacts (issues, JSON feature checklists) and incremental git commits so fresh worker sessions can resume cleanly without "context anxiety."
  - **Enforce non-negotiables with hooks, not prose:** Put critical constraints (formatting, restricted files, mandatory checks) in deterministic hooks/config rather than relying solely on `AGENTS.md` / `CLAUDE.md`.

### 3.4 Dex Horthy / HumanLayer — *Context Engineering*, *Writing a Good CLAUDE.md*, & *RPI*
- **Primary source:** [humanlayer.dev/blog/writing-a-good-claude-md](https://www.humanlayer.dev/blog/writing-a-good-claude-md)
- **Key findings:**
  - **Avoid the "dumb zone" (>40–60% context fill):** Model quality degrades well before hitting max context limits. Split **Research → Plan → Implement (RPI)** across fresh context windows, passing compact written artifacts instead of long chat transcripts.

### 3.5 Kieran Klaassen / Every — *Compound Engineering*
- **Primary source:** [every.to/chain-of-thought/compound-engineering-how-every-codes-with-agents](https://every.to/chain-of-thought/compound-engineering-how-every-codes-with-agents)
- **Key findings:**
  - **4-step loop (`Plan → Work → Review → Compound`):** Every review catch or production bug must compound into persistent tests, rules, or docs so each subsequent feature becomes *easier* (not harder) to ship.

### 3.6 Kent Beck (*Augmented Coding*) & Geoffrey Huntley (*Backpressure*)
- **Primary sources:** [tidyfirst.substack.com](https://tidyfirst.substack.com/), `ghuntley.com`
- **Key findings:**
  - **Augmented Coding vs. Vibe Coding (Kent Beck):** High AI velocity creates "feature drag" unless paired with small validated steps, TDD, and deliberate tidying/refactoring passes.
  - **Backpressure (Geoffrey Huntley):** Deterministic rejections (types, strict linters, fast tests, E2E checks) are what keep autonomous loops aligned over long horizons.

---

## 4. Honest Audit: FragAddict Today vs. Industry Best Practice

### What FragAddict Is Already Doing Better Than Most Teams
- **Lean `AGENTS.md` (61 lines):** Matches OpenAI & HumanLayer's ~60–100 line Table-of-Contents standard, with clean pointers to `GLOSSARY.md`, `docs/adr/`, and `docs/agents/`.
- **Clean vertical slices + native GitHub `blocked-by` DAG (`#14`–`#27`):** PRs `#30`–`#37` shipped cleanly one slice at a time with matching unit tests (`tests/unit/`), Playwright E2E tests (`tests/e2e/`), and feature docs.
- **Real closed-loop runtime verification (`npm run verify`):** Cold-start Next.js production server against isolated `TEST_DATABASE_URL`, Playwright mobile/desktop proof screenshots, and explicit guardrails in `playwright.config.ts` refusing to run against `DATABASE_URL`.
- **Edge-only test seams:** Clean `FRAGADDICT_TEST_AUTH_ENABLED` seam rather than weakening production auth logic.

### The 6 Concrete Differences & Quality Upgrades

| # | Gap in FragAddict Today | What Top Teams Do | Concrete Fix for FragAddict |
| :--- | :--- | :--- | :--- |
| 1 | **Prose-only architectural contracts:** `eslint.config.mjs` is the 23-line Next.js default; `AGENTS.md` contracts (`publishedFragrancesWhere()`, `privateNote` isolation, `mix-blend-mode` wrapper rule) are unenforceable prose. | **Mechanical enforcement** (OpenAI, Anthropic): custom lint rules / structural tests with actionable error messages + hooks. | Add pre-commit hooks (`typecheck` + `lint` + `test:unit`), GitHub Actions CI, and structural tests enforcing `PublicShelfEntry` / `publishedFragrancesWhere()` / layer boundaries. |
| 2 | **Parallelism trap in `playwright.config.ts`:** Hardcoded `PORT = 3100` + a single shared Neon `test` branch (`TEST_DATABASE_URL`). Running 2+ worktree agents through `npm run verify` concurrently will collide on port `3100` and clobber each other's DB rows. | **Isolated per-run environments** (Stripe Devboxes, Neon ephemeral branches). | Parameterize `PORT` via `process.env.PLAYWRIGHT_PORT` (default `3100`) and either serialize `npm run verify` at merge time OR spin up an ephemeral Neon branch per PR/worktree. |
| 3 | **Self-grading author agents:** The same agent/model writes and self-checks PRs `#30`–`#37`. | **Cold / multi-model review** (Lauren Tan `pstack`, Matt Pocock `$code-review`). | Run `$code-review` (parallel Standards + Spec subagents) on a **fresh** context — ideally a different model in T3 Code — before marking any PR ready. |
| 4 | **No retry caps or deterministic outer CI gate:** No `.github/workflows/` CI; agent decides when checks run. | **Deterministic blueprints + max 2 fix rounds** (Stripe Minions, `$software-factory`). | Add `.github/workflows/ci.yml` running `typecheck`, `lint`, `test:unit`, `build`, and `verify`, and cap automated fix loops at 2 tries before escalating or switching models. |
| 5 | **Doc & codebase drift across fast consecutive tickets:** `AGENTS.md`'s Repository Map still reflects `#14`-era routes even though `#16`–`#21` shipped. | **Garbage-collection / Compounding passes** (OpenAI, Every, Kent Beck). | Every ~4–5 merged PRs, run `$retro` + `$deslop` + a quick `AGENTS.md` map sync so context stays accurate and tech debt stays near zero. |
| 6 | **Serial execution of unblocked frontier:** `#21` unlocks `#22`, `#23`, and `#25` simultaneously, yet execution is still manual one-by-one. | **Worktree DAG parallelism** (Lauren Tan `autopilot-stack`, `$implement-spec`, Steinberger). | Use `$implement-spec` (or parallel worktree delegates in T3 Code) once gaps #1–#3 are fixed. |

