# Journey: Human-Only Rec Requests & Catalog-Linked Replies (`rec-requests`)

- **Ticket:** `#25`
- **Routes:** `/recs`, `/recs/[id]`, `/api/recs`, `/api/recs/[id]/replies`, `/api/recs/replies/[replyId]/upvote`, `/api/recs/replies/[replyId]/pick`, `/api/recs/replies/[replyId]/report`
- **E2E Spec:** `tests/e2e/rec-requests.spec.ts`

## Preconditions

- Isolated Postgres test database (`TEST_DATABASE_URL`) migrated with `npm run db:push` and idempotently seeded with starter catalog, sample Collectors, and 3 starter human Rec Requests.
- Test-mode auth seam enabled (`FRAGADDICT_TEST_AUTH_ENABLED=1`, `FRAGADDICT_TEST_AUTH_SECRET`).

## User Steps

1. **Public Browsing & Filtering (Zero Login):**
   - Load `/recs` and `/recs/[id]` signed out.
   - Filter `/recs` by `Wear Context` (e.g., `Commute / Heat`) and PHP `Price Tier` (e.g., `₱₱`), then reset filters.
   - Verify signed-out clicks on `Post Rec Request`, `Add to Wishlist`, `Helpful` upvote, or `Sign in to Reply` redirect to `/login?next=...` preserving return context.
2. **Post Rec Request + Public Owned Shelf Snapshot (Collector A):**
   - Sign in Collector A with 1 `Owned` Fragrance carrying a secret `privateNote` and 1 `Wishlist` Fragrance.
   - Open lazy-loaded **Post Rec Request** `ResponsiveSheet` (`Drawer` on mobile `390x844`, `Dialog` on desktop `1440x900`).
   - Submit prompt, `Wear Context`, PHP `Price Tier`, preferred notes, and avoided notes.
   - Confirm redirect to `/recs/[id]`, public `Owned` snapshot attached (`Wishlist` excluded), zero AI auto-replies (`Human Replies (0)`), and strict private-note isolation across rendered DOM, raw HTML, and direct `RSC: 1` payloads for both anonymous and secondary signed-in Collectors.
3. **Catalog-Linked Reply via Base UI `ComboboxChips` (Collector B):**
   - Sign in Collector B on `/recs/[id]`.
   - Use Base UI `Combobox` (`ComboboxChips`) to search (including typo/alias query `kamrah`) and tag 1–3 published Fragrances, add a concise human explanation, and submit.
   - Verify tagged Fragrances render as interactive cards linking to `/fragrances/[slug]` with 1-click `Add to Wishlist` actions.
   - Verify non-requester Collector B cannot toggle `Picked / Helpful` (`403`) and cannot self-report (`400`); verify server rejects 0 or >3 Fragrances (`400`).
4. **Upvote, Picked / Helpful, 1-Click Wishlist & Report (Collector A):**
   - Collector A upvotes Collector B's reply (persists across reload, atomic toggle without inflation).
   - Collector A toggles **Picked / Helpful** on Collector B's reply (Botanical Trust badge persists across reload).
   - Collector A clicks **Add to Wishlist** on a tagged Fragrance card (switches immediately to `On Wishlist`, persists across reload, and appears on `/@[handle]?tab=Wishlist` without mutating existing `Owned` entries).
   - Collector A reports Collector B's reply via `ReportReplySheet` (persists disabled `Reported` state; duplicate API report returns `409`).

## Invariants Verified

- Public read access without login on `/recs` and `/recs/[id]`.
- Strictly zero AI auto-replies generated in Rec Request threads (`ADR-0005`).
- Automatic public `Owned` Shelf snapshot attachment with zero `privateNote` leakage in HTML or `RSC: 1` payloads (Contract #4).
- All tagged Fragrances verified against `publishedFragrancesWhere()` (Contract #1).
- Zero console errors, zero page errors, zero horizontal overflow, mobile inputs `>= 16px`, and zero ecommerce copy (`Add to Cart`, `Checkout`, `Buy Now`, `Shop Now`).

## Proof Captures

- `rec-requests-feed-{mobile,desktop}.png` (`/recs`)
- `rec-requests-filtered-{mobile,desktop}.png` (`/recs?wearContext=Commute+%2F+Heat&priceTier=%E2%82%B1%E2%82%B1`)
- `rec-requests-detail-seeded-{mobile,desktop}.png` (`/recs/a5000001-0000-4000-8000-000000000001`)
- `rec-requests-post-sheet-{mobile,desktop}.png` (captured during E2E)
- `rec-requests-thread-live-{mobile,desktop}.png` (captured during E2E)
