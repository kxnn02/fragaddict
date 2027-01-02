-- Unify Philippine weather & wear taxonomy across reviews, rec_requests, and cached shelf audits (#73).
-- Idempotent: safe to re-run; preserves existing canonical values and original array ordering.

UPDATE "reviews"
SET "wear_contexts" = (
  SELECT COALESCE(
    jsonb_agg(mapped_val ORDER BY first_ord),
    '[]'::jsonb
  )
  FROM (
    SELECT
      CASE elem
        WHEN 'Commute / Heat' THEN 'Hot & Humid'
        WHEN 'Aircon / Office' THEN 'Office & Aircon'
        WHEN 'Rainy / Cool' THEN 'Rainy Days'
        WHEN 'Night Out / Date' THEN 'Date & Night'
        WHEN 'Casual / Everyday' THEN 'Everyday'
        ELSE elem
      END AS mapped_val,
      MIN(ord) AS first_ord
    FROM jsonb_array_elements_text("reviews"."wear_contexts") WITH ORDINALITY AS t(elem, ord)
    GROUP BY 1
  ) sub
)
WHERE "wear_contexts" ?| ARRAY[
  'Commute / Heat',
  'Aircon / Office',
  'Rainy / Cool',
  'Night Out / Date',
  'Casual / Everyday'
];
--> statement-breakpoint
UPDATE "rec_requests"
SET "wear_context" = CASE "wear_context"
  WHEN 'Commute / Heat' THEN 'Hot & Humid'
  WHEN 'Aircon / Office' THEN 'Office & Aircon'
  WHEN 'Rainy / Cool' THEN 'Rainy Days'
  WHEN 'Night Out / Date' THEN 'Date & Night'
  WHEN 'Casual / Everyday' THEN 'Everyday'
  ELSE "wear_context"
END
WHERE "wear_context" IN (
  'Commute / Heat',
  'Aircon / Office',
  'Rainy / Cool',
  'Night Out / Date',
  'Casual / Everyday'
);
--> statement-breakpoint
DELETE FROM "copilot_shelf_audit_cache";
--> statement-breakpoint
-- Clear fragrance_embeddings so ensureFragranceEmbeddings() re-indexes when
-- indexedCount < publishedCount, rebuilding search_document and vectors with
-- the unified Best for taxonomy on Staging and Production deploys.
DELETE FROM "fragrance_embeddings";
