# Verification Feature Journey Index

Every row maps to a runnable journey entry in [`journeys.json`](./journeys.json) executed by `npm run verify`.

| Journey ID | Route(s) | Ticket | Doc | E2E Spec | Proof Captures |
| --- | --- | --- | --- | --- | --- |
| `discover` | `/` | `#14` | [`discover.md`](./discover.md) | `tests/e2e/discover.spec.ts` | `discover-home`, `discover-dupes` |
| `fragrance-house-detail` | `/fragrances/[slug]`, `/houses/[slug]` | `#16` | [`fragrance-house-detail.md`](./fragrance-house-detail.md) | `tests/e2e/fragrance-house-detail.spec.ts` | `fragrance-detail-photographed`, `fragrance-detail-typographic`, `house-detail` |
| `catalog-search` | `/catalog`, `/api/catalog/search`, `/` Autocomplete | `#17` | [`catalog-search.md`](./catalog-search.md) | `tests/e2e/catalog-search.spec.ts` | `catalog-all`, `catalog-typo-search`, `catalog-composed-filters`, `catalog-empty-state` |
| `collector-shelf` | `/@[handle]`, `/shelf` | `#18` | [`collector-shelf.md`](./collector-shelf.md) | `tests/e2e/collector-shelf.spec.ts` | `collector-shelf-wall`, `collector-shelf-wall-night`, `collector-shelf-tray`, `collector-shelf-spotlight` |
| `shelf-og-card` | `/@[handle]`, `/@[handle]/opengraph-image`, `/collectors/[handle]/opengraph-image` | `#19` | [`shelf-og-card.md`](./shelf-og-card.md) | `tests/e2e/shelf-og-card.spec.ts` | `shelf-og-mikoscent`, `shelf-og-jelo`, `og-<handle>-1200x630.png` |
| `auth-onboarding` | `/login`, `/onboarding`, `/shelf`, `/@[handle]` | `#20` | [`auth-onboarding.md`](./auth-onboarding.md) | `tests/e2e/auth-onboarding.spec.ts` | `auth-login`, `auth-login-register`, `auth-shelf-signed-out`, `auth-onboarding-form` |
| `shelf-writes` | `/fragrances/[slug]`, `/catalog`, `/`, `/houses/[slug]`, `/@[handle]` | `#21` | [`shelf-writes.md`](./shelf-writes.md) | `tests/e2e/shelf-writes.spec.ts` | `shelf-writes-fragrance-cta`, `shelf-writes-catalog-quick-add`, `shelf-writes-sheet`, `shelf-writes-owner-spotlight` |
| `reviews-signals` | `/fragrances/[slug]`, `/api/reviews/*`, `/api/similarity-votes/*`, `/api/inspired-by-links/*` | `#22` | [`reviews-signals.md`](./reviews-signals.md) | `tests/e2e/reviews-signals.spec.ts` | `reviews-signals-detail-empty`, `reviews-signals-sheet`, `reviews-signals-detail` |
| `catalog-submission` | `/catalog`, `/@[handle]`, `/api/uploads/presign`, `/api/catalog/submissions` | `#23` | [`catalog-submission.md`](./catalog-submission.md) | `tests/e2e/catalog-submission.spec.ts` | `catalog-submission-empty`, `catalog-submission-sheet`, `catalog-submission-owner-spotlight`, `catalog-submission-owner-wall` |
| `admin-moderation` | `/admin`, `/api/admin/*` | `#24` | [`admin-moderation.md`](./admin-moderation.md) | `tests/e2e/admin-moderation.spec.ts` | `admin-moderation-queue`, `admin-moderation-reports` |
| `rec-requests` | `/recs`, `/recs/[id]`, `/api/recs/*` | `#25` | [`rec-requests.md`](./rec-requests.md) | `tests/e2e/rec-requests.spec.ts` | `rec-requests-feed`, `rec-requests-filtered`, `rec-requests-detail-seeded`, `rec-requests-post-sheet`, `rec-requests-thread-live` |
| `copilot-retrieval` | `/copilot`, `/api/copilot/vibe-dupe` | `#26` | [`copilot-retrieval.md`](./copilot-retrieval.md) | `tests/e2e/copilot-retrieval.spec.ts` | `copilot-landing`, `copilot-vibe-dupe-results` |
| `copilot-personal` | `/copilot?tool=shelf-audit`, `/copilot?tool=what-to-wear`, `/api/copilot/shelf-audit`, `/api/copilot/what-to-wear` | `#27` | [`copilot-personal.md`](./copilot-personal.md) | `tests/e2e/copilot-personal.spec.ts` | `copilot-shelf-audit`, `copilot-what-to-wear` |
