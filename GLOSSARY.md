# Halimuyak

A Philippines-first, non-ecommerce fragrance catalog, collection showcase, and community recommendation platform covering global, Middle Eastern, and local Filipino perfumery.

## Language

### Catalog

**House**:
A perfumery or brand that produces one or more **Fragrance** entries, including global designer, international niche, Middle Eastern clone, and Filipino artisan or inspired-by makers.
_Avoid_: Brand, maker, company, store

**Fragrance**:
A cataloged perfume entry produced by a **House**, carrying its **Concentration**, olfactory profile, approximate **Price Tier**, community **Review**s, and similarity relationships.
_Avoid_: Product, SKU

**Concentration**:
The formulation strength or product type of a **Fragrance**: `Extrait`, `EDP`, `EDT`, `Cologne`, `Perfume Oil`, or `Body Mist`.
_Avoid_: Strength, type, oil level, category

**Price Tier**:
An approximate Philippine Peso retail band (`₱`, `₱₱`, `₱₱₱`, `₱₱₱₱`) attached to a **Fragrance** purely for filtering and recommendation context.
_Avoid_: MSRP, listing price, cost

**Catalog Submission**:
A user-proposed **Fragrance** entry that appears immediately as `Pending` on the submitter's own **Collection** while awaiting moderation before entering the public catalog.
_Avoid_: Draft perfume, request, custom entry

**Inspired-by / Alternatives**:
An explicit catalog relationship connecting a clone or inspired **Fragrance** to the original **Fragrance** it targets, rated by the community on closeness and performance.
_Avoid_: Dupe tag, clone link, similarity vote

**Similarity Vote**:
A crowdsourced association indicating that two **Fragrance** entries smell alike without one being an explicit clone of the other.
_Avoid_: Dupe vote, reminds-me-of

### Collection & Community

**Collector**:
A registered member who curates a **Collection**, writes **Review**s, and participates in **Ask** threads.
_Avoid_: User, account, profile, member

**Collection**:
A **Collector**'s personal collection view (`/collection`, public share URL `/@[handle]`) grouping their entries by status (`Owned`, `Wishlist`, `Tried`). *(Internal Postgres table: `shelf_entries`.)*
_Avoid_: Wardrobe, cabinet, inventory, Shelf (in public UI)

**Shelf Entry**:
Internal domain record (`shelf_entries`) representing a **Collector**'s saved **Fragrance** in their **Collection**, capturing its ownership status, **Bottle Format**, and optional personal rating or private note.

**Bottle Format**:
The physical form in which a **Collector** owns or tried a **Fragrance**: `Full Bottle`, `Decant`, or `Sample`.
_Avoid_: Size, takal, vial, variant

**Ask**:
Human-only community recommendation threads (`/ask`, `/ask/[id]`) where a **Collector** asks for **Fragrance** suggestions for a specific scenario (with optional **Price Tier**, **Best for** tag, and note filters), automatically attaching their public Owned **Collection** for context so other **Collector**s can reply with catalog-linked picks. *(Internal Postgres table: `rec_requests`.)*
_Avoid_: Recs, Rec Request (in public UI), advice request

**Guide**:
Halimuyak's dedicated AI assistant (`/guide`) providing three catalog-grounded tools — **Find a Match** (`vibe_dupe_finder`), **Collection Check** (`shelf_audit`), and **Wear Today** (`what_to_wear`) — kept separate from human **Ask** threads. *(Internal Postgres table: `copilot_usage_events`.)*
_Avoid_: Copilot (in public UI), chatbot, bot, AI agent

**Review**:
A **Collector**'s evaluation of a **Fragrance** capturing a 1–5 rating, **Best for** tags, longevity and projection assessments, optional commentary, and an automatic **Ownership Badge**.
_Avoid_: Comment, rating, impression

**Best for**:
The unified 5-tag Philippine wearing situation taxonomy used across Discover, Catalog, **Review**s, **Ask** threads, **Guide**, and **Collection** Wall Spotlight: `Hot & Humid`, `Office & Aircon`, `Rainy Days`, `Date & Night`, or `Everyday`.
_Avoid_: Wear Context (in public UI), Season, Commute / Heat, Aircon / Office, Rainy / Cool, Night Out / Date, Casual / Everyday

**Weather** & **Plans** (*Wear Today* only):
Two orthogonal, non-overlapping input rows exclusive to **Guide** → **Wear Today**:
- **Weather**: `Hot & Humid`, `Breezy`, `Rainy`, `Cool / Aircon`
- **Plans**: `Commute`, `Work / School`, `Casual`, `Date / Night Out`, `Formal`

**Ownership Badge**:
A label automatically derived from a **Collector**'s **Collection** entry (`Owned Full Bottle`, `Owned Decant`, `Tried`) and displayed on their **Review** to signal hands-on experience.
_Avoid_: Verified buyer, status tag, trust badge

