# Verification Feature Journey Index

Every row maps to a runnable journey entry in [`journeys.json`](./journeys.json) executed by `npm run verify`.

| Journey ID | Route(s) | Ticket | Doc | E2E Spec | Proof Captures |
| --- | --- | --- | --- | --- | --- |
| `discover` | `/` | `#14` | [`discover.md`](./discover.md) | `tests/e2e/discover.spec.ts` | `discover-home`, `discover-dupes` |

## Upcoming Slices (Append Here)

- `#16` — `fragrance-house-detail` (`/fragrances/[slug]`, `/houses/[slug]`)
- `#17` — `catalog-search` (`/catalog`, Discover Autocomplete)
- `#18` — `collector-shelf` (`/@[handle]` Wall / Tray / Spotlight + deterministic breakdown)
- `#19` — `shelf-og-card` (`/@[handle]` `1200x630` `next/og` image)
- `#20` — `auth-onboarding` (`/login`, `/shelf`, test auth seam)
- `#21` — `shelf-writes` (`ResponsiveSheet` + private note isolation)
- `#22` — `reviews-signals` (editable tropical Reviews, Ownership Badges, voting, reporting)
- `#23` — `catalog-submission` (instant `Pending` submission + R2 stub)
- `#24` — `admin-moderation` (`/admin` approve/merge/hide)
- `#25` — `rec-requests` (`/recs`, `/recs/[id]`)
- `#26` — `copilot-retrieval` (`/copilot` Hybrid RRF + Vibe/Dupe Finder + quota)
- `#27` — `copilot-personal` (`Shelf Audit` + `What to Wear Today` + private-note guard)
