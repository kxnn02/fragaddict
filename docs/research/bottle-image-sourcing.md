# FragAddict — Bottle Image Sourcing, Rights & Cutout Pipeline Research

**Date:** 2027-01-02  
**Context:** FragAddict's full catalog ([`data/catalog-seed.json`](../../data/catalog-seed.json)) currently seeds **1,041 fragrances across 144 houses**, but only **12 fragrances** have working bottle images in [`public/bottles/`](../../public/bottles/). The remaining **1,029 fragrances** render the Gallery Monochrome typographic fallback card ([`SpecimenPlinth.tsx`](../../src/components/discover/SpecimenPlinth.tsx)).  
**Constraints:**
- **$0/month hosting & egress** (Cloudflare R2 free tier: 10 GB storage, $0 egress, 10M Class B reads/mo).
- **No hotlinking external domains** ([`prototype-catalog-sources.md`](./prototype-catalog-sources.md) §5) and **no retailer-watermarked images**.
- **Strict Non-Ecommerce Boundary** ([ADR-0002](../adr/0002-non-ecommerce-boundary.md)): no reseller branding/watermarks leaking onto bottle cards.
- **Gallery Monochrome visual bar:** clean studio cutouts on a neutral plinth (`imageFraming: 'png'` transparent alpha or `'cutout'` with `mix-blend-mode: multiply`).

---

## 1. Current Catalog Image Gap (Exact Breakdown)

| Origin Tier | Total Seeded (`catalog-seed.json`) | Have Local Image (`public/bottles/`) | Missing Image | Already Have Live Storefront URL in `sources` | Scento-Only (No Image URL in Dataset) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Filipino Artisan** | 67 | 1 | 66 | **67 (100%)** | 0 |
| **Filipino Inspired-By** | 135 | 2 | 133 | **135 (100%)** | 0 |
| **Middle Eastern** | 233 | 4 | 229 | **135 (58%)** | 98 |
| **Global Niche** | 261 | 3 | 258 | 4 (2%) | 257 |
| **Global Designer** | 335 | 1 | 334 | 2 (1%) | 333 |
| **Mass-Market** | 10 | 1 | 9 | 1 (10%) | 9 |
| **Total** | **1,041** | **12 (1.2%)** | **1,029 (98.8%)** | **344 (33.0%)** | **697 (67.0%)** |

**Key findings from the repo:**
1. **344 fragrances (33%)** — including **100% of Filipino houses** — are already ingested from live Shopify (`/products.json`) and WooCommerce (`/wp-json/wc/store/v1/products`) APIs in [`scripts/catalog/build-catalog.ts`](../../scripts/catalog/build-catalog.ts). That script currently discards product image URLs and forces `imageMode: 'typographic-fallback'` (and [`audit-catalog.ts`](../../scripts/catalog/audit-catalog.ts) blocks external `referenceImageUrl`s on non-starter rows to prevent hotlinking).
2. **697 fragrances (67%)** come from `Scento-com/perfume-dataset` (CC BY 4.0), which intentionally omits image URLs.
3. **Only 10 Filipino houses** exist in the current seed (`wren-atelier`, `parfums-astraux`, `labondance`, `simoy-ng-haraya`, `symmetry-lab`, `father-and-son`, `scent-therapy-ph`, `tadhana`, `domus-emeterius`, `ysven`), making direct brand permission very easy to obtain.

---

## 2. Legal & Rights-Safety Reality Check

Product photography is protected by **copyright** the moment it is taken. **Nominative fair use** protects using a brand/fragrance *name* in a catalog or review, **not** copying their studio photos without permission.

| Tier | Image Source | Legal / Platform Risk | Practical Verdict for FragAddict |
| :---: | :--- | :--- | :--- |
| **1 (Safest)** | **Direct Brand Permission / Official Press Kits** (especially PH indie & inspired-by houses, plus major brand pressrooms) | **Zero** — explicit editorial/media license | **Primary strategy for all 10 PH houses** and major global brands with media portals |
| **1 (Safest)** | **Collector-Uploaded Original Photos** (via FragAddict upload + license grant in ToS + `/admin` moderation) | **Zero** — photographer owns copyright and grants FragAddict display/derivative rights | **Best long-term flywheel** for long-tail, Shopee-only PH houses, and new drops (same model as Parfumo/Vivino/Discogs) |
| **1 (Safest)** | **Open-Licensed Databases** (Wikimedia Commons CC0/CC-BY, Open Beauty Facts) | **Very Low** — obey per-file CC attribution | Good supplemental source for iconic global classics; inconsistent studio quality |
| **2 (Caution)** | **Official Brand Storefront Media** (Shopify/WooCommerce official brand sites, e.g., `armaf.com`, `afnan.com`, `lattafa.com`, `creedboutique.com`) | **Moderate** — copyrighted by brand, though brands rarely object to non-commerce editorial catalogs that link back to their official house page | Only use if **no watermark**, hosted cleanly in R2 (never hotlinked), attributed to the official house, and backed by an instant takedown process (`imageUrl -> null`) |
| **3 (Avoid)** | **Competitor Encyclopedias (Fragrantica, Parfumo)** & **Retailer-Watermarked Reseller Photos** | **High** — ToS violation, anti-bot honeypots (already observed on Parfumo), competitor copyright, reseller watermark leaks | **Strictly do not use** |

---

## 3. Sourcing Strategy by Segment (How to Gather All ~1,029)

Do **not** try to solve all 1,029 bottles with a single scraper. Use a **4-channel layered pipeline**, prioritized by PH user demand (Pareto 80/20: the **top ~250–300 fragrances** account for ~85–90% of searches and shelf adds):

### Channel A — Direct Press Kit Outreach to the 10 PH Houses (202 fragrances)
- **Why first:** Filipino houses are FragAddict's core differentiation ([ADR-0001](../adr/0001-ph-first-catalog-and-tropical-context.md)), and there are only **10 houses** in the seed.
- **How:** Send a short, polite email or Instagram DM to each brand founder:
  > *"We're launching FragAddict, a free non-commerce Philippine fragrance encyclopedia & shelf app. We've cataloged your lineup with links back to your official store—may we use your official bottle product photos (or press kit PNGs) on your house and fragrance pages?"*
- **Technical win:** Once a house says yes, `build-catalog.ts` already hits their Shopify/WooCommerce JSON endpoints (`symmetrylabparfums.com`, `scenttherapyperfumes.com`, `fatherandson.ph`, `tadhana.ph`, `simoyngharaya.com`, `abondance.ph`), so a small ingestion script can download their approved official images, cut out backgrounds, and upload to R2 in minutes.

### Channel B — Official Brand Media & Pressrooms for Top Middle Eastern + Global Hits (~250–350 fragrances)
- **Prioritize by PH demand:** Rank the 697 Scento-only + 98 non-storefront ME fragrances by how many of the 8 PH price sheets mention them (already computed in `build-catalog.ts`) + Scento's `popularity_rank`.
- **Official brand portals & public Shopify/product catalogs:**
  - **Middle Eastern official sites:** `lattafa.com`, `armaf.com`, `afnan.com`, `frenchavenue.com`, `alharamainperfumes.com`, `swissarabian.com`, `rasasi.com`.
  - **Global Niche official Shopify/press sites:** `creedboutique.com`, `parfums-de-marly.com`, `byredo.com`, `diptyqueparis.com`, `lelabofragrances.com`, `nishane.com`, `xerjoff.com`, `mancera.com`, `montale.com`, `initioparfums.com`, `soldejaneiro.com`.
  - **Global Designer pressrooms:** LVMH (Dior, Guerlain, MFK, Louis Vuitton, Givenchy, Acqua di Parma), L'Oréal (YSL, Armani, Prada, Maison Margiela, Valentino, Mugler, Viktor&Rolf), Puig (Jean Paul Gaultier, Paco Rabanne, Carolina Herrera, Penhaligon's, Byredo), Coty (Burberry, Calvin Klein, Hugo Boss, Gucci, Marc Jacobs, Chloé), Estée Lauder (Tom Ford, Jo Malone, Le Labo, Kilian).
  - **Authorized PH luxury stockist reference check:** `rustans.com` and `artofscent.com` (Shopify) for confirming bottle variants (EDP vs EDT vs Parfum).

### Channel C — Open-Licensed Datasets for Global Classics (Supplemental)
- **Open Beauty Facts (`world.openbeautyfacts.org/api/v3` + bulk JSON/CSV dumps):** Free, open-licensed community product photos indexed by barcode/brand/name. Useful for designer & mass-market classics (Versace, Dior, Chanel, Calvin Klein, Davidoff, etc.), though photos are user-shot and require background removal + visual QA.
- **Wikimedia Commons / Wikidata (`P18` image property):** Search `Category:Perfumes` / `Category:Scent bottles` filtered by `CC0` / `CC BY` / `CC BY-SA` for iconic bottles (e.g., Chanel, Guerlain, Dior) where official sites block automated fetches (like Chanel's HTTP 403). Store attribution metadata per file.

### Channel D — Community "Contribute a Bottle Photo" Flywheel (Long Tail + Forever Maintenance)
- FragAddict **already has** Cloudflare R2 presigned uploads ([`src/lib/storage/r2.ts`](../../src/lib/storage/r2.ts)) and the `/admin` moderation queue (`#23`, `#24`).
- Add a lightweight **"Add bottle photo"** button directly on any Fragrance Detail page that currently shows the typographic fallback (`imageUrl === null`):
  1. Signed-in Collector snaps or uploads a clean photo of their own bottle (explicit checkbox: *"I took this photo myself and grant FragAddict permission to display it"*).
  2. Uploads to R2 `submissions/` via the existing presigned PUT flow.
  3. Appears in `/admin` queue → Admin runs/reviews cutout and clicks **Approve** → promotes to `catalog/bottles/{slug}.webp` and updates `fragrances.imageUrl`.
- **Why this matters:** Even if you seed 300–400 bottles before launch, the remaining 600+ long-tail bottles (and every new Shopee-only PH release) fill themselves organically with 100% rights-safe photos as Collectors add them to their shelves.

---

## 4. Automated Cutout, QA & R2 Hosting Pipeline ($0 Cost)

### 4.1 Never Commit 1,000+ Images to `public/bottles/`
Keep only the starter fallback/prototype assets (or move even those) out of Git. Storing 1,041 PNGs in `public/bottles/` would bloat Git history and Vercel serverless/static bundle uploads by 200–400 MB.

Instead, host all curated bottle cutouts in **Cloudflare R2** (`catalog/bottles/{slug}.webp`):
- **Storage math:** 1,041 bottles × ~75–100 KB transparent WebP (`800×1000` max) = **~80–105 MB** (~1% of R2's 10 GB permanent free tier).
- **Egress math:** **$0.00** (Cloudflare R2 charges zero egress).
- **Next.js integration:** [`next.config.ts`](../../next.config.ts) already sets `images: { unoptimized: true }`, and [`SpecimenPlinth.tsx`](../../src/components/discover/SpecimenPlinth.tsx) renders standard `<img src={item.imageUrl} loading="lazy" />`. R2 public URLs work immediately with zero Vercel Image Optimization billing.

### 4.2 Background Removal for Glass Perfume Bottles
Glass bottles (transparent liquid, reflections, shiny metallic atomizers) are a notorious failure case for older background removers:
- **Avoid default `rembg` (`u2net`):** Frequently deletes clear glass bodies or chops off metallic caps.
- **Recommended local $0 models:**
  1. **`rembg` with `birefnet-general` backbone** (or native **BiRefNet** via Hugging Face `transformers`) — best open-source edge precision for glass silhouettes, reflections, and caps.
  2. **Bria `RMBG-2.0`** (open-weights via Hugging Face / ONNX) — built on high-resolution segmentation principles, produces clean 8-bit alpha mattes and is trained on commercially licensed data.
- **Runtime:** Running locally on a consumer GPU (or free Google Colab T4 GPU) processes ~1,000 images in **10–25 minutes for $0**.

### 4.3 Normalization & Automated QA Script (`sharp`)
Run every cutout through a deterministic Node `sharp` pipeline before uploading to R2:
1. **Trim & Canvas Normalize:** `.trim()` transparent margins → resize to fit within `680×860` → composite centered on an `800×1000` transparent canvas (giving uniform Gallery Monochrome plinth padding across every card).
2. **Format:** Export as **WebP with alpha** (`quality: 85, alphaQuality: 95`) — typically 65–80% smaller than PNG with identical visual crispness on `SpecimenPlinth` (`imageFraming: 'png'`).
3. **Automated Rejection Gates:**
   - Source width `< 350px` or height `< 350px` → reject (too blurry).
   - Alpha coverage `< 5%` (blank/erased glass) or `> 95%` (background removal failed) → flag for manual review or `cover` mode.
   - Extreme aspect ratio (`< 0.3` or `> 1.6`) → likely a wide banner or lifestyle shot, not a bottle.
4. **Human Visual Scan (`qa-grid.html`):** Output a static local HTML contact sheet showing 100 processed bottles per page on the exact Gallery Monochrome plinth background (`#f6f5f2`). A human can visually audit 100 bottles in ~2 minutes to catch wrong concentrations (EDT vs EDP), boxes instead of bottles, or retailer watermarks.

### 4.4 Seeding & Manifest Integration
To keep [`src/db/seed.ts`](../../src/db/seed.ts) deterministic and idempotent without external network calls during seeding:
1. Maintain a small committed JSON manifest: `data/bottle-manifest.json` mapping `slug -> { objectKey, imageFraming, source, license, verifiedAt }`.
2. Update `resolveBottleAsset()` in [`src/db/seed.ts`](../../src/db/seed.ts):
   - First check `data/bottle-manifest.json` (combining `R2_PUBLIC_BASE_URL` + `objectKey` when `R2_PUBLIC_BASE_URL` is configured).
   - Fall back to local `public/bottles/{slug}.{png,webp,jpg}` (for dev/test without R2).
   - Fall back to `imageFraming: 'typographic'` if neither exists.

---

## 5. Recommended Execution Order

1. **Step 1 — Infrastructure (small PR):** Add `data/bottle-manifest.json` support to `resolveBottleAsset()` in [`src/db/seed.ts`](../../src/db/seed.ts) + a local CLI script `scripts/catalog/process-bottles.ts` (BiRefNet/RMBG-2.0 cutout → `sharp` normalize to `800×1000` WebP → generate `qa-grid.html` → upload approved files to R2 `catalog/bottles/` → update `bottle-manifest.json`).
2. **Step 2 — Quick Win #1 (PH Houses, 202 bottles):** Reach out to the 10 PH houses for official asset permission; once approved, batch-ingest their Shopify/WooCommerce product photos via the pipeline.
3. **Step 3 — Quick Win #2 (Top 200–300 PH-Demand ME & Global Hits):** Populate the highest-demand Middle Eastern and Global bottles from official brand portals, Open Beauty Facts, and Wikimedia Commons (covering ~85–90% of real user traffic).
4. **Step 4 — Long-Tail Flywheel (Feature PR):** Add **"Contribute a bottle photo"** on typographic-fallback Fragrance pages, reusing the existing R2 upload + `/admin` moderation queue so Collectors fill the remaining ~500+ long-tail bottles over time with 100% rights-safe original photography.
