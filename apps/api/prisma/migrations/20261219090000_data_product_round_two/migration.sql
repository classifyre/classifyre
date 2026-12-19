-- Data Products, outside feedback round 2 (design 2026-12-19).

-- What an owner agreed to: the columns of their table, the owning group and,
-- optionally, until when. A change the approval does not cover is asked as
-- `pending_change` while the approval keeps serving what is live.
ALTER TABLE "data_product_input_consents"
  ADD COLUMN IF NOT EXISTS "expires_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "approved_columns" JSONB,
  ADD COLUMN IF NOT EXISTS "approved_owning_group_id" TEXT,
  ADD COLUMN IF NOT EXISTS "pending_change" JSONB,
  ADD COLUMN IF NOT EXISTS "reminded_at" TIMESTAMP(3);

-- Approvals from before: the owning group and the columns in use today.
UPDATE "data_product_input_consents" c
SET "approved_owning_group_id" = p."owning_group_id"
FROM "data_products" p
WHERE p."id" = c."data_product_id"
  AND c."status" = 'approved'
  AND c."approved_owning_group_id" IS NULL;

UPDATE "data_product_input_consents" c
SET "approved_columns" = used."columns"
FROM (
  SELECT port."data_product_id",
         upstream->>'assetId' AS "asset_id",
         jsonb_agg(DISTINCT lower(upstream->>'column') ORDER BY lower(upstream->>'column')) AS "columns"
  FROM "data_product_output_ports" port,
       jsonb_array_elements(CASE WHEN jsonb_typeof(port."columns") = 'array' THEN port."columns" ELSE '[]'::jsonb END) AS col,
       jsonb_array_elements(CASE WHEN jsonb_typeof(col->'upstreams') = 'array' THEN col->'upstreams' ELSE '[]'::jsonb END) AS upstream
  WHERE port."version_id" IS NULL
  GROUP BY port."data_product_id", upstream->>'assetId'
) used
WHERE used."data_product_id" = c."data_product_id"
  AND used."asset_id" = c."asset_id"
  AND c."status" = 'approved'
  AND c."approved_columns" IS NULL;

CREATE INDEX IF NOT EXISTS "data_product_input_consents_expires_at_idx"
  ON "data_product_input_consents" ("expires_at")
  WHERE "expires_at" IS NOT NULL;

-- Deprecation with an end date and, optionally, what to use instead.
ALTER TABLE "data_products"
  ADD COLUMN IF NOT EXISTS "sunset_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "replacement_product_id" TEXT,
  ADD COLUMN IF NOT EXISTS "deprecation_note" TEXT,
  ADD COLUMN IF NOT EXISTS "sunset_reminded_at" TIMESTAMP(3),
  -- Certified products: `active`, `suspended` (health is not healthy) or
  -- `recertify` (a major version or a new ungoverned input). Null otherwise.
  ADD COLUMN IF NOT EXISTS "certification_state" TEXT,
  ADD COLUMN IF NOT EXISTS "certification_reason" TEXT;

UPDATE "data_products"
SET "certification_state" = 'active'
WHERE "badge" = 'certified' AND "certification_state" IS NULL;

CREATE INDEX IF NOT EXISTS "data_products_sunset_at_idx"
  ON "data_products" ("sunset_at")
  WHERE "sunset_at" IS NOT NULL;
