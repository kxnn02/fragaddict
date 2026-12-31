---
name: Halimuyak
description: Beli OS design system for Halimuyak — a Philippines-first fragrance catalog, Collector Shelf, and community recommendation platform (strictly non-ecommerce).
colors:
  beli-bg: "#FFFFFF"
  beli-surface: "#F5F8F8"
  beli-surface-2: "#ECF2F2"
  beli-border: "#E2E9EA"
  beli-border-strong: "#CBD7D9"
  beli-ink: "#11181C"
  beli-ink-2: "#4A575D"
  beli-ink-3: "#68767C"
  beli-teal: "#0E5B63"
  beli-teal-hover: "#09454B"
  beli-teal-soft: "#E7F2F3"
  beli-teal-border: "#C1DDE0"
  score-high: "#16794B"
  score-high-bg: "#ECF8F1"
  score-mid: "#B4620A"
  score-mid-bg: "#FDF5E8"
  score-low: "#C03A2B"
  score-low-bg: "#FDEEEE"
typography:
  display:
    fontFamily: "Peso Sans, Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Peso Sans, Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Peso Sans, Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Peso Sans, Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "Peso Sans, Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "0.01em"
  numeric:
    fontFamily: "Peso Sans, DM Mono, ui-monospace, monospace"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "0em"
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.beli-teal}"
    textColor: "{colors.beli-bg}"
    rounded: "{rounded.pill}"
    padding: "10px 18px"
  button-secondary:
    backgroundColor: "{colors.beli-bg}"
    textColor: "{colors.beli-ink}"
    rounded: "{rounded.pill}"
    padding: "9px 16px"
  segmented-control:
    backgroundColor: "{colors.beli-surface-2}"
    textColor: "{colors.beli-ink-2}"
    rounded: "{rounded.pill}"
    padding: "3px"
  score-ring:
    backgroundColor: "{colors.score-high-bg}"
    textColor: "{colors.score-high}"
    rounded: "{rounded.pill}"
    padding: "0"
  bottle-plinth:
    backgroundColor: "{colors.beli-surface}"
    rounded: "{rounded.md}"
    padding: "12px"
  quick-shelf-toggle:
    backgroundColor: "{colors.beli-bg}"
    textColor: "{colors.beli-ink}"
    rounded: "{rounded.pill}"
    padding: "0"
---

# Design System: Halimuyak (Beli OS)

## Overview

**Creative North Star: "Beli OS for Philippine Fragrance Collectors"**

Halimuyak is a Philippines-first fragrance catalog, Collector Shelf, and community recommendation platform — strictly non-ecommerce. Built in **Operate mode**, the visual world is **Beli OS**: crisp pure white iOS surfaces (`#FFFFFF`), stepped cool-mist bottle plinths (`#F5F8F8`), disciplined `1px` hairline borders (`#E2E9EA`), Beli Teal (`#0E5B63`) for primary actions and active states, semantic circular Score Rings (`>= 8.5` emerald, `6.5–8.4` amber, `< 6.5` crimson), and `Plus Jakarta Sans` paired with `DM Mono` strictly for tabular numeric telemetry.

**Key Characteristics:**
- **Pure white iOS clarity:** `#FFFFFF` primary canvas and `#F5F8F8` stepped bottle plinths maximize legibility in bright Manila daylight while keeping white-label Filipino and clear-glass bottles cleanly separated from the page.
- **Single-declaration elevation:** Crisp `1px solid #E2E9EA` borders define cards, list rows, and grouped panels; never stack wide soft drop shadows under `1px` borders.
- **Semantic Score Rings:** Compact circular badges with `DM Mono` `tabular-nums` ratings let collectors scan ranked leaderboards, house rosters, and tropical climate scores in under a second.
- **Native-feeling mobile PWA ergonomics:** 5-tab iOS bottom navigation (`Discover`, `Catalog`, `Recs`, `Copilot`, `Shelf`) with safe-area padding, `40–44px` touch targets, `>= 16px` mobile inputs, `touch-action: manipulation`, and pointer-gated hover states.
- **Strictly non-ecommerce:** Zero carts, checkout buttons, or affiliate banners; `Price Tier` (`₱`–`₱₱₱₱`) stays quiet tabular metadata.

## Colors

### Surfaces & Borders
- **Canvas (`--beli-bg`):** `#FFFFFF` — primary page, list, and card canvas.
- **Stepped Plinth (`--beli-surface`):** `#F5F8F8` — bottle plinths, grouped containers, and search inputs.
- **Segmented Track (`--beli-surface-2`):** `#ECF2F2` — iOS segmented control tracks and secondary hover fills.
- **Hairline (`--beli-border`):** `#E2E9EA` — primary `1px` dividers and card borders.
- **Strong Hairline (`--beli-border-strong`):** `#CBD7D9` — interactive input and secondary button borders.

### Ink & Brand Accent
- **Primary Ink (`--beli-ink`):** `#11181C` — headings, body copy, and primary values (`>= 15:1` on `#FFFFFF`).
- **Secondary Ink (`--beli-ink-2`):** `#4A575D` — secondary copy and metadata (`>= 7.5:1` on `#FFFFFF`).
- **Muted Ink (`--beli-ink-3`):** `#68767C` — tertiary labels, timestamps, and placeholders (`>= 4.6:1` on `#FFFFFF`).
- **Beli Teal (`--beli-teal`):** `#0E5B63` — primary brand accent for active pills, primary CTAs, saved shelf states, and focus rings (`>= 7.6:1` with `#FFFFFF`).
- **Beli Teal Hover (`--beli-teal-hover`):** `#09454B` — hover and pressed state for primary CTAs.
- **Beli Teal Soft (`--beli-teal-soft`):** `#E7F2F3` — active navigation tints and soft accent tags.
- **Beli Teal Border (`--beli-teal-border`):** `#C1DDE0` — highlighted container borders.

### Semantic Score Rings & Status
- **Score High (`--score-high` / `--score-high-bg`):** `#16794B` / `#ECF8F1` — score rings `>= 8.5` and verified Ownership Badges.
- **Score Mid (`--score-mid` / `--score-mid-bg`):** `#B4620A` / `#FDF5E8` — score rings `6.5–8.4` and Pending submission badges.
- **Score Low (`--score-low` / `--score-low-bg`):** `#C03A2B` / `#FDEEEE` — score rings `< 6.5`, destructive actions, and duplicate alerts.

### Named Rules
**The Stepped Plinth Rule.** Every photographed bottle sits on `#F5F8F8` (`--beli-surface`) with `mix-blend-mode: multiply` (for white-studio cutouts) or native alpha (for transparent PNG/WebP). Never add `transform`, `opacity < 1`, or `z-index` on a wrapper containing a `mix-blend-mode: multiply` bottle `<img>`.

**The Single-Job Semantic Rule.** Beli Teal (`#0E5B63`) marks primary actions and active selections; Score High/Mid/Low appear strictly on Score Rings, ownership trust badges, pending states, and error/duplicate alerts.

## Typography

- **UI Sans:** `Plus Jakarta Sans` (`400`, `500`, `600`, `700`, `800`) paired with self-hosted `Peso Sans` (`U+20B1`) so `₱` always renders cleanly. Tight display tracking (`-0.025em`, floor `-0.04em`), fixed `rem` scale for Operate mode.
- **Numeric Telemetry Only:** `DM Mono` (`400`, `500`) with `font-variant-numeric: tabular-nums` strictly on Score Rings, leaderboard ranks, peso tiers, climate scores, and quota counters — never as decorative prose, kickers, or eyebrows.
- **Mobile Input Floor:** Every `<input>`, `<textarea>`, and `<select>` uses `>= 16px` font-size on mobile to prevent iOS Safari auto-zoom.

## Layout & Navigation

- **Mobile-first PWA shell (`390px` baseline):** Sticky frosted top header (`Halimuyak` + compact collector actions) and fixed 5-tab iOS bottom navigation (`Discover`, `Catalog`, `Recs`, `Copilot`, `Shelf`) respecting `env(safe-area-inset-bottom)`.
- **Desktop breakpoint (`820px+`, max container `1200px`):** Bottom tab bar hides; inline top navigation bar activates in the sticky header with subtle pill/underline active indicator.
- **Wrapping chips:** Filter chip rows wrap cleanly (`flex-wrap: wrap`, `gap: 8px`) without clipping controls.
- **Touch ergonomics:** Minimum `40px–44px` tap targets on mobile controls, `>= 8px` gap between adjacent targets, `touch-action: manipulation`, `-webkit-tap-highlight-color: transparent`.

## Motion & Craft

- **Curves:** `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)`, `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)`.
- **Durations:** Press feedback `100–160ms` (`scale(0.97)` on `:active`), UI state transitions `150–250ms`, drawers/sheets `200–350ms`.
- **Gating:** All `:hover` effects live inside `@media (hover: hover) and (pointer: fine)`; all motion degrades gracefully under `@media (prefers-reduced-motion: reduce)`.
- **Zero layout shift (CLS):** Fixed aspect ratios on plinths, `tabular-nums` on dynamic counters/scores, reserved header/nav heights, and no bolding/border jumps on hover.

## Shared Beli OS Primitives

1. **`ScoreRing` (`src/components/ui/ScoreRing.tsx`):** Circular semantic score ring (`sm | md | lg`) mapping scores `>= 8.5` (`high`), `6.5–8.4` (`mid`), `< 6.5` (`low`), or unrated (`empty`) in `DM Mono` `tabular-nums`.
2. **`BeliPlinth` (`src/components/ui/BeliPlinth.tsx`):** `#F5F8F8` stepped bottle plinth enforcing `mix-blend-mode: multiply` with zero isolating wrapper styles and clean typographic specimen fallback.
3. **`SegmentedControl` (`src/components/ui/SegmentedControl.tsx`):** iOS-style pill track (`#ECF2F2`) with pure white elevated active segment (`#FFFFFF`) and keyboard-accessible tab/radio semantics.
4. **`QuickShelfToggle` (`src/components/ui/QuickShelfToggle.tsx`):** 40–44px tactile `+ / ✓` circular toggle in Beli Teal with instant press feedback and Base UI Toast confirmation.
5. **`ChipRow` (`src/components/ui/ChipRow.tsx`):** Wrapping pill/chip collection (`flex-wrap: wrap`, `gap: 8px`) with active Beli Teal pill state.
6. **`ResponsiveSheet` (`src/components/ui/ResponsiveSheet.tsx`):** Owned Base UI `Drawer` (mobile `< 768px`) / `Dialog` (desktop `>= 768px`) kept mounted on close.

## Do's and Don'ts

### Do:
- **Do** use `#FFFFFF` canvas, `#F5F8F8` stepped plinths, `#E2E9EA` hairlines, and `#0E5B63` Beli Teal primary accents consistently across all 9 routes.
- **Do** use `@phosphor-icons/react` (`weight="light"` default, `"fill"` active; never `weight="bold"`).
- **Do** keep `PublicShelfEntry` and public `/recs` snapshots strictly free of `privateNote`.
- **Do** keep `Price Tier` (`₱`–`₱₱₱₱`) quiet tabular metadata with zero ecommerce chrome.

### Don't:
- **Don't** add `transform`, `opacity < 1`, or `z-index` on a wrapper containing a `mix-blend-mode: multiply` bottle `<img>`.
- **Don't** add kickers/eyebrows above headings, decorative section numbers, emojis as icons, or one-sided border accent bars.
- **Don't** use `DM Mono` for prose or labels; reserve it strictly for numeric telemetry.
- **Don't** unmount or change React `key` on `ResponsiveSheet` on close.
