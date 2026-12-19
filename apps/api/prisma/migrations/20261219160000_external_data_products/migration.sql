-- Data Products: a port runs as its product's team, and external Data
-- Products (design 2026-12-19, external Data Products).

-- A port always runs as the product's owning group: consent, masks and access
-- are given to that one team. Ports that were given another group follow the
-- product.
UPDATE "data_product_output_ports" p
SET "owning_group_id" = d."owning_group_id"
FROM "data_products" d
WHERE d."id" = p."data_product_id"
  AND d."owning_group_id" IS NOT NULL
  AND p."owning_group_id" IS DISTINCT FROM d."owning_group_id";

-- How a product's ports are built: `live_sql` or `external`.
ALTER TABLE "data_products"
  ADD COLUMN IF NOT EXISTS "build_kind" TEXT NOT NULL DEFAULT 'live_sql';

-- An external port reads one scanned table with an explicit column list.
ALTER TABLE "data_product_output_ports"
  ADD COLUMN IF NOT EXISTS "target_asset_id" TEXT,
  ADD COLUMN IF NOT EXISTS "transformation_url" TEXT,
  ADD COLUMN IF NOT EXISTS "linked_asset_id" TEXT,
  ADD COLUMN IF NOT EXISTS "lineage_inputs" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "lineage_coverage" TEXT,
  ADD COLUMN IF NOT EXISTS "target_columns" JSONB;

CREATE INDEX IF NOT EXISTS "data_product_output_ports_target_asset_id_idx"
  ON "data_product_output_ports" ("target_asset_id");
