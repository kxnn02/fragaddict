# Primary-Source Technical Research: UI Component Library Strategy

**Project:** FragAddict *(working codename; final PWA name open per [PRODUCT.md](../../PRODUCT.md))*  
**Date:** December 2026  
**Scope:** Primary-source evaluation of headless primitive libraries, owned-code vs. pre-styled component systems, mobile PWA bottom sheets/drawers, and supporting micro-libraries for FragAddict v1.  
**Grounded Stack ([ADR-0004](../adr/0004-core-web-and-data-stack.md)):** Next.js (App Router), React 19, TypeScript, Tailwind CSS v4, `next/og`, Neon Postgres + Drizzle ORM (`pg_trgm` + `pgvector`), Cloudflare R2, Better Auth, Vercel AI SDK.  
**Design & Operating Constraints ([PRODUCT.md](../../PRODUCT.md), [PRD.md](../PRD.md), [prototype/index.html](../../prototype/index.html)):**
- **Visual identity:** Bespoke **Gallery Monochrome** editorial aesthetic (warm stone/alabaster grounds `#F7F6F3` / `#FCFBF9` / `#ECEAE4`, deep ink `#141413`, `Baskervville` serif titles + `Hanken Grotesk` UI sans, hairline borders, zero SaaS drop-shadow clutter, single signature theme in v1).
- **Platform & audience:** Mobile-first installable PWA targeting Philippine mobile browsers (Android Chrome + iOS Safari on variable 3G/4G/5G connections) with public-first, zero-login SSR/ISR browsing across `/`, `/catalog`, `/fragrances/[slug]`, `/houses/[slug]`, `/@[handle]`, and `/recs`.
- **Accessibility:** WCAG 2.1 AA baseline across all public and authenticated surfaces.
- **UI surface footprint:** 8 dedicated routes + 4 mobile creation sheets/modals + bespoke physical **Collector `Shelf`** (A/B/C Wall, Tray, and Spotlight modes).
- **Domain vocabulary:** Canonical terms follow [GLOSSARY.md](../../GLOSSARY.md) (`House`, `Fragrance`, `Concentration`, `Price Tier`, `Catalog Submission`, `Inspired-By Link`, `Similarity Vote`, `Collector`, `Shelf`, `Shelf Entry`, `Bottle Format`, `Rec Request`, `Copilot`, `Review`, `Wear Context`, `Ownership Badge`).

---

## Executive Recommendation

| Layer | Primary Recommendation | Runner-Up Alternative |
| :--- | :--- | :--- |
| **Headless UI Primitives** | **`@base-ui/react`** (`v1.10+`, MIT) | Unified **`radix-ui`** (`v1.8.4+`, MIT) |
| **Owned Component Scaffold** | **`shadcn/ui` CLI (`--base base`, Tailwind CSS v4)** — selective cherry-picking, heavily restyled to Gallery Monochrome | **`shadcn/ui` CLI (`-b radix`, Tailwind CSS v4)** |
| **Mobile Creation Sheets / Drawers** | **Base UI `Drawer`** (`@base-ui/react/drawer` with `SwipeArea`, `snapPoints`, and `Drawer.VirtualKeyboardProvider`) + Base UI `Dialog` on desktop | Responsive **Base UI / Radix `Dialog`** bottom-anchored via CSS (no Vaul) |
| **Combobox / Tag Picker** | **Base UI `Combobox` & `Autocomplete`** (native multi-select chips for `Rec Request` 1–3 `Fragrance` tags + async `pg_trgm` search) | **React Aria `ComboBox`** (if strict enterprise touch/a11y outweighs bundle cost) |
| **Icons** | **`@phosphor-icons/react`** (`weight="light"` / `"regular"`, `/ssr` entry in Server Components + `optimizePackageImports`) + 4–6 bespoke inline SVGs | **`lucide-react`** (`strokeWidth={1.5}`, default `optimizePackageImports`) |
| **Toasts** | **Base UI `Toast`** (`@base-ui/react/toast`, zero extra dependency, full Gallery Monochrome styling) | **`sonner`** (`v2.0.8`, ~9.2 kB gzipped) |
| **Motion & Shelf Transitions** | **CSS Transitions + `@keyframes` + Native View Transitions API** (0 kB client JS; Safari 18.2+ supported) | **`motion`** (`LazyMotion` + `domAnimation`, ~5–6 kB initial + ~18 kB lazy) *only* if Spotlight (C) shared-element morphing needs JS spring physics |

### Three Primary-Source Surprises That Decisively Shape This Decision
1. **Base UI (`@base-ui/react`) won the 2025–2026 primitive transition—and shipped a stable mobile `Drawer` with virtual keyboard handling:** Base UI reached `v1.0.0` in December 2025, stabilized `Drawer` in `v1.3.0` (March 2026), added `Drawer.VirtualKeyboardProvider` for mobile form sheets in `v1.5.0+`, and reached `v1.10.0` by late 2026 ([Base UI Releases](https://base-ui.com/react/overview/releases)). In **July 2026**, `shadcn/ui` officially switched its default primitive layer from Radix UI to Base UI ([shadcn/ui Changelog](https://ui.shadcn.com/docs/changelog)).
2. **Vaul is officially unmaintained:** Emil Kowalski explicitly marked `emilkowalski/vaul` as unmaintained in the repository README (final release `v1.1.2` in December 2024), leaving longstanding iOS Safari virtual-keyboard / `visualViewport` jumping bugs unresolved ([GitHub: `emilkowalski/vaul`](https://github.com/emilkowalski/vaul)). Adopting Vaul for a greenfield 2026 mobile PWA with 4 form-heavy creation sheets would bake in immediate iOS Safari debt.
3. **Chakra UI v3 still requires `@emotion/react` at runtime:** Despite adopting a Panda-inspired configuration API (`createSystem` / `defineConfig`) and Ark UI headless logic, `@chakra-ui/react` v3 retains `@emotion/react` (`>= 11`) as a peer dependency ([npm: `@chakra-ui/react`](https://www.npmjs.com/package/@chakra-ui/react)), making it structurally mismatched with a zero-runtime Tailwind CSS v4 + Next.js App Router RSC architecture.

---

## 1. Core Headless / Unstyled Primitive Ecosystems (2025–2026 Reality)

Because FragAddict's **Gallery Monochrome** visual system ([prototype/styles.css](../../prototype/styles.css)) relies on museum-like editorial typography, matte stone plinths, hairline borders, and bespoke physical `Shelf` layouts, any component library must deliver **zero visual opinions** and **zero CSS-in-JS runtime overhead** while solving hard WCAG 2.1 AA accessibility problems (focus trapping, roving tabindex, ARIA comboboxes, portal stacking, and mobile virtual keyboards).

### 1.1 Ecosystem Comparison Matrix

| Primitive Library | Latest Version (Late 2026) | License | React 19 & App Router | Tailwind v4 Fit | Component Coverage for FragAddict | Tree-Shaken Footprint | Maintenance Velocity (2025–2026) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Base UI (`@base-ui/react`)** | `v1.10.0` ([npm](https://www.npmjs.com/package/@base-ui/react)) | MIT | Native (`'use client'` leaf imports; RSC-safe) | Native (`data-*` state attrs; `isolation: isolate` root) | **Complete:** `Dialog`, `Drawer` (w/ `VirtualKeyboardProvider`), `Combobox`, `Autocomplete`, `Select`, `Popover`, `Tabs`, `Toast`, `Switch`, `Tooltip`, `ToggleGroup`, `Form`/`Field` | ~8–49 kB gzipped per imported subpath (~160–167 kB full barrel) | **Very High** — monthly minor releases (`v1.0` Dec 2025 → `v1.10` late 2026); default backend for `shadcn/ui` since Jul 2026 |
| **Radix UI (`radix-ui`)** | `v1.8.4` unified ([npm](https://www.npmjs.com/package/radix-ui)) | MIT | Resolved (ref cleanup & `Slot` lazy fixes) | Native (`data-state` attrs) | **Partial:** `Dialog`, `Popover`, `Select`, `Tabs`, `Toast`, `Switch`, `Tooltip` — **no** `Combobox`, **no** `Autocomplete`, **no** `Drawer` | ~11–18 kB gzipped per primitive; improved `/* @__PURE__ */` tree-shaking | **Steady / Mature** — maintained by WorkOS with stability patches; slower net-new primitive velocity |
| **React Aria Components (`react-aria-components`)** | `v1.23.0` ([npm](https://www.npmjs.com/package/react-aria-components)) | Apache-2.0 | Compatible (requires `I18nProvider` client wrapper + locale plugin) | Strong via `@plugin "tailwindcss-react-aria-components"` | **Broad:** `Modal`, `Dialog`, `ComboBox`, `Select`, `Popover`, `Tabs`, `Switch`, `Tooltip`, `Table` — swipeable `Sheet` requires custom motion layer | **Heavier baseline:** ~20–30+ kB gzipped even for simple controls unless `@react-aria/optimize-locales-plugin` strips 30+ i18n dictionaries | **High** — actively maintained by Adobe; industry benchmark for accessibility & multi-input touch (`usePress`) |
| **Ark UI (`@ark-ui/react`)** | `v5.40.x` ([npm](https://www.npmjs.com/package/@ark-ui/react)) | MIT | Compatible (Zag.js finite state machines) | Native (unstyled `data-part` / `data-state`) | **Very Broad** (45+ primitives incl. `Combobox`, `Dialog`, `Select`, `Tabs`, `Toast`, `TagsInput`, `RatingGroup`) | Moderate (~10–25 kB per state machine + `@zag-js/core`) | **High** — maintained by Chakra Systems; multi-framework (React/Vue/Solid/Svelte) |
| **Ariakit (`@ariakit/react`)** | `v0.4.44` ([npm](https://www.npmjs.com/package/@ariakit/react)) | MIT | Compatible (React Compiler & React 19 updates) | Native (`@ariakit/tailwind` optional) | **Good** (`Combobox`, `Dialog`, `Popover`, `Select`, `Tab`, `Menu`, `Tooltip`) — no native mobile swipe `Drawer` or `Toast` | Small–Moderate; granular component stores | **Moderate** — small maintainer team, pre-1.0 versioning (`0.4.x`), exemplary WAI-ARIA rigor |
| **Headless UI (`@headlessui/react`)** | `v2.2.10` ([npm](https://www.npmjs.com/package/@headlessui/react)) | MIT | Supported in v2.x | Native (built by Tailwind Labs) | **Limited:** `Dialog`, `Listbox`, `Combobox`, `Popover`, `Switch`, `Tab`, `Menu` — **no** `Tooltip`, **no** `Toast`, **no** `Drawer`, **no** `ToggleGroup` | Small | **Moderate / Minimalist** — tightly scoped to Tailwind UI / Catalyst needs |

### 1.2 Deep Dive: Base UI (`@base-ui/react`)
- **Primary sources:** [base-ui.com](https://base-ui.com/), [Base UI Releases](https://base-ui.com/react/overview/releases), [Quick Start](https://base-ui.com/react/overview/quick-start), [GitHub: `mui/base-ui`](https://github.com/mui/base-ui).
- **Pedigree & velocity:** Built by MUI alongside original creators of Radix UI and Floating UI. After renaming from `@base-ui-components/react` to `@base-ui/react` at its **`v1.0.0` stable launch (December 11, 2025)** with 35 primitives, Base UI shipped a rapid, disciplined cadence of minor releases throughout 2026: `v1.1.0` (Jan 2026: `CSPProvider`, `Combobox`/`Select` placeholder & `loopFocus`), `v1.2.0` (Feb 2026: `Drawer` preview, `useFilteredItems`), `v1.3.0` (Mar 2026: **stable `Drawer`** with `SwipeArea`, `Combobox.InputGroup` & `Label` parts), `v1.5.0–v1.9.0` (`Drawer.VirtualKeyboardProvider`, `createItems` collection API, large-list mounting perf), through **`v1.10.0`** in late 2026.
- **Composition & Tailwind v4 ergonomics:** Replaces Radix's `asChild` (`Slot` prop-cloning) pattern with an explicit `render` prop (and `mergeProps`/`useRender` utilities), eliminating React 19 ref-forwarding pitfalls and TypeScript prop-collision surprises. Styling uses clean CSS/Tailwind v4 selectors via `data-*` attributes and CSS variables (`--toast-index`, `--anchor-width`), with a single recommended root rule (`isolation: isolate`) to guarantee portaled overlays never fight sticky headers or z-index stacks ([Quick Start](https://base-ui.com/react/overview/quick-start)).
- **`shadcn/ui` ecosystem alignment:** In January–February 2026, `shadcn/ui` shipped complete Base UI documentation and CLI blocks; in **July 2026**, `shadcn/ui` made **Base UI the default primitive layer** for new projects (`npx shadcn init` / `shadcn create`), cementing Base UI as the mainstream React primitive standard going forward ([shadcn/ui Changelog](https://ui.shadcn.com/docs/changelog)).
- **Why it fits FragAddict:** One single MIT package (`@base-ui/react`) natively covers **every** interactive primitive FragAddict needs—including the three areas where Radix leaves gaps (`Drawer` for 4 mobile creation sheets, `Combobox`/`Autocomplete` with chips for `Rec Request` `Fragrance` tagging & `pg_trgm` search, and `Toast` for 2-tap `Shelf` save confirmations).

### 1.3 Deep Dive: Radix UI (`radix-ui`)
- **Primary sources:** [radix-ui.com/primitives](https://www.radix-ui.com/primitives), [Radix Releases](https://www.radix-ui.com/primitives/docs/overview/releases), [GitHub: `radix-ui/primitives`](https://github.com/radix-ui/primitives), [npm: `radix-ui`](https://www.npmjs.com/package/radix-ui).
- **Maintenance reality:** Contrary to 2025 community rumors calling Radix "abandoned," WorkOS continues to maintain `radix-ui/primitives` with stability releases through 2026 (`radix-ui` unified package at **`v1.8.4`**). The unified `radix-ui` package replaces dozens of fragmented `@radix-ui/react-*` dependencies with subpath entry points (`radix-ui/dialog`, `radix-ui/tabs`, etc.), `/* @__PURE__ */` tree-shaking annotations, and resolved React 19 ref/`Slot` compatibility.
- **Known mobile Safari & architectural friction:**
  - **Body scroll locking (`react-remove-scroll`):** Radix modals and `Select` menus rely on `react-remove-scroll`, which has a documented history of mobile Safari issues—including iOS dynamic address-bar jumping when body scroll locks, `react-remove-scroll-bar` measurement errors when nesting `Select` inside a `Dialog`, and `margin-right` layout shifts on fixed/sticky headers ([GitHub: `radix-ui/primitives` issues](https://github.com/radix-ui/primitives)).
  - **Missing primitives force extra dependencies:** Radix still does not ship a `Combobox`, `Autocomplete`, or swipeable mobile `Drawer`. Adopting Radix for FragAddict would force bolting on `cmdk` (feature-frozen) + a third-party sheet library (replacing unmaintained Vaul) + `sonner`, increasing dependency fragmentation and client JS weight.
- **Verdict:** Battle-tested and safe to keep in existing apps, but strictly **runner-up** to Base UI for a greenfield late-2026 mobile-first PWA.

### 1.4 Deep Dive: React Aria Components (`react-aria-components`)
- **Primary sources:** [react-spectrum.adobe.com/react-aria](https://react-spectrum.adobe.com/react-aria/), [SSR & Next.js Docs](https://react-spectrum.adobe.com/react-aria/ssr.html), [Styling Docs](https://react-spectrum.adobe.com/react-aria/styling.html), [npm: `react-aria-components`](https://www.npmjs.com/package/react-aria-components) (`v1.23.0`).
- **Strengths:** Unmatched WCAG 2.1 AA depth and normalized pointer/touch behavior (`usePress` refactored in `v1.7.0+` for Safari 17+ native focus handling, eliminating double-tap and phantom focus quirks on iOS). First-class Tailwind v4 integration via `@plugin "tailwindcss-react-aria-components"`.
- **PH Mobile PWA trade-offs:**
  - **Bundle overhead:** Because React Aria bundles comprehensive cross-platform interaction models and localization strings for 30+ languages, importing even a single component pulls ~20–30 kB+ gzipped into the client bundle unless you configure Adobe's `@react-aria/optimize-locales-plugin` for Turbopack/Webpack and wire a server-to-client `I18nProvider` ([React Aria SSR Docs](https://react-spectrum.adobe.com/react-aria/ssr.html)).
  - **No native gesture-driven bottom sheet:** Swipe-to-dismiss sheets require combining `ModalOverlay`/`Modal` with an animation/drag library (e.g., `motion`), adding ~18–28 kB more client JS.
- **Verdict:** Excellent engineering, especially for complex desktop data apps or multi-locale enterprise suites, but heavier than necessary for FragAddict's lean PH mobile budget when Base UI already solves `Drawer` + `VirtualKeyboardProvider` + `Combobox` natively.

### 1.5 Concise Comparison: Ark UI, Ariakit, and Headless UI
- **Ark UI (`@ark-ui/react` `v5.40.x`, [ark-ui.com](https://ark-ui.com/)):** Powered by Zag.js finite state machines; very broad primitive set (45+ components including `Combobox`, `RatingGroup`, `TagsInput`). Strong technical architecture, but brings Zag.js machine abstractions rather than idiomatic React ergonomics and lacks Base UI's native `shadcn/ui` ecosystem momentum and mobile `Drawer.VirtualKeyboardProvider`.
- **Ariakit (`@ariakit/react` `v0.4.44`, [ariakit.org](https://ariakit.org/)):** Outstanding WAI-ARIA rigor (especially `Combobox` and `Composite`) and React 19 / React Compiler ready. However, pre-1.0 semver (`0.4.x`), smaller maintainer bus factor, and no built-in mobile `Drawer` or `Toast` make it less complete than Base UI.
- **Headless UI (`@headlessui/react` `v2.2.10`, [headlessui.com](https://headlessui.com/)):** Officially maintained by Tailwind Labs and seamless with Tailwind v4, but its narrow component roster (no `Tooltip`, `Toast`, `Drawer`, `ToggleGroup`, or `Accordion`) forces cobbling together multiple primitive libraries on Day 1.

---

## 2. Owned-Code Copy-Paste Layers vs. Pre-Styled / Hybrid Frameworks

FragAddict's [PRD §3](../PRD.md) mandates a **"high-craft, non-generic UI"** that feels bespoke and editorial—never like a SaaS dashboard template. How a component layer handles styling and code ownership is therefore just as decisive as its primitive accessibility.

### 2.1 Owned-Code Layer: `shadcn/ui` (with Base UI + Tailwind CSS v4)
- **Primary sources:** [ui.shadcn.com](https://ui.shadcn.com/), [Tailwind v4 Guide](https://ui.shadcn.com/docs/tailwind-v4), [Base UI Components](https://ui.shadcn.com/docs/components/base), [Changelog](https://ui.shadcn.com/docs/changelog).
- **How it fits:** `shadcn/ui` is **not** a runtime npm component dependency—it is a CLI code generator (`npx shadcn init` / `npx shadcn add`) that copies thin, Tailwind v4-styled wrappers around `@base-ui/react` (default since July 2026; Radix still available via `-b radix`) directly into your repository (`src/components/ui/`).
- **Tailwind CSS v4 readiness:** Native CSS-first `@theme inline` token mapping, `tw-animate-css` (replacing legacy JS plugin `tailwindcss-animate`), React 19 support without `forwardRef` boilerplate, and `data-slot` targeting for clean variant scoping.
- **Neutrality for Gallery Monochrome:** Because every generated component is plain owned TypeScript + Tailwind utility classes inside your repo, we can **immediately strip shadcn's default SaaS visual defaults** (rounded-md cards, ring focus glows, slate/zinc tokens, drop shadows) and bind `@theme inline` directly to FragAddict's Gallery Monochrome CSS tokens (`--bg: #F7F6F3`, `--surface: #FCFBF9`, `--plinth: #ECEAE4`, `--ink: #141413`, `--border: #DDDAD1`, `--font-title: Baskervville`, `--font-ui: Hanken Grotesk`).
- **Key discipline rule:** Use `shadcn/ui` **selectively as a primitive-wiring accelerator** (for `Dialog`, `Drawer`, `Combobox`, `Select`, `Tabs`, `Popover`, `Switch`, `Toast`, `Table` in `/admin`), **never** as a wholesale visual system. Never drop unedited shadcn `Card` or `Badge` defaults onto `Discover`, `Fragrance Detail`, or `Collector Shelf`.

### 2.2 Pre-Styled & Hybrid Contenders Evaluated

| Framework | Styling Engine | Next.js App Router / RSC Fit | Client JS & CSS Footprint | Fit with Gallery Monochrome Aesthetic | Verdict for FragAddict |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Mantine v8** ([mantine.dev](https://mantine.dev/)) | CSS Modules + Style Props (modular `baseline.css` / `global.css` in v8) | Good SSR support, but requires client `<MantineProvider>` + `ColorSchemeScript` | ~35 kB+ core JS + substantial component CSS | **Poor:** Strong Mantine visual grammar & separate styling system competes with Tailwind v4 | **Reject** — dual styling systems + SaaS aesthetic fight |
| **HeroUI v3** *(formerly NextUI)* ([heroui.com](https://www.heroui.com/)) | Tailwind CSS v4 + Tailwind Variants + React Aria Components | **Much improved in v3:** drops global `<HeroUIProvider>`, native React 19 + Tailwind v4 | Heavier client JS due to React Aria + bundled interaction/motion primitives | **Poor:** Pre-styled glossy, pill-heavy, springy consumer-tech aesthetic clashes directly with matte editorial minimalism | **Reject** — over-styled & heavier client JS than Base UI |
| **Chakra UI v3** ([chakra-ui.com](https://www.chakra-ui.com/), [npm](https://www.npmjs.com/package/@chakra-ui/react)) | Ark UI logic + Panda-inspired `createSystem` API — **still requires `@emotion/react` (`>= 11`) runtime peer dep** | Requires client `<ChakraProvider value={system}>` + Emotion runtime style injection | **Heavy:** `@emotion/react` (~10–12 kB) + large system runtime (~130–160+ kB full) | **Poor:** Parallel styling engine incompatible with Tailwind v4; runtime CSS-in-JS hurts RSC & PH mobile | **Reject** — runtime Emotion overhead + wrong styling engine |
| **Park UI** ([park-ui.com](https://park-ui.com/)) | Panda CSS (build-time zero-runtime) + Ark UI | High (zero-runtime CSS extraction) | Small–Moderate (tree-shaken Ark UI + extracted CSS) | **Moderate:** Clean neutral baseline, but forces switching from Tailwind CSS v4 ([ADR-0004](../adr/0004-core-web-and-data-stack.md)) to Panda CSS | **Reject** — violates locked Tailwind CSS stack in ADR-0004 |
| **daisyUI v5** ([daisyui.com](https://daisyui.com/)) | Pure CSS Tailwind v4 plugin (`@plugin "daisyui"`) | **Native RSC** (0 kB JS) | **0 kB JS**, adds CSS classes | **Poor:** Zero accessibility/ARIA/focus-trap behavior (still requires a JS primitive library for sheets/comboboxes/dialogs) and opinionated theme defaults | **Reject** — solves CSS classes we don't need while omitting the interactive a11y we do need |
| **Material UI v7** ([mui.com](https://mui.com/material-ui/)) | Emotion CSS-in-JS (with `enableCssLayer` in v7) | **Suboptimal:** requires `AppRouterCacheProvider` + heavy `'use client'` boundaries | **Large:** ~80 kB+ runtime JS overhead | **Very Poor:** Material Design ripples, elevation shadows, and dense form inputs are the antithesis of Gallery Monochrome | **Reject** — heavy runtime JS & Material aesthetic lock-in |

---

## 3. Mobile PWA Bottom Sheets & Drawers (Critical for 4 Creation Flows)

FragAddict relies on **4 lightweight creation sheets/modals** instead of heavy separate routes ([PRD §5](../PRD.md)):
1. **2-Tap Add/Edit `Shelf Entry`** (`Status` + `Bottle Format` + optional private `<textarea>` note)
2. **Compact Write/Edit `Review`** (1–5 rating, multi-select `Wear Context`, Longevity/Projection pills, optional `<textarea>` commentary)
3. **`Catalog Submission`** (`House`, `Fragrance` name, `Concentration`, optional `Inspired-By Link` combobox, notes, photo upload)
4. **Post `Rec Request`** (prompt input, optional `Price Tier` / `Wear Context` / note filters)

Crucially, **all four sheets contain text inputs or textareas**, meaning **iOS Safari virtual keyboard handling inside standalone PWA & mobile browser viewports** is a make-or-break requirement—not a nice-to-have.

### 3.1 Candidate Comparison

| Solution | Maintenance & License (Late 2026) | Gesture & Snap Points | iOS Safari Virtual Keyboard + Form Input Reliability | Bundle Impact | Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Base UI `Drawer`** (`@base-ui/react/drawer`) ([Docs](https://base-ui.com/react/components/drawer), [Releases](https://base-ui.com/react/overview/releases)) | **Actively maintained** (stable since `v1.3.0`, Mar 2026) · **MIT** | Swipe-to-dismiss (`SwipeArea`), `snapPoints`, nested stacking, indent effect | **Purpose-built:** ships `Drawer.VirtualKeyboardProvider` (`v1.5.0+`) for keyboard-aware focus & scroll management on iOS/Android | **Zero extra vendor** if already using `@base-ui/react` (shared dialog/focus core) | **Winner** — best combination of MIT licensing, mobile gesture craft, and iOS keyboard engineering |
| **Vaul** (`emilkowalski/vaul`) ([GitHub](https://github.com/emilkowalski/vaul)) | **Officially Unmaintained** (README notice; last release `v1.1.2`, Dec 2024) · **MIT** | Swipe-to-dismiss, snap points | **Known failure mode:** relies on `visualViewport` resize hacks that cause jumping, over-shooting, whitespace gaps, and locked scrolling on iOS Safari & standalone PWAs | ~12 kB gzipped + Radix Dialog peer dep | **Disqualified** — unmaintained with open iOS input bugs |
| **Base UI / Radix `Dialog` (CSS bottom-anchored sheet)** | Actively maintained · **MIT** | No swipe-to-dismiss drag physics (tap backdrop / close button / `Esc`) | **High reliability:** avoids custom touch-drag conflicts with iOS native scroll & text selection; still requires `16px` input font-size & `dvh` sizing | **Minimal** (reuses `Dialog` primitive) | **Strong Fallback / Desktop Companion** — ideal for desktop centered modals and as a safe fallback for long forms (`Catalog Submission`) |
| **Silk** (`@silk-hq/components`) ([silkhq.com](https://silkhq.com/), [npm](https://www.npmjs.com/package/@silk-hq/components)) | Actively maintained · **Proprietary Commercial License** (free for non-commercial/personal/NGO; commercial starts at **€299 one-time**, scales by org size; no template redistribution) | **Best-in-class:** CSS Scroll Snap + off-main-thread 120 fps spring physics, detents, nested sheets | **Excellent:** built specifically around native scrolling & virtual keyboard stability | Dedicated external package | **Not Recommended for v1** — proprietary license creates legal/cost friction if FragAddict ever monetizes or incorporates, and Base UI `Drawer` meets v1 needs under MIT |
| **React Aria `Modal` / Sheet** ([Docs](https://react-spectrum.adobe.com/react-aria/)) | Actively maintained · **Apache-2.0** | Requires pairing with `motion` (`domMax` +28 kB) for swipe detents | Strong `FocusScope` + Safari 17+ `usePress` fixes | Heavier (React Aria + `motion`) | **Overweight** for FragAddict's PH mobile JS budget |
| **Native `<dialog>` + CSS Scroll Snap** *(current prototype pattern)* | Browser standard · **0 kB JS** | Manual CSS/JS required for swipe gestures & detents | Good basic rendering, but lacks coordinated nested focus-traps, iOS background scroll lock, and cross-browser `::backdrop` animation consistency without custom JS | **0 kB JS** | **Insufficient alone** for 4 interactive form sheets + nested comboboxes, though useful inspiration for simple read-only overlays (e.g., OG Share Card preview) |

### 3.2 Practical Sheet Pattern for FragAddict
Use a single owned wrapper component (`ResponsiveSheet`) built on `@base-ui/react`:
- **Mobile (`< 768px`):** Renders `Drawer` wrapped in `Drawer.VirtualKeyboardProvider` with `SwipeArea` drag handle and bottom-anchored `100dvh`-safe scroll body. Enforce **`font-size: 16px`** on all `<input>` and `<textarea>` controls inside sheets to prevent iOS Safari auto-zoom from breaking viewport math.
- **Desktop (`>= 768px`):** Renders `Dialog` centered on screen (matching the calm architectural dialog in [prototype/index.html](../../prototype/index.html#L72-L137)).
- **Longer multi-field forms (`Catalog Submission`, `Post Rec Request`):** Prefer a single full-height snap point (`max-h-[92dvh]`) with internal scrollable body over multi-detent partial heights so iOS virtual keyboard expansion stays predictable.

---

## 4. Supporting Micro-Libraries (Luxury Perfumery Minimalism & PH Mobile Performance)

### 4.1 Icons: Editorial Hairline Weight vs. Bundle Efficiency
- **Primary sources:** [Phosphor Icons React](https://github.com/phosphor-icons/react), [Lucide](https://lucide.dev/), [Tabler Icons](https://tabler.io/icons), [Next.js `optimizePackageImports`](https://nextjs.org/docs/app/api-reference/config/next-config-js/optimizePackageImports).
- **Important Next.js barrel-file caveat:** All three libraries tree-shake unused icons in production builds, *but* importing from their root barrel files degrades Next.js dev HMR and serverless cold starts unless optimized via `experimental.optimizePackageImports`. Next.js optimizes `lucide-react` and `@tabler/icons-react` by default, whereas **`@phosphor-icons/react` must be explicitly added** to `next.config.ts` ([Next.js Docs](https://nextjs.org/docs/app/api-reference/config/next-config-js/optimizePackageImports)).
- **Comparison for Gallery Monochrome:**
  - **`@phosphor-icons/react` (Primary Recommendation):** Offers 6 optical weights (**Thin**, **Light**, **Regular**, **Bold**, **Fill**, **Duotone**) across 9,000+ icon variants. Setting `weight="light"` for quiet Gallery Monochrome chrome (search, close, filter, share, edit) and `weight="fill"` for active states (saved `Shelf` check, active rating star, selected mobile bottom-nav tab) matches luxury perfumery editorial restraint far better than thick 2px SaaS strokes. Crucially, `@phosphor-icons/react/ssr` provides zero-context Server Component exports so icons inside RSC routes (`/`, `/fragrances/[slug]`, `/@[handle]`) add **0 kB** to the client JS bundle.
  - **`lucide-react` (Runner-Up):** Clean, uniform geometric icons (~2,000+), zero config in Next.js `optimizePackageImports`, and default in `shadcn/ui`. Slightly utilitarian/SaaS out of the box, though passing `strokeWidth={1.5}` softens it considerably.
  - **`@tabler/icons-react`:** Huge catalog (~5,000+), built into Next.js default `optimizePackageImports`, but less cohesive optical weight pairing than Phosphor's Light/Fill system.
  - **Custom inline SVGs (Targeted Companion):** Hand-craft ~4–6 minimal domain marks (e.g., `Full Bottle` flacon, `Decant` atomizer vial, `Sample` card, `Shelf` nav icon, `Copilot` four-point star) directly as zero-dependency SVG components—matching the bespoke visual fidelity in [prototype/index.html](../../prototype/index.html#L52-L68).

### 4.2 Toasts & Micro-Confirmations
- **Primary sources:** [Base UI Toast](https://base-ui.com/react/components/toast), [npm: `sonner`](https://www.npmjs.com/package/sonner) (`v2.0.8`, ~9.2 kB gzipped), [npm: `@radix-ui/react-toast`](https://www.npmjs.com/package/@radix-ui/react-toast) (~11.5–12.8 kB gzipped).
- **FragAddict's actual toast needs:** Quiet, single-line feedback confirmations (*"Saved to @jelo.fragcom · Owned (Full Bottle)"*, *"Wearing Smoky Gourmand today"*, *"Copied https://fragaddict.ph/@jelo.fragcom"*), styled as a stark dark-ink Gallery Monochrome bar ([prototype/styles.css](../../prototype/styles.css#L3055-L3068)).
- **Recommendation:** Use **Base UI `Toast` (`@base-ui/react/toast`)**. It ships inside `@base-ui/react` (zero extra dependency, avoids adding `sonner`'s 9.2 kB gzipped), supports an imperative global toast manager (matching `toast("...")` ergonomics), exposes `--toast-index` for clean stacking, and requires zero CSS overrides to match Gallery Monochrome. Reserve **`sonner`** only if the team later wants multi-toast gesture-swipe physics without writing 30 lines of CSS.

### 4.3 Search, Autocomplete & `Rec Request` Fragrance Tagger Combobox
- **Primary sources:** [Base UI Combobox](https://base-ui.com/react/components/combobox), [GitHub: `pacocoursey/cmdk`](https://github.com/pacocoursey/cmdk) (`v1.1.x`), [React Aria ComboBox](https://react-spectrum.adobe.com/react-aria/).
- **FragAddict's two distinct search/selection patterns:**
  1. **Typo-tolerant `pg_trgm` catalog search & `Catalog Submission` dupe-target picker:** Async server-fetched results (`House` + `Fragrance` + `Concentration` + `Price Tier`) with debounced queries and keyboard navigation.
  2. **`Rec Request` reply tagger:** Multi-select combobox constrained to **1–3 tagged catalog `Fragrance`s** rendered as removable chips inside a reply form ([PRD §4.4](../PRD.md)).
- **Why Base UI `Combobox` & `Autocomplete` win cleanly over `cmdk`:**
  - **`cmdk` (`v1.1.x`, ~2–3 kB gzipped)** is a feature-frozen command-palette micro-library built for client-side fuzzy-filtered `⌘K` menus. Forcing `cmdk` into async `pg_trgm` server search + multi-select tag chips inside a mobile `Drawer` form fights its design and requires manual ARIA wiring (`shouldFilter={false}`, custom chip deletion, focus restoration).
  - **Base UI `Combobox`** natively supports multi-select chips (`ComboboxChips`), custom object mapping (`itemToStringValue`), async/controlled item lists (`createItems`), `InputGroup` + `Label` accessibility, and explicit fixes in `v1.9–v1.10` for **inline comboboxes nested inside `Drawer`s** ([Base UI Releases](https://base-ui.com/react/overview/releases)).

### 4.4 Motion, Bottle Lift, Mist-Ripple & A/B/C Shelf Transitions
- **Primary sources:** [Motion Bundle Size Docs (`LazyMotion` / `domAnimation`)](https://motion.dev/docs/react-reduce-bundle-size), [Safari 18.2+ View Transitions API support](https://motion.dev/docs/react-lazy-motion).
- **Bundle math on PH mobile networks:**
  - Standard `motion` (formerly `framer-motion`) import: **~33–34 kB gzipped** upfront.
  - `LazyMotion` + `m` + `domAnimation`: **~5–6 kB gzipped** initial + **~18 kB** async lazy chunk (basic animations/variants/exits).
  - `LazyMotion` + `domMax` (needed for `layoutId` shared-element bottle morphing or drag gestures): **~5–6 kB** initial + **~28 kB** async lazy chunk.
- **What FragAddict's animations actually are ([prototype/styles.css](../../prototype/styles.css)):**
  - **Bottle lift on hover/selection** (`transform: translateY(-5px)`, `220ms cubic-bezier(0.16, 1, 0.3, 1)`): Pure GPU-composited CSS transition (**0 kB JS**).
  - **Mist-ripple "Wear Today" spritz** (`.c-hero-stage.is-spritzing .c-mist-ring`): Pure CSS `@keyframes` (**0 kB JS**).
  - **Climate spotlight dimming & Night vitrine mood shift** (`data-mood="night"`, `.is-dimmed`): Pure CSS custom properties + opacity/background transitions (**0 kB JS**).
  - **A/B/C `Shelf` mode switching (Wall ↔ Tray ↔ Spotlight) and tapping a Wall bottle to open Spotlight (C):** **Native View Transitions API** (`document.startViewTransition` with `view-transition-name: bottle-${slug}`), now natively supported across Chrome, Edge, and **Safari 18.2+ (iOS & macOS)**, degrading gracefully to instant crisp state switches on older browsers (**0 kB JS**).
  - **`prefers-reduced-motion: reduce`:** Trivially honored globally in CSS.
- **Recommendation:** **Ship v1 with 0 kB motion JS** (pure CSS transitions/keyframes + progressive-enhancement View Transitions API + Base UI's native CSS-driven `Drawer`/`Dialog` animations). Only introduce `motion` (`LazyMotion` + `domAnimation`) post-v1 if user testing on mid-range PH Android devices shows a concrete need that native View Transitions cannot satisfy.

---

## 5. Concrete Architecture & Component Ownership Matrix for FragAddict

This matrix maps every confirmed v1 route, sheet, and surface in [PRD §4–§5](../PRD.md) to either a **Base UI Primitive** (scaffolded via `shadcn/ui --base base` and restyled to Gallery Monochrome) or a **Custom Bespoke Component** (hand-built RSC/Client component with pure Tailwind CSS v4).

| FragAddict Surface / Route | UI Element / Interaction | Ownership | Exact Primitive / Pattern | Rendering Boundary |
| :--- | :--- | :--- | :--- | :--- |
| **App Shell (Global)** | Sticky top header, 4-tab mobile PWA bottom nav (`Discover`, `Recs`, `Copilot`, `Shelf`) | **Custom Bespoke** | Semantic `<header>` / `<nav>` + `env(safe-area-inset-bottom)` + Phosphor Light/Fill or custom SVG icons | RSC shell + tiny active-route Client link |
| **Global Feedback** | Quiet dark-ink save/copy/spritz toast | **Library Primitive** | `@base-ui/react/toast` (`Toast.Provider`, `Toast.Viewport`) | Client root island |
| **Discover (`/`) & Catalog (`/catalog`)** | Instant search input + typo-tolerant `pg_trgm` live suggestions | **Library Primitive** | `@base-ui/react/autocomplete` (debounced `pg_trgm` query) | Client leaf |
| **Discover (`/`) & Catalog (`/catalog`)** | Tropical `Wear Context` horizontal filter chips, `Price Tier` & `House` origin selects, *Has Dupes / Is Dupe Of* toggle | **Hybrid** | Custom horizontal scroll chip strip (`<button aria-pressed>`) + `@base-ui/react/select` + `@base-ui/react/switch` | Client filter bar syncing URL searchParams (SSR results) |
| **Discover (`/`) & Catalog (`/catalog`)** | 2-col mobile / 4-col desktop specimen grid, bottle plinths, & typographic fallback specimen cards | **Custom Bespoke** | Pure Tailwind CSS v4 + R2 `<img>` cutouts (`mix-blend-mode: multiply` where curated) + editorial serif fallback frame + accord color strip | **100% RSC** (except quick `+` Shelf button) |
| **Fragrance Detail (`/fragrances/[slug]`)** | Hero specimen plinth, olfactory pyramid (Top/Heart/Base), proportional Main Accords bar, tropical `Wear Context` & Longevity/Projection bars | **Custom Bespoke** | Semantic HTML + Tailwind v4 editorial infographic bars (inspired by Parfumo/Nez, zero chart library overhead) | **100% RSC** |
| **Fragrance Detail (`/fragrances/[slug]`)** | `Inspired-By Link` (*Closeness* & *Performance vs. Original*) & `Similarity Vote` blocks | **Hybrid** | Custom bespoke comparison card + `@base-ui/react/tooltip` (info hint) + optimistic vote button | RSC shell + tiny Client vote control |
| **Fragrance Detail (`/fragrances/[slug]`)** | `Review` list with automatic `Ownership Badge`, *"Owned / Tried only"* toggle, and `Wear Context` filter | **Hybrid** | Custom editorial review rows + `@base-ui/react/switch` (`Owned / Tried only`) + `@base-ui/react/toggle-group` (`Wear Context`) | RSC initial list + Client filter controls |
| **House Detail (`/houses/[slug]`)** | `House` origin tier header, "Official House / Where to Sniff" non-commerce references, full `Fragrance` grid | **Custom Bespoke** | Pure Tailwind CSS v4 + shared `Fragrance` specimen grid | **100% RSC** |
| **Collector Shelf (`/@[handle]`)** | `Owned` / `Wishlist` / `Tried` status tabs & `Wall (A)` / `Tray (B)` / `Spotlight (C)` view switcher | **Library Primitive** | `@base-ui/react/tabs` (`Status`) + `@base-ui/react/toggle-group` (A/B/C mode) | Client state island |
| **Collector Shelf (`/@[handle]`)** | Physical **Wall (A)** multi-tier stone slabs, **Tray (B)** sculpted dish + archive rail, **Spotlight (C)** hero plinth + numbered rail + mist-ripple + `Decant` atomizer / `Sample` card / archival box | **Custom Bespoke** | Pure Tailwind CSS v4 + CSS custom properties (`--hero-aura`, `data-mood`) + View Transitions API (`view-transition-name`) | Client interactive stage (hydrated from RSC data) |
| **Collector Shelf (`/@[handle]`)** | Deterministic `Shelf` breakdown (dominant accords, `Wear Context` gaps, `Bottle Format` mix) | **Custom Bespoke** | Pure SQL/TypeScript computed metrics rendered as bespoke editorial bars | **100% RSC** |
| **Collector Shelf (`/@[handle]`)** | Shareable `next/og` Card Preview modal | **Library Primitive** | `@base-ui/react/dialog` + clipboard copy trigger | Client lazy-loaded modal |
| **Sheet 1: Add/Edit `Shelf Entry`** | 2-tap `Status` + `Bottle Format` segmented picker + strictly private note `<textarea>` | **Library Primitive** | `ResponsiveSheet` (`@base-ui/react/drawer` w/ `VirtualKeyboardProvider` on mobile; `Dialog` on desktop) + `@base-ui/react/toggle-group` | Client lazy-loaded sheet |
| **Sheet 2: Write/Edit `Review`** | 1–5 rating, multi-select `Wear Context`, Longevity & Projection pills, commentary `<textarea>` | **Library Primitive** | `ResponsiveSheet` (`Drawer` / `Dialog`) + `@base-ui/react/toggle-group` (single & multiple) + `@base-ui/react/field` | Client lazy-loaded sheet |
| **Sheet 3: `Catalog Submission`** | `House` / `Fragrance` inputs, `Concentration` select, optional `Inspired-By Link` search, photo upload | **Library Primitive** | `ResponsiveSheet` (`Drawer` / `Dialog`) + `@base-ui/react/select` + `@base-ui/react/combobox` (inline inside Drawer) + `@base-ui/react/form` | Client lazy-loaded sheet |
| **Sheet 4: Post `Rec Request`** | Prompt `<textarea>`, optional `Price Tier` / `Wear Context` / note filters, auto-attached `Shelf` preview | **Library Primitive** | `ResponsiveSheet` (`Drawer` / `Dialog`) + `@base-ui/react/select` + `@base-ui/react/toggle-group` | Client lazy-loaded sheet |
| **Rec Requests (`/recs`, `/recs/[id]`)** | Feed filter bar, attached requester `Shelf` snapshot, human reply form with **1–3 tagged catalog `Fragrance`s**, upvotes, "Picked / Helpful", 1-click `Wishlist` | **Hybrid** | **`@base-ui/react/combobox`** (multi-select `ComboboxChips` capped at 3 verified `Fragrance` IDs) + custom editorial thread layout | RSC thread + Client reply composer |
| **AI Copilot (`/copilot`)** | Tool switcher (`Shelf Audit`, `What to Wear Today`, `Vibe / Dupe Finder`), daily quota indicator (`5/day`), grounded `Fragrance` result cards, sparse-match bridge to `Rec Request` | **Hybrid** | `@base-ui/react/tabs` + `@base-ui/react/progress` (or `Meter` for quota) + Vercel AI SDK streaming + bespoke catalog-linked result cards | Client workspace |
| **Auth & Onboarding (`/login`)** | Better Auth Google/Email sign-in, `@handle` claim, "Add 3 scents to `Shelf`" onboarding picker | **Hybrid** | `@base-ui/react/form` + `@base-ui/react/field` + `@base-ui/react/combobox` | Client form |
| **Admin Moderation (`/admin`)** | Role-gated pending `Catalog Submission` queue (approve/edit/reject/merge duplicate) & flagged content queue | **Library Primitive** | `shadcn/ui` Base UI `Table` + `Dialog`/`AlertDialog` (merge confirmation) + `Combobox` (merge target canonical `Fragrance`) + `Tabs` | Client admin route (code-split away from public bundle) |

---

## 6. Final Recommended Stack, Bundle Budget & Governance

### 6.1 Exact Package Manifest (Primary Recommendation)

```json
{
  "dependencies": {
    "@base-ui/react": "^1.10.0",
    "@phosphor-icons/react": "^2.1.7",
    "clsx": "^2.1.1",
    "tailwind-merge": "^3.0.0",
    "class-variance-authority": "^0.7.1"
  },
  "devDependencies": {
    "tailwindcss": "^4.0.0",
    "tw-animate-css": "^1.2.0"
  }
}
```

**Required `next.config.ts` optimization:**
```ts
const nextConfig = {
  experimental: {
    optimizePackageImports: ["@phosphor-icons/react", "@base-ui/react"],
  },
};
```
*(Use `@phosphor-icons/react/ssr` inside React Server Components, and add `isolation: isolate` on the root app wrapper in `app/layout.tsx` per [Base UI Quick Start](https://base-ui.com/react/overview/quick-start).)*

### 6.2 Estimated Client JS Footprint on Philippine Mobile Networks
Because FragAddict is **public-first** (zero login required to browse `/`, `/catalog`, `/fragrances/[slug]`, `/houses/[slug]`, `/@[handle]`, `/recs`) and Next.js App Router streams Server Components by default, client JS stays sharply partitioned by route:

| Route Category | Active Client UI Libraries Loaded | Estimated Incremental UI Library JS (Gzipped) | Notes for PH Mobile (3G/4G) |
| :--- | :--- | :--- | :--- |
| **Public SSR Landing & Detail** (`/`, `/fragrances/[slug]`, `/houses/[slug]`) | Base UI `Toast` + lazy-imported `Drawer` (only hydrated on `+ Shelf` tap) + small filter controls (`Select`/`Switch`) | **~12–22 kB** initial *(+~18–25 kB deferred on first sheet tap via `next/dynamic`)* | Spec grids, olfactory pyramids, `Wear Context` bars, and Phosphor `/ssr` icons ship **0 kB client JS**. |
| **Public Shareable `Shelf`** (`/@[handle]`) | Base UI `Tabs` + `ToggleGroup` + CSS-only Wall/Tray/Spotlight transitions + lazy `Dialog` (OG preview) | **~10–18 kB** initial | Zero `motion` bundle; physical shelf styling and View Transitions are pure CSS. |
| **Interactive Authenticated Flows** (`/recs/[id]`, `/copilot`, Creation Sheets) | Base UI `Drawer` (`VirtualKeyboardProvider`) + `Combobox` (`ComboboxChips`) + `Form`/`Field` | **~30–48 kB** total UI primitives (shared cached chunks across routes) | Roughly **40–65% lighter** than Material UI / Chakra v3 / unoptimized HeroUI + `motion` stacks. |
| **Admin Moderation** (`/admin`) | Base UI `AlertDialog`, `Combobox`, `Tabs`, owned `Table` | Code-split exclusively to `/admin` | **0 kB impact** on public `Collector` routes. |

### 6.3 Migration & Lock-In Risk Assessment
- **Low styling lock-in:** All visual code lives as owned Tailwind CSS v4 utility classes and Gallery Monochrome CSS custom properties inside `src/components/ui/` and `src/app/globals.css`. No proprietary theme provider, runtime CSS-in-JS compiler, or external stylesheet overrides.
- **Low primitive lock-in:** `@base-ui/react` is MIT-licensed, backed by MUI + original Radix/Floating UI authors, and is now the **default primitive layer of `shadcn/ui`** (since July 2026). Even if a single primitive ever needed swapping (e.g., replacing one widget with React Aria), it is isolated behind our owned wrapper in `src/components/ui/`.
- **Avoided lock-in traps:**
  - Zero reliance on unmaintained **Vaul**.
  - Zero proprietary commercial licensing risk from **Silk** (`€299+`).
  - Zero runtime Emotion lock-in (**Chakra UI v3**, **MUI v7**) or dual styling engines (**Mantine**, **Park UI**).

### 6.4 Runner-Up Alternative (If Team Strongly Prefers Legacy Radix Familiarity)
If engineers have deep muscle memory with Radix's `asChild` API and prefer a conservative fallback:
- **Stack:** Unified `radix-ui` (`v1.8.4+`) + `shadcn/ui` (`-b radix`) + `sonner` (`v2.0.8`) + `lucide-react` (`strokeWidth={1.5}`) + **custom CSS bottom-anchored `radix-ui/dialog` sheets** (strictly avoiding Vaul).
- **Trade-off vs. Primary Recommendation:** Requires sourcing or hand-building a multi-select async `Combobox` for `Rec Request` tagging and `Catalog Submission` dupe linking, carries `react-remove-scroll` iOS Safari quirks, lacks native swipe-to-dismiss mobile sheets with `VirtualKeyboardProvider`, and adds ~9.2 kB extra for `sonner`.

### 6.5 Does This Warrant a New ADR in `docs/adr/`?
**Yes — recommended as `docs/adr/0006-ui-primitives-and-component-architecture.md` (after `DESIGN.md` is locked).**  
While [ADR-0004](../adr/0004-core-web-and-data-stack.md) locked Next.js App Router + Tailwind CSS, it intentionally left the component primitive, mobile sheet, icon, and motion layers open pending visual prototype validation (PRD §8 Q13a–Q13c). Recording a concise ADR once `DESIGN.md` is finalized prevents three real downstream regressions during implementation:
1. Contributors accidentally installing unmaintained `vaul` or `cmdk` via stale tutorials.
2. Introducing heavy pre-styled SaaS kits or `motion` (`domMax`) onto public SSR routes, eroding PH mobile load budgets.
3. Styling drift away from Gallery Monochrome by pasting unedited `shadcn/ui` defaults without tokenizing through `@theme inline`.

---

## Primary Sources Cited

- **Base UI:** [base-ui.com](https://base-ui.com/) · [Releases (`v1.0.0`–`v1.10.0`)](https://base-ui.com/react/overview/releases) · [Quick Start (`isolation: isolate`)](https://base-ui.com/react/overview/quick-start) · [Drawer Docs](https://base-ui.com/react/components/drawer) · [Combobox Docs](https://base-ui.com/react/components/combobox) · [Toast Docs](https://base-ui.com/react/components/toast) · [GitHub: `mui/base-ui`](https://github.com/mui/base-ui) · [npm: `@base-ui/react`](https://www.npmjs.com/package/@base-ui/react)
- **shadcn/ui:** [ui.shadcn.com](https://ui.shadcn.com/) · [Changelog (Base UI default, Jul 2026)](https://ui.shadcn.com/docs/changelog) · [Tailwind CSS v4 Guide](https://ui.shadcn.com/docs/tailwind-v4) · [Base UI Components](https://ui.shadcn.com/docs/components/base)
- **Radix UI:** [radix-ui.com/primitives](https://www.radix-ui.com/primitives) · [Releases](https://www.radix-ui.com/primitives/docs/overview/releases) · [GitHub: `radix-ui/primitives`](https://github.com/radix-ui/primitives) · [npm: `radix-ui`](https://www.npmjs.com/package/radix-ui)
- **React Aria Components:** [react-spectrum.adobe.com/react-aria](https://react-spectrum.adobe.com/react-aria/) · [SSR & Locale Optimization](https://react-spectrum.adobe.com/react-aria/ssr.html) · [Styling & Tailwind Plugin](https://react-spectrum.adobe.com/react-aria/styling.html) · [npm: `react-aria-components`](https://www.npmjs.com/package/react-aria-components)
- **Other Headless Primitives:** [Ark UI (`@ark-ui/react`)](https://ark-ui.com/) · [npm: `@ark-ui/react`](https://www.npmjs.com/package/@ark-ui/react) · [Ariakit](https://ariakit.org/) · [npm: `@ariakit/react`](https://www.npmjs.com/package/@ariakit/react) · [Headless UI](https://headlessui.com/) · [npm: `@headlessui/react`](https://www.npmjs.com/package/@headlessui/react)
- **Pre-Styled / Hybrid Systems:** [Mantine v8](https://mantine.dev/) · [HeroUI v3](https://www.heroui.com/) · [Chakra UI v3](https://www.chakra-ui.com/) · [npm: `@chakra-ui/react`](https://www.npmjs.com/package/@chakra-ui/react) · [Park UI](https://park-ui.com/) · [daisyUI v5](https://daisyui.com/) · [Material UI v7](https://mui.com/material-ui/)
- **Bottom Sheets & Drawers:** [GitHub: `emilkowalski/vaul` (Unmaintained notice)](https://github.com/emilkowalski/vaul) · [Silk (`@silk-hq/components`)](https://silkhq.com/) · [npm: `@silk-hq/components`](https://www.npmjs.com/package/@silk-hq/components)
- **Icons, Toasts, Combobox & Motion:** [Phosphor Icons React](https://github.com/phosphor-icons/react) · [Lucide](https://lucide.dev/) · [Tabler Icons](https://tabler.io/icons) · [Next.js `optimizePackageImports`](https://nextjs.org/docs/app/api-reference/config/next-config-js/optimizePackageImports) · [npm: `sonner`](https://www.npmjs.com/package/sonner) · [GitHub: `pacocoursey/cmdk`](https://github.com/pacocoursey/cmdk) · [Motion `LazyMotion` & Bundle Size Docs](https://motion.dev/docs/react-reduce-bundle-size)
