---
name: FragAddict
description: Gallery Monochrome design system for a Philippines-first fragrance catalog and physical Collector Shelf PWA.
colors:
  alabaster-ground: "#F7F6F3"
  paper-surface: "#FCFBF9"
  stone-plinth: "#ECEAE4"
  limestone-slab: "#DFD9CC"
  hairline-rule: "#DDDAD1"
  hairline-strong: "#C5C1B6"
  carbon-ink: "#141413"
  slate-ink: "#52504B"
  stone-muted: "#6C6962"
  botanical-trust-bg: "#E7EEE9"
  botanical-trust-ink: "#1C4A38"
  heat-sienna: "#8E4A2B"
  office-teal: "#2A5B63"
  night-plum: "#4B3D5C"
  rain-sage: "#3E5A53"
  vitrine-night: "#1D1C1A"
  pending-sand-bg: "#F4EFE3"
  pending-ochre-ink: "#6B4D18"
typography:
  display:
    fontFamily: "Peso Serif, Baskervville, Georgia, serif"
    fontSize: "2.125rem"
    fontWeight: 400
    lineHeight: 1.1
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "Peso Serif, Baskervville, Georgia, serif"
    fontSize: "1.75rem"
    fontWeight: 400
    lineHeight: 1.12
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Peso Serif, Baskervville, Georgia, serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "0em"
  body:
    fontFamily: "Peso Sans, Hanken Grotesk, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "Peso Sans, Hanken Grotesk, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.06em"
rounded:
  none: "0px"
  slab: "2px"
  xs: "4px"
  sm: "6px"
  md: "10px"
  lg: "12px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "36px"
components:
  button-primary:
    backgroundColor: "{colors.carbon-ink}"
    textColor: "{colors.alabaster-ground}"
    rounded: "{rounded.sm}"
    padding: "9px 15px"
  button-secondary:
    backgroundColor: "{colors.paper-surface}"
    textColor: "{colors.carbon-ink}"
    rounded: "{rounded.sm}"
    padding: "8px 13px"
  pill-tab:
    backgroundColor: "{colors.paper-surface}"
    textColor: "{colors.slate-ink}"
    rounded: "{rounded.pill}"
    padding: "6px 14px"
  pill-tab-active:
    backgroundColor: "{colors.carbon-ink}"
    textColor: "{colors.alabaster-ground}"
    rounded: "{rounded.pill}"
    padding: "6px 14px"
  search-input:
    backgroundColor: "{colors.paper-surface}"
    textColor: "{colors.carbon-ink}"
    rounded: "{rounded.sm}"
    height: "42px"
    padding: "0 36px 0 38px"
  specimen-plinth:
    backgroundColor: "{colors.stone-plinth}"
    rounded: "{rounded.none}"
    padding: "18px 14px"
  ownership-badge:
    backgroundColor: "{colors.botanical-trust-bg}"
    textColor: "{colors.botanical-trust-ink}"
    rounded: "{rounded.xs}"
    padding: "2px 7px"
---

# Design System: FragAddict

## Overview

**Creative North Star: "The Gallery Plinth"**

FragAddict is built as a calm, architectural gallery space for perfume bottles and olfactory truth—not an ad-cluttered encyclopedia and not an ecommerce storefront. Because real fragrances span every liquid and flacon color imaginable (ruby glass, cobalt blue, golden amber, matte black, clear Filipino apothecary cylinders), the interface itself stays strictly **Gallery Monochrome**: warm alabaster walls, stepped limestone plinths, crisp hairline rules, and deep carbon ink. Color enters only where the subject earns it—inside real bottle photography, muted olfactory accord strips, verified trust badges, and tropical `Wear Context` telemetry.

The visual language explicitly rejects three category traps: early-2000s ad-saturated database tables (Fragrantica), generic dark-mode SaaS dashboards with glowing accents, and AI-generated beige travertine luxury clichés where identical stock bottles float inside soft-shadowed rounded boxes. Every surface stays grounded in physical daylight readability for Philippine mobile browsers while giving collectors a living, tactile **A/B/C Shelf** experience (Floating Vanity Wall, Sculpted Vanity Tray, and Hero Plinth Spotlight).

**Key Characteristics:**
- **Versatile light-first Gallery Monochrome:** Warm alabaster (`#F7F6F3`) and stepped stone plinths (`#ECEAE4`) eliminate glare in Manila sunlight and keep white-label Filipino bottles cleanly separated from the page.
- **Architectural `1px` catalog discipline:** Edge-to-edge hairline rules (`#DDDAD1`) replace floating card soup and heavy box shadows on `Discover` and `Catalog`.
- **Parity between bottle photos and typographic specimens:** Missing photography never renders as a broken icon; photo-less `Fragrance`s become crisp archival specimen cards on grids and upright perfume boxes on physical shelves.
- **Living physical `Shelf` modes:** Collectors switch seamlessly across **Wall (A)**, **Tray (B)**, and **Spotlight (C)** with pixel-trimmed real cutouts, distinct `10ml` glass atomizers, and `2ml` folded sample cards.
- **Single signature theme in v1:** Light Gallery Monochrome across all screens, with a localized backlit dark vitrine (`#1D1C1A`) reserved solely for the interactive `Night Out / Date` climate spotlight on the physical `Shelf`.

## Colors

A restrained warm-neutral architectural monochrome palette where real perfume flacons and semantic tropical data carry the only deliberate chroma.

### Primary & Action
- **Carbon Ink** (`#141413`): Primary text, active navigation indicators, active filter pills, and primary action fills (`Add to Shelf`, `Full Detail`).
- **Alabaster Ground** (`#F7F6F3`): Primary page canvas and inverse ink on Carbon Ink controls.

### Neutral Surfaces & Rules
- **Paper Surface** (`#FCFBF9`): Elevated crisp cards, inputs, drawers, modals, and upright archival specimen boxes.
- **Stone Plinth** (`#ECEAE4`): Recessed bottle photography plinths on `Discover`, `Fragrance Detail`, and `OG` share cards so clear glass and white-label Filipino bottles never wash out.
- **Limestone Slab** (`#DFD9CC`): Floating shelf slabs, sculpted vanity tray body, and hero spotlight plinth surfaces.
- **Hairline Rule** (`#DDDAD1`): `1px` architectural grid dividers, header/nav borders, and ledger separators.
- **Hairline Strong** (`#C5C1B6`): Interactive control borders, secondary buttons, and framed typographic specimen borders.
- **Slate Ink** (`#52504B`): Body prose, descriptions, and secondary metadata (maintains `>= 7:1` contrast on Alabaster Ground).
- **Stone Muted** (`#6C6962`): Tertiary labels, tracked house names, vote counts, and timestamps (`>= 4.8:1` on Alabaster Ground).
- **Vitrine Night** (`#1D1C1A`): Localized recessed dark alcove wall activated exclusively when the collector toggles the `Night Out / Date` climate spotlight on the physical `Shelf`.

### Semantic & Tropical Telemetry
- **Botanical Trust Background** (`#E7EEE9`) & **Botanical Trust Ink** (`#1C4A38`): Automatic `Ownership Badge`s (`Owned Full Bottle`, `Owned Decant`, `Tried`), verified `Inspired-By Link` pills, and live `Paired Dupe` callouts.
- **Heat Sienna** (`#8E4A2B`): `Commute / Heat` tropical consensus bar fill.
- **Office Teal** (`#2A5B63`): `Aircon / Office` tropical consensus bar fill.
- **Night Plum** (`#4B3D5C`): `Night Out / Date` tropical consensus bar fill.
- **Rain Sage** (`#3E5A53`): `Rainy / Cool` tropical consensus bar fill.
- **Pending Sand Background** (`#F4EFE3`) & **Pending Ochre Ink** (`#6B4D18`): Owner-only `Pending` `Catalog Submission` seals, private notes, and transparent `needsSpotCheck` notices.

### Named Rules
**The Liquid Carries the Color Rule.** Never tint navigation chrome, page backgrounds, or inactive borders with decorative brand hues; monochrome stone exists so amber, crimson, cobalt, and clear glass bottles never clash.

**The Stepped Plinth Rule.** Never place white-label or clear-glass bottle cutouts on pure `#FFFFFF`; every photographed bottle must sit on Stone Plinth (`#ECEAE4`) or Limestone Slab (`#DFD9CC`) so its silhouette reads clearly at thumbnail scale.

**The Single-Job Semantic Rule.** Botanical Trust (`#1C4A38`), Pending Ochre (`#6B4D18`), and the four tropical telemetry inks appear strictly on their assigned data signals—never as decorative buttons or marketing badges.

## Typography

**Title & Display Font:** `Baskervville` (fallback: `Georgia, serif`) — classic literary print serif reserved strictly for `Fragrance` names, `@handle` headings, archival specimen titles, and italic private notes.
**UI & Body Font:** `Hanken Grotesk` (fallback: `-apple-system, BlinkMacSystemFont, sans-serif`) — disciplined architectural neo-grotesk carrying all navigation, buttons, search inputs, filter pills, descriptions, and tabular telemetry (`font-variant-numeric: tabular-nums`).

### Hierarchy
- **Display** (`Baskervville` 400, `34px` / `2.125rem`, line-height `1.1`, tracking `-0.015em`): Hero `Fragrance` title on `Spotlight (C)` and `Fragrance Detail` desktop.
- **Headline** (`Baskervville` 400, `23px` mobile / `28px` desktop, line-height `1.12`, tracking `-0.01em`): Collector `@handle` header and sheet/dialog titles.
- **Title** (`Baskervville` 400, `17px` / `1.0625rem`, line-height `1.2`, tracking `0em`): `Fragrance` specimen names in `Discover` cards, `Inspired-By Link` rows, and `Full Archive` cards.
- **Body** (`Hanken Grotesk` 400, `14px` / `0.875rem`, line-height `1.5`, max measure `68ch`): Descriptions, `Review` commentary, `Where to Sniff` info, and `Collector` bios.
- **Label** (`Hanken Grotesk` 600, `11px` / `0.6875rem`, line-height `1.2`, tracking `0.06em`, uppercase): `House` names, tier headings (`DAILY ROTATION`, `FULL BOTTLES`, `DECANTS & SAMPLES`), and ledger keys.
- **Tabular Data** (`Hanken Grotesk` 500–600, `12px–14px`, `tabular-nums`): PHP `Price Tier` (`₱`–`₱₱₱₱`), ratings, vote counts, longevity hours (`4–6h`, `8h+`), and closeness percentages.

### Named Rules
**The Controls Stay Sans Rule.** Never set buttons, navigation tabs, search inputs, or filter pills in `Baskervville`; serif belongs exclusively to named olfactory artifacts (`Fragrance`, `@handle`, and private collector notes).

**The Tabular Spec Rule.** Every `Price Tier`, rating, vote count, and percentage uses `tabular-nums` in `Hanken Grotesk` so scanning heterogeneous Filipino, Middle Eastern, and global entries never jitters horizontally—no fake monospace costume.

## Layout

- **Mobile-first PWA shell (`390px` baseline):** Single-column flow with sticky compact header (`FRAGADDICT`) and fixed 4-tab bottom navigation (`Discover`, `Recs`, `Copilot`, `Shelf`) respecting `env(safe-area-inset-bottom)`.
- **Desktop breakpoint (`820px+`, max container `1200px`):** Bottom navigation switches to inline top navigation; `Discover` expands from `2` to `4` equal columns inside a continuous `1px` architectural grid; `Fragrance Detail` splits into a sticky specimen column (`320px–420px`) beside the scrolling dossier; `Shelf` maintains generous horizontal wall breathing room.
- **Spacing rhythm:** Tight `4px–8px` grouping inside metadata blocks, `16px–20px` standard mobile page gutter, `24px–36px` separation between distinct tiers or sections, with more space above section headings than below them.
- **Shelf viewport discipline:** Keep the `Shelf` header compact (two quiet lines: `@handle` + `Owned/Wishlist` + `Share`, then status pills + `Wall / Tray / Spotlight` mode switch) so the physical shelves, sculpted tray, or hero plinth own the first viewport immediately.

## Elevation & Depth

Flat `1px` architectural layering governs catalog browsing (`Discover`, `Catalog`, `Fragrance Detail`), while calibrated **physical lighting and grounded shadows** are reserved exclusively for the physical `Shelf` surfaces (Floating Stone Slabs, Sculpted Vanity Tray, Hero Floating Plinth, and bottle base contact shadows).

### Shadow Vocabulary
- **Bottle Contact Shadow:** Soft elliptical radial grounding shadow (`rgba(20, 20, 19, 0.28)` fading to transparent across `66%` bottle width) directly beneath every bottle standing on a stone shelf or tray; subtly softens and widens on hover lift (`translateY(-7px)`).
- **Floating Stone Slab Shadow:** `0 18px 28px -10px rgba(20, 20, 19, 0.24), 0 6px 10px -4px rgba(20, 20, 19, 0.12)` — grounds cantilevered wall shelves and the hero floating plinth against the gallery wall.
- **Sculpted Vanity Tray Shadow:** `18px 20px 28px -12px rgba(20, 20, 19, 0.24), 0 8px 14px -6px rgba(20, 20, 19, 0.14)` — directional afternoon window shadow anchoring the vanity tray.
- **Floating Climate Pill Shadow:** `0 10px 24px -10px rgba(20, 20, 19, 0.22)` — light float for the docked `All · Heat · Office · Night · Rain` pill on `Wall (A)`.
- **Zero shadow on catalog grids:** Never add drop shadows to `Discover` or `Catalog` cards; elevation is declared once via `1px solid #DDDAD1` hairlines.

### Named Rules
**The Grounded Base Rule.** Every studio bottle asset must be trimmed cleanly to its physical glass base and cap (zero excess white padding) and blended cleanly onto stone grounds (`mix-blend-mode: multiply` for white-studio JPGs without creating isolating wrapper stacking contexts; native alpha for R2 transparent PNG/WebP cutouts).

**The Earned Shadow Rule.** Only physical gallery artifacts (stone slabs, vanity tray, floating plinth, standing bottles, and docked floating controls) cast soft directional shadows; data cards and list rows stay strictly flat.

## Shapes

- **Architectural `0px` (`none`) & `2px` (`slab`):** `Discover`/`Catalog` grid cells, upright archival perfume boxes, floating stone shelf slabs, and the hero floating plinth use crisp `0px–2px` corners for museum precision.
- **Functional Controls (`4px–6px`):** Search inputs, primary/secondary buttons, `Ownership Badge`s, `Inspired-By Link` cards, and `Review` cards use restrained `4px–6px` corners.
- **Archive Cards & Sheets (`10px–12px`):** `Full Archive` horizontal cards (`10px`), drawers/dialogs (`12px` desktop, top-rounded sheet on mobile).
- **Full Pills (`999px`):** Status tabs (`Owned`, `Wishlist`, `Tried`), mode switchers (`Wall / Tray / Spotlight`), tropical `Wear Context` filter chips, `Share` pill, and the floating climate pill.
- **Sculpted Tray (`26px / 18px`):** Rounded travertine dish geometry unique to the **Tray (B)** Signature Tray.

## Components

Interactive plumbing uses owned headless primitives from `@base-ui/react` (`Drawer`, `Dialog`, `Autocomplete`, `Combobox`, `Tabs`, `Select`, `Toast`) styled strictly with Gallery Monochrome tokens per [ADR-0006](docs/adr/0006-ui-primitives-and-component-architecture.md); signature perfumery surfaces are 100% custom-built.

- **Primary & Secondary Buttons:** Crisp, unadorned action controls. Primary fills Carbon Ink (`#141413`) with Alabaster Ground (`#F7F6F3`) ink (`6px` radius, `9px 15px` padding, `90%` opacity on hover, `2px` Carbon Ink focus ring with `2px` offset); Secondary uses Paper Surface (`#FCFBF9`) with `1px` Hairline Strong border (`#C5C1B6`), darkening to Carbon Ink on hover.
- **Pill Tabs & Mode Switcher:** Quiet capsule selectors (`999px` radius, `6px 14px` padding). Inactive sits on Paper Surface with `1px` Hairline Rule border; selected inverts cleanly to Carbon Ink fill with Alabaster ink.
- **Catalog Specimen Card (`Discover` & `Catalog`):** Flat `1px`-bordered grid cell (`4:5` Stone Plinth top + `House` label, `Baskervville` title, optional Botanical Trust `Inspired-By` line, and tabular `Concentration · Price Tier · Rating`). Quick circular `+` / `✓` shelf button sits at top-right inside mobile thumb reach.
- **Typographic Specimen Fallback Card & Upright Archival Box:** High-craft Byredo/Are.na fallback when no R2 bottle cutout exists. On grids: `1px` inner hairline frame on Paper Surface carrying `House`, `Baskervville` name, top 3 notes, and a `4px` 3-segment olfactory accord strip. On physical shelves: crisp upright paper perfume carton (`0px` radius, subtle `6px` side spine shadow).
- **Physical `Shelf` Artifacts (Signature System):**
  - **Wall (A):** Stacked cantilevered Limestone Slabs (`Daily Rotation`, `Full Bottles`, `Decants & Samples`) with centered captions on the slab lip, slim `10ml` glass atomizers, `2ml` folded sample cards, and a floating climate pill (`All · Heat · Office · Night · Rain`) that dims non-matches and switches to a backlit Vitrine Night (`#1D1C1A`) alcove on `Night`.
  - **Tray (B):** Front-elevation sculpted stone tray holding up to 4 signature bottles above a curved SVG accord arc, paired with a horizontal `Full Archive` rail and tropical balance bar.
  - **Spotlight (C):** Hero stage placing the active bottle on a floating square limestone plinth with a subtle radial accord halo (`24%` tint), editorial serif dossier, italic left-ruled private note, `Wear Today` mist-ripple (`650ms`), `← / →` reorder, and numbered bottom stone rail (`01.`, `02.`, `03.`…).
- **Tropical `Wear Context` Bars & Performance Strips:** Interactive ranked bars (`Commute / Heat`, `Aircon / Office`, `Night Out / Date`, `Rainy / Cool`, `Casual / Everyday`) using their semantic fills (tapping filters `Review`s), paired with 5-step Longevity and 4-step Projection strips.
- **`Inspired-By Link` vs. `Similarity Vote`:** Strictly separated on `Fragrance Detail`. `Inspired-By Link` pairs thumbnail/swatch, directed clone relationship, closeness %, `Performance vs. Original` pill, and `Concentration · Price Tier`; `Similarity Vote` sits below as a quiet non-clone row.
- **Responsive Creation Sheets (`ResponsiveSheet`):** Owned wrapper over Base UI `Drawer` (mobile `< 768px`, swipe-to-dismiss with `VirtualKeyboardProvider` and `16px` inputs) and Base UI `Dialog` (desktop `>= 768px`) for `Add to Shelf`, `Write Review`, `Catalog Submission`, and `Post Rec Request`.

## Do's and Don'ts

### Do:
- **Do** keep the base canvas in warm Alabaster Ground (`#F7F6F3`) and mount photographed bottles on Stone Plinth (`#ECEAE4`) or Limestone Slab (`#DFD9CC`) surfaces so clear glass and white-label PH bottles stay legible.
- **Do** treat missing bottle photography as a first-class design state using the Typographic Specimen Card (grids) and Upright Archival Box (physical shelves).
- **Do** distinguish `Full Bottle`, `Decant` (`10ml` glass atomizer), and `Sample` (`2ml` folded card) visually on the physical `Shelf`.
- **Do** keep `16px` minimum font size on form inputs inside mobile sheets to prevent iOS Safari auto-zoom, and maintain WCAG 2.1 AA contrast (`>= 4.5:1` body, `>= 3:1` large text/UI) across every state.
- **Do** use `@phosphor-icons/react` (`weight="light"` default, `"fill"` active) with `/ssr` imports on Server Components and reserve CSS transitions (`150–280ms`, exponential ease-out) for physical bottle lift and state feedback while honoring `prefers-reduced-motion`.

### Don't:
- **Don't** add ecommerce UI (carts, prices/checkout buttons, affiliate banners, or discount-coupon styling on `Inspired-By Link`s); `Price Tier` (`₱`–`₱₱₱₱`) stays quiet tabular metadata.
- **Don't** wrap `Discover` cards in soft-shadowed rounded SaaS boxes, add kickers/eyebrows above headings, or render fake wood-grain textures on the `Shelf`.
- **Don't** place `transform`, `opacity`, or `z-index` on a parent wrapper around a `mix-blend-mode: multiply` bottle image, or white JPG backgrounds will isolate into visible white squares.
- **Don't** use `Baskervville` serif on buttons, nav tabs, inputs, or badges, and don't add a global dark-mode toggle in v1 (keep `#1D1C1A` scoped solely to the `Night Out / Date` shelf spotlight).
- **Don't** expose private `Shelf Entry` notes in Public View or render `Pending` `Catalog Submission`s outside the submitter's own `Shelf` and `/admin`.
