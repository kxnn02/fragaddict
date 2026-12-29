# Feature Journey: `admin-moderation` (#24)

**Ticket:** `#24` — Admin Moderation Queue (`/admin`): Approve, Edit, Reject, Duplicate Merge & Flagged Content
**Routes:** `/admin`, `/api/admin/queue`, `/api/admin/submissions/[id]/approve`, `/api/admin/submissions/[id]/reject`, `/api/admin/submissions/[id]/merge`, `/api/admin/reports/[type]/[id]`, `/api/recs/[id]/report`
**E2E Spec:** `tests/e2e/admin-moderation.spec.ts`

## Preconditions

- Isolated Neon Postgres `test` branch migrated (`db:push`) and idempotently seeded (`db:seed`).
- Test-only auth seam enabled (`FRAGADDICT_TEST_AUTH_ENABLED="1"` + `FRAGADDICT_TEST_AUTH_SECRET`).

## User & Moderator Steps

1. **Role-Gated Access Control:**
   - Signed-out request to `/admin` redirects to `/login?next=%2Fadmin`.
   - Signed-out and non-admin (`role: 'collector'`) requests to `/api/admin/**` return HTTP `403`.
   - Signed-in non-admin visiting `/admin` sees the `403 · Restricted` panel with zero moderation queue data or admin bundle.
2. **Approve & Edit-Approve Pending Catalog Submission:**
   - Collector submits a pending Fragrance (with proposed House); verified `Pending` on submitter's Shelf and absent from `/catalog`.
   - Admin opens `/admin`, approves the pending submission → immediately searchable in `/catalog`, canonical `/fragrances/[slug]` resolves `200`, `Pending` badge is removed from submitter's Shelf, and an audit log entry is recorded.
3. **Atomic Duplicate Merge (Clean Repoint + Collision Upgrade):**
   - Submitter A (without target) and Submitter B (already owning `Lattafa Khamrah` as `Tried / Sample`) each submit duplicate pending Fragrances.
   - Admin merges both into canonical `Lattafa Khamrah` via `/admin` → zero unique-constraint errors, Submitter A's Shelf Entry repoints to `Lattafa Khamrah`, Submitter B's Shelf Entry upgrades cleanly without data loss, and audit records are persisted.
4. **Flagged Content Moderation (Hide & Dismiss):**
   - Collector A writes a Review on a published Fragrance; Collector B flags it.
   - Admin opens **Flagged Content** on `/admin` and clicks **Hide Content** → Review disappears immediately from public `/fragrances/[slug]` while preserving an immutable `hide_review` audit record.
   - Admin dismisses a flagged Rec Request report → report closes while the Rec Request remains visible.

## Invariants

- Non-admin and signed-out requests never receive admin data or execute mutations (`403` / redirect).
- Zero horizontal overflow at `390x844` and `1440x900`, zero console/page errors, zero broken images, Gallery Monochrome tokens intact.
- Private notes are never exposed in `/admin` UI or API responses (Contract #4).

## Expected Proof Captures

- `admin-moderation-restricted-mobile-390x844.png` / `admin-moderation-restricted-desktop-1440x900.png` (captured by `verify.mjs` on `/admin` redirect / login check)
- `admin-moderation-queue-mobile-390x844.png` / `admin-moderation-queue-desktop-1440x900.png` (captured by E2E spec when signed in as admin with active pending submission & flagged report)
