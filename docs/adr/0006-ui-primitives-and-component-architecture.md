# UI primitives and component architecture

FragAddict uses **`@base-ui/react`** (MIT) paired with selective owned-code components via **`shadcn/ui` (`--base base`, Tailwind CSS v4)**, **`@phosphor-icons/react`** (`weight="light"` / `"fill"`), and **0 kB CSS-first motion** for interactive plumbing, while keeping all signature perfumery surfaces (Catalog `1px` specimen grid, typographic fallback cards, tropical `Wear Context` telemetry, `Inspired-By Link` blocks, and the **A/B/C physical `Shelf`**) 100% custom-built.

## Considered Options

- **Radix UI (`radix-ui`) + `vaul` + `cmdk` + `sonner`**: Familiar ecosystem, but `vaul` is officially unmaintained (last release Dec 2024) with open iOS Safari keyboard-jump bugs affecting form-bearing mobile sheets, and Radix still lacks native `Drawer`, `Combobox`, and `Autocomplete` primitives.
- **Silk (`@silk-hq/components`) for mobile sheets**: Technically strong off-main-thread swipeable sheets, but requires a proprietary commercial license (€299+ scaling by org size), which breaks our lean MVP unit economics.
- **React Aria Components**: Gold-standard accessibility, but ships 30+ i18n locale dictionaries (~20–30 kB+ gzipped baseline) unless stripped via custom bundler plugins, adding unnecessary payload on Philippine mobile networks.
- **Pre-styled component frameworks (Chakra UI v3, MUI, Mantine, HeroUI, Park UI, daisyUI)**: Introduce runtime CSS-in-JS dependencies (e.g., `@emotion/react` in Chakra v3) or opinionated SaaS aesthetics that fight our **Gallery Monochrome** design system (`DESIGN.md`).

## Consequences

- One unified primitive dependency (`@base-ui/react`) covers **mobile swipeable `Drawer`** (with `Drawer.VirtualKeyboardProvider` for our 4 mobile creation sheets), **`Dialog`**, **`Autocomplete`** (typo-tolerant `pg_trgm` catalog search), **`Combobox` (`ComboboxChips`)** (tagging 1–3 catalog `Fragrance`s in `Rec Request` replies), **`Tabs`**, **`Select`**, and **`Toast`**.
- All 4 creation flows (`Add/Edit Shelf Entry`, `Write/Edit Review`, `Catalog Submission`, `Post Rec Request`) share a single owned `ResponsiveSheet` component (`Drawer` `< 768px`, `Dialog` `>= 768px`), lazy-loaded on interaction via `next/dynamic` with `>= 16px` input font sizes to prevent iOS Safari auto-zoom.
- Keep `ResponsiveSheet` mounted across `open: true -> false` (reset draft form state on open, never via a volatile React `key` on `ResponsiveSheet`) to preserve Base UI `[data-ending-style]` close animations and focus restoration.
- Render `Drawer.SwipeArea` and `Drawer.VirtualKeyboardProvider` inside `Drawer.Root` context, and keep Phosphor icons strictly `weight="light"` (default) / `"fill"` (fillable active states), never `weight="bold"`.
- `@phosphor-icons/react` must be explicitly added to `experimental.optimizePackageImports` in `next.config.ts` and imported via `@phosphor-icons/react/ssr` inside React Server Components to keep public PH mobile bundles lean (~10–22 kB gzipped incremental UI library JS).
