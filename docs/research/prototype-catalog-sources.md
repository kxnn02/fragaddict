# FragAddict Prototype Catalog — Primary-Source Verification Report

**Date:** 2026-12-22  
**Seed File:** [`data/prototype-seed.json`](../../data/prototype-seed.json)  
**Scope:** 20 real `Fragrance` entries across 20 `House` entries (7 Filipino, 6 Middle Eastern, 7 Global) verified against live primary public web sources, plus prototype sample `Collector` profiles, `Shelf Entry` lists, `Review`s, and community vote scores (`isPrototypeSample: true`).

---

## 1. Dataset Coverage Summary

| Dimension | Breakdown |
| :--- | :--- |
| **Total `House` / `Fragrance` entries** | **20 Houses / 20 Fragrances** |
| **Filipino `House` entries (7)** | 4 `Filipino Artisan` (Wren Atelier, Parfums Astraux, L'Abondance, Simoy ng Haraya) + 3 `Filipino Inspired-By` (Symmetry Lab, Father & Son, Scent Therapy PH) |
| **Middle Eastern `House` entries (6)** | Lattafa, Armaf, Afnan, Rasasi, French Avenue, Al-Rehab (includes original ME hit Lattafa Khamrah + clone pairs) |
| **Global `House` entries (7)** | 4 `Global Niche` (Creed, Maison Francis Kurkdjian, Parfums de Marly, Jo Malone London) + 2 `Global Designer` (Chanel, Versace) + 1 `Mass-Market` (Sol de Janeiro) |
| **`Concentration` coverage (all 6)** | `Extrait` (5), `EDP` (10), `EDT` (2), `Cologne` (1), `Perfume Oil` (1), `Body Mist` (1) |
| **PHP `Price Tier` coverage (all 4)** | `₱` < ₱1,000 (3), `₱₱` ₱1,000–₱3,000 (8), `₱₱₱` ₱3,000–₱8,000 (5), `₱₱₱₱` ₱8,000+ (4) |
| **Imagery modes** | **14** `verified-reference` (70%) · **6** `typographic-fallback` (30%, intentionally testing local indie, budget oil, and restricted luxury cards) |
| **`Inspired-By Link`s** | **6** verified links connecting PH & ME fragrances to Global originals inside this seed (prototype closeness/performance scores flagged `isPrototypeSample: true`) |
| **`Similarity Vote`s** | **4** non-clone similarity links (`isPrototypeSample: true`) |
| **Sample `Collector`s & `Review`s** | **3** synthetic PH `Collector` profiles (`@mikoscent`, `@claire.sniffs`, `@jelo.fragcom`) with 30 `Shelf Entry` records and **12** tropical-climate `Review`s (all flagged `isPrototypeSample: true`) |
| **`needsSpotCheck` count** | **5** entries explicitly flagged with actionable `spotCheckNote`s |

---

## 2. Verified 20-Fragrance Primary-Source Table

| # | `House` | `Fragrance` | `Origin Tier` | `Conc.` | Launch | `Price Tier` (Verified PH Basis) | `Image Mode` | `Spot Check` | Primary Sources |
| :-: | :--- | :--- | :--- | :--- | :-: | :--- | :--- | :-: | :--- |
| 1 | **Wren Atelier** | Smoky Gourmand | Filipino Artisan | `Extrait` *(Parfum)* | 2024 | `₱₱₱` (₱4,500 50ml / ₱6,500 100ml) | `verified-reference` | No | [Art of Scent](https://artofscent.com/products/smoky-gourmand-parfum-100ml), [Wren Atelier](https://wrenatelier.com.ph), [Parfumo](https://www.parfumo.com/Perfumes/wren-atelier/smoky-gourmand) |
| 2 | **Parfums Astraux** | Yosi Break | Filipino Artisan | `EDP` | 2023 | `₱₱` (₱1,600–₱2,150 50ml) | `typographic-fallback` | **Yes** | [Parfums Astraux](https://parfumsastraux.com/), [Perfume Vault MNL](https://perfumevaultmnl.com/products/parfums-astraux-yosi-break) |
| 3 | **L'Abondance** | Crème de Coco | Filipino Artisan | `EDP` | — | `₱₱` (₱1,200 50ml / ₱2,200 100ml) | `typographic-fallback` | No | [L'Abondance 50ml EDP](https://www.abondance.ph/products/eau-de-parfum), [100ml EDP](https://www.abondance.ph/products/100ml-eau-de-parfum) |
| 4 | **Simoy ng Haraya** | Ulan | Filipino Artisan | `EDP` | — | `₱` (₱549 30ml / ₱749 50ml) | `typographic-fallback` | No | [Simoy ng Haraya](https://www.simoyngharaya.com/products/ulan-eau-de-parfum) |
| 5 | **Symmetry Lab** | Ecstatic Rouge | Filipino Inspired-By | `Extrait` | — | `₱₱` (₱1,185.75 60ml / ₱1,525.75 90ml) | `verified-reference` | No | [Symmetry Lab](https://www.symmetrylabparfums.com/products/ecstatic-rouge-extrait-de-parfum) |
| 6 | **Father & Son** | Debonair | Filipino Inspired-By | `Extrait` | — | `₱₱` (₱895 30ml / ₱1,450 50ml / ₱2,150 100ml) | `typographic-fallback` | No | [Father & Son](https://www.fatherandson.ph/products/debonair) |
| 7 | **Scent Therapy PH** | Woody Sage | Filipino Inspired-By | `EDP` | — | `₱` (₱78–₱630 across sizes) | `verified-reference` | **Yes** | [Scent Therapy PH](https://scenttherapyperfumes.com/product/wood-sage-sea-salt-inspired-perfume/) |
| 8 | **Lattafa** | Khamrah | Middle Eastern | `EDP` | 2022 | `₱₱` (~₱1,500–₱2,500 PH discounters; ₱3,199 specialty) | `verified-reference` | No | [Lattafa Official](https://lattafa.com/product/khamrah/), [Dubai Fragrance Shop PH](https://dubaifragranceshop.ph/products/lattafa-khamrah-100ml-edp), [Parfumo](https://www.parfumo.com/Perfumes/Lattafa/khamrah) |
| 9 | **Armaf** | Club de Nuit Intense Man | Middle Eastern | `EDT` | 2015 | `₱₱₱` (₱3,699 DFS PH / ₱5,495 Zalora; ~₱2,300+ online) | `verified-reference` | No | [Armaf Official](https://armaf.com/products/club-de-nuit-intense-man-4), [Dubai Fragrance Shop PH](https://dubaifragranceshop.ph/products/armaf-club-de-nuit-intense-men-105ml-edt), [Parfumo](https://www.parfumo.com/Perfumes/Armaf/club-de-nuit-intense-man-eau-de-toilette) |
| 10 | **Afnan** | Supremacy Not Only Intense | Middle Eastern | `Extrait` | 2021 | `₱₱₱` (~₱3,200–₱4,200 PH market) | `verified-reference` | No | [Afnan Official](https://afnan.com/products/supremacy-not-only-intense), [Parfumo](https://www.parfumo.com/Perfumes/Afnan/supremacy-not-only-intense) |
| 11 | **Rasasi** | Hawas for Him | Middle Eastern | `EDP` | 2015 | `₱₱` (~₱2,050–₱2,900 PH market) | `verified-reference` | **Yes** | [Dubai Fragrance Shop PH](https://dubaifragranceshop.ph/products/rasasi-hawas-pour-homme), [Parfumo](https://www.parfumo.com/Perfumes/Rasasi/hawas-for-him-for-him) |
| 12 | **French Avenue** | Liquid Brun | Middle Eastern | `EDP` | 2024 | `₱₱` (~₱2,500–₱2,995 discounters; ₱3,799 specialty) | `verified-reference` | No | [French Avenue Official](https://frenchavenue.com/products/liquid-brun), [Dubai Fragrance Shop PH](https://dubaifragranceshop.ph/products/french-avenue-liquid-brun-100ml-edp), [Parfumo](https://www.parfumo.com/Perfumes/French_Avenue/liquid-brun) |
| 13 | **Al-Rehab** | Choco Musk | Middle Eastern | `Perfume Oil` | — | `₱` (~₱150–₱300 6ml roll-on PH) | `typographic-fallback` | **Yes** | [Al-Rehab](https://alrehab.com), [Parfumo](https://www.parfumo.com/Perfumes/Al_Rehab/choco-musk-concentrated-perfume) |
| 14 | **Creed** | Aventus | Global Niche | `EDP` | 2010 | `₱₱₱₱` (₱20,000+ PH luxury counters) | `verified-reference` | No | [Creed Boutique](https://creedboutique.com/products/aventus), [Parfumo](https://www.parfumo.com/Perfumes/Creed/aventus) |
| 15 | **Maison Francis Kurkdjian** | Baccarat Rouge 540 Extrait de Parfum | Global Niche | `Extrait` | 2017 | `₱₱₱₱` (₱18,450+ Rustan's PH) | `verified-reference` | No | [Rustan's PH](https://rustans.com/products/maison-francis-kurkdjian-baccarat-rouge-540-extrait-de-parfum), [MFK Official](https://www.franciskurkdjian.com/us-en/p/baccarat-rouge-540-extrait-de-parfum-RA21110.html), [Parfumo](https://www.parfumo.com/Perfumes/Maison_Francis_Kurkdjian/baccarat-rouge-540-extrait-de-parfum) |
| 16 | **Parfums de Marly** | Althaïr | Global Niche | `EDP` | 2023 | `₱₱₱₱` (₱13,000–₱16,000 PH boutiques/importers) | `verified-reference` | No | [Parfums de Marly Official](https://parfums-de-marly.com/products/althair), [Parfumo](https://www.parfumo.com/Perfumes/Parfums_de_Marly/althair) |
| 17 | **Jo Malone London** | Wood Sage & Sea Salt | Global Niche | `Cologne` | 2014 | `₱₱₱` (starts ₱5,100 30ml at Rustan's; 100ml is `₱₱₱₱`) | `verified-reference` | No | [Rustan's PH](https://rustans.com/products/jo-malone-london-wood-sage-and-sea-salt-cologne), [Jo Malone Official](https://www.jomalone.com/product/25943/30742/colognes/wood-sage-sea-salt-cologne), [Parfumo](https://www.parfumo.com/Perfumes/Jo_Malone/wood-sage-sea-salt-cologne) |
| 18 | **Chanel** | Bleu de Chanel | Global Designer | `EDP` | 2014 | `₱₱₱₱` (~₱6,950 50ml / ~₱9,550 100ml PH counters) | `typographic-fallback` | **Yes** | [Chanel Official](https://www.chanel.com/us/fragrance/p/107460/bleu-de-chanel-eau-de-parfum-spray/), [Parfumo](https://www.parfumo.com/Perfumes/Chanel/bleu-de-chanel-eau-de-parfum) |
| 19 | **Versace** | Dylan Blue Pour Homme | Global Designer | `EDT` | 2016 | `₱₱₱` (₱7,500 100ml Rustan's PH; ₱3,500+ online) | `verified-reference` | No | [Rustan's PH](https://rustans.com/products/versace-dylan-blue-pour-homme), [Versace Official](https://www.versace.com/us/en/men/fragrances/dylan-blue-pour-homme/), [Parfumo](https://www.parfumo.com/Perfumes/Versace/dylan-blue-pour-homme) |
| 20 | **Sol de Janeiro** | Brazilian Crush Cheirosa 62 | Mass-Market | `Body Mist` | 2017 | `₱₱` (₱1,950 Sephora PH) | `verified-reference` | No | [Sol de Janeiro Official](https://soldejaneiro.com/products/cheirosa-62-hair-body-fragrance-mist), [Sephora PH](https://www.sephora.ph/products/sol-de-janeiro-cheirosa-62-perfume-mist), [Parfumo](https://www.parfumo.com/Perfumes/Sol_de_Janeiro/brazilian-crush-cheirosa-62) |

---

## 3. Verified `Inspired-By Link` Pairs

| Link ID | Inspired `Fragrance` | Target Original `Fragrance` | Verification Basis |
| :--- | :--- | :--- | :--- |
| `ibl-001` | Father & Son — Debonair (`Filipino Inspired-By`) | Creed — Aventus (`Global Niche`) | Verified product note pyramid on `fatherandson.ph` + `r/fragheadph` |
| `ibl-002` | Armaf — Club de Nuit Intense Man EDT (`Middle Eastern`) | Creed — Aventus (`Global Niche`) | Verified global + `r/fragheadph` consensus |
| `ibl-003` | Symmetry Lab — Ecstatic Rouge (`Filipino Inspired-By`) | MFK — Baccarat Rouge 540 Extrait (`Global Niche`) | Verified on `symmetrylabparfums.com/products/ecstatic-rouge-extrait-de-parfum` |
| `ibl-004` | Scent Therapy PH — Woody Sage (`Filipino Inspired-By`) | Jo Malone London — Wood Sage & Sea Salt (`Global Niche`) | Explicitly stated on `scenttherapyperfumes.com` product description |
| `ibl-005` | French Avenue — Liquid Brun (`Middle Eastern`) | Parfums de Marly — Althaïr (`Global Niche`) | Verified across PH stockists (`dubaifragranceshop.ph`) + `r/fragheadph` |
| `ibl-006` | L'Abondance — Crème de Coco (`Filipino Artisan`) | Sol de Janeiro — Brazilian Crush Cheirosa 62 (`Mass-Market`) | Verified on `abondance.ph` (inspired by Sol de Janeiro Brazilian Bum Bum Cream / Cheirosa 62) |

---

## 4. `needsSpotCheck` Items (5 of 20)

1. **`parfums-astraux-yosi-break` (Parfums Astraux — Yosi Break):** Official domain (`parfumsastraux.com` / `shop.parfumsastraux.com`) exposes minimal public HTML and routes primary retail to Shopee (login-gated). Notes (`amber, tobacco, sweet oud, moss`) and PHP `1,600–2,150` pricing were verified via PH stockist Perfume Vault MNL and secondary databases; confirm exact bottle concentration label (`EDP` vs. `Extrait`) and top/heart/base pyramid split before production launch.
2. **`scent-therapy-woody-sage` (Scent Therapy PH — Woody Sage):** Product URL, official image, notes (`sea salt, sage, grapefruit, ambrette, seaweed`), Jo Malone inspiration, and PHP `78–630` range were verified directly on the `scenttherapyperfumes.com` WooCommerce Store API, but explicit `EDP` vs. `Extrait` concentration label and exact ml-to-price variant mapping were omitted from the API text and should be spot-checked.
3. **`rasasi-hawas-for-him` (Rasasi — Hawas for Him):** `rasasi.com/product/hawas-for-him/` returned HTTP 500 during verification. Notes, `2015` launch year, `EDP` concentration, bottle image, and PH pricing (`~₱2,050–₱2,900`) were corroborated via Parfumo search summaries and PH stockist `dubaifragranceshop.ph/products/rasasi-hawas-pour-homme`.
4. **`al-rehab-choco-musk-oil` (Al-Rehab — Choco Musk):** `alrehab.com` sits behind Cloudflare anti-bot protection, and launch year is officially undocumented. `Perfume Oil` (6ml roll-on) format, notes, and PH pricing (`~₱150–₱300`) were corroborated via Parfumo search summaries and `r/fragheadph`.
5. **`chanel-bleu-de-chanel-edp` (Chanel — Bleu de Chanel EDP):** `chanel.com` returned HTTP 403 to automated verification and Rustan's does not sell Chanel online. `2014` launch year and notes were corroborated via Parfumo and Chanel fragrance references; current PH counter pricing (`~₱6,950` 50ml / `~₱9,550` 100ml) should be spot-checked in-store at Chanel Fragrance & Beauty boutiques.

---

## 5. Verification Methodology & Data Hygiene Notes

- **Direct official API/sitemap checks:** Official Shopify product JSONs/sitemaps (`artofscent.com`, `rustans.com`, `abondance.ph`, `symmetrylabparfums.com`, `fatherandson.ph`, `simoyngharaya.com`, `perfumevaultmnl.com`, `dubaifragranceshop.ph`, `armaf.com`, `afnan.com`, `frenchavenue.com`, `creedboutique.com`, `parfums-de-marly.com`, `soldejaneiro.com`) and WooCommerce Store API (`scenttherapyperfumes.com`) plus WordPress product HTML (`lattafa.com/product/khamrah/`) were used to verify canonical URLs, live PHP prices, notes, and official bottle image URLs.
- **Anti-scraper honeypot avoidance:** Direct automated HTTP fetches to `parfumo.com` returned decoy/honeypot notes and mismatched social images; those raw curl payloads were discarded and only verified official brand pages, official PH retailer pages, and corroborating search summaries were accepted.
- **No R2 hotlinking in production:** `referenceImageUrl` values in `prototype-seed.json` are recorded solely as verified prototype reference URLs. Per `PRODUCT.md`, production builds must ingest rights-safe cutouts into Cloudflare R2 and never hotlink external domains.
- **Prototype sample clarity:** `sampleCollectors`, `shelfEntries`, `sampleReviews`, `similarityVotes`, and `inspiredByLinks[].communityRatings` are explicitly flagged `isPrototypeSample: true`. Private `Shelf Entry` notes (`privateNote`) are included to exercise owner-only shelf views and must never render publicly or be forwarded to LLM providers.
