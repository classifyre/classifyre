-- Persist upstream owner blocks at the Data Product level so blocks survive
-- Output Port edits and cannot be bypassed by adding a second Output Port or
-- dropping and re-adding a blocked Input Port.
CREATE TABLE IF NOT EXISTS "data_product_blocks" (
  "id"              TEXT NOT NULL,
  "data_product_id" TEXT NOT NULL,
  "scope_type"      TEXT NOT NULL,
  "scope_id"        TEXT NOT NULL,
  "reason"          TEXT,
  "blocked_by"      TEXT,
  "blocked_at"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lifted_by"       TEXT,
  "lifted_at"       TIMESTAMP(3),
  CONSTRAINT "data_product_blocks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "data_product_blocks_data_product_id_fkey"
    FOREIGN KEY ("data_product_id") REFERENCES "data_products"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "data_product_blocks_data_product_id_idx"
  ON "data_product_blocks"("data_product_id");
CREATE INDEX IF NOT EXISTS "data_product_blocks_scope_type_scope_id_idx"
  ON "data_product_blocks"("scope_type", "scope_id");

-- Backfill any currently blocked Input Ports into product-level blocks.
INSERT INTO "data_product_blocks" (
  "id",
  "data_product_id",
  "scope_type",
  "scope_id",
  "reason",
  "blocked_by",
  "blocked_at"
)
SELECT DISTINCT ON (
         ip."data_product_id",
         COALESCE(ip."blocked_scope_type", 'asset'),
         COALESCE(ip."blocked_scope_id", ip."source_asset_id")
       )
       md5(
         ip."data_product_id" || ':' ||
         COALESCE(ip."blocked_scope_type", 'asset') || ':' ||
         COALESCE(ip."blocked_scope_id", ip."source_asset_id")
       )::uuid::text,
       ip."data_product_id",
       COALESCE(ip."blocked_scope_type", 'asset'),
       COALESCE(ip."blocked_scope_id", ip."source_asset_id"),
       ip."blocked_reason",
       ip."blocked_by",
       COALESCE(ip."blocked_at", CURRENT_TIMESTAMP)
  FROM "data_product_input_ports" ip
 WHERE ip."is_blocked" = true
   AND COALESCE(ip."blocked_scope_id", ip."source_asset_id") IS NOT NULL
   AND NOT EXISTS (
     SELECT 1
       FROM "data_product_blocks" b
      WHERE b."data_product_id" = ip."data_product_id"
        AND b."scope_type" = COALESCE(ip."blocked_scope_type", 'asset')
        AND b."scope_id" = COALESCE(ip."blocked_scope_id", ip."source_asset_id")
        AND b."lifted_at" IS NULL
   );
