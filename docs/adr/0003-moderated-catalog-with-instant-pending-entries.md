# Moderated catalog with instant pending shelf entries

When a `Collector` submits a missing `Fragrance` via a `Catalog Submission`, it is added immediately to their own `Shelf` as `Pending` rather than blocking them until admin review, while remaining hidden from public search and catalog pages until a moderator approves or merges it into an existing entry.

## Considered Options

- **Strictly admin-curated queue**: Keeps data cleanest, but creates dead-end friction whenever a user tries to add a newly dropped local or indie fragrance.
- **Fully open / unmoderated public entries**: Zero friction, but quickly fractures reviews, `Inspired-By Link`s, and search across spelling duplicates.

## Consequences

- Catalog queries must scope visibility so `Pending` entries are visible only to their submitter (and moderators) until published or merged.
- Admin tooling needs a merge operation that cleanly repoints a submitter's `Shelf Entry` to the canonical `Fragrance` if a duplicate is submitted.
