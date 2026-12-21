-- Data Products, design first (docs/superpowers/specs/2026-12-17-data-products-design-first-design.md):
-- an Output Port may exist as a draft before it is published, a product may be
-- proposed before a team owns it, and owners of governed inputs consent.

-- 1. Ports without a backing asset are drafts; products without a group are proposals.
ALTER TABLE "data_products" ALTER COLUMN "owning_group_id" DROP NOT NULL;

ALTER TABLE "data_product_output_ports"
  ALTER COLUMN "backing_asset_id" DROP NOT NULL,
  ALTER COLUMN "owning_group_id" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "draft" JSONB,
  ADD COLUMN IF NOT EXISTS "draft_version" INTEGER NOT NULL DEFAULT 0;

-- 2. AI and consumer guidance (ODPS `context`), per product and per port.
ALTER TABLE "data_products"
  ADD COLUMN IF NOT EXISTS "context" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "data_product_output_ports"
  ADD COLUMN IF NOT EXISTS "context" JSONB NOT NULL DEFAULT '{}';

-- 3. One port type: a governed table was already stored with its projection SQL.
UPDATE "data_product_output_ports" SET "port_type" = 'live_sql' WHERE "port_type" <> 'live_sql';
ALTER TABLE "data_product_output_ports"
  DROP COLUMN IF EXISTS "source_asset_id",
  DROP COLUMN IF EXISTS "selected_columns",
  DROP COLUMN IF EXISTS "materialization_cfg",
  DROP COLUMN IF EXISTS "external_share_cfg";

-- A product that already serves rows is active, whatever it was called.
UPDATE "data_products" p SET "lifecycle_status" = 'active'
 WHERE p."lifecycle_status" = 'draft'
   AND EXISTS (SELECT 1 FROM "data_product_output_ports" o
                WHERE o."data_product_id" = p."id" AND o."backing_asset_id" IS NOT NULL);

-- 4. Consent: one decision per product and input table.
CREATE TABLE IF NOT EXISTS "data_product_input_consents" (
  "id"              TEXT NOT NULL,
  "data_product_id" TEXT NOT NULL,
  "asset_id"        TEXT NOT NULL,
  "status"          TEXT NOT NULL,
  "reason"          TEXT NOT NULL,
  "basis_role"      TEXT,
  "basis_ref"       TEXT,
  "requested_by"    TEXT,
  "requested_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decided_by"      TEXT,
  "decided_at"      TIMESTAMP(3),
  "note"            TEXT,
  CONSTRAINT "data_product_input_consents_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "data_product_input_consents_data_product_id_fkey"
    FOREIGN KEY ("data_product_id") REFERENCES "data_products"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "data_product_input_consents_asset_id_fkey"
    FOREIGN KEY ("asset_id") REFERENCES "assets"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "data_product_input_consents_product_asset_key"
  ON "data_product_input_consents"("data_product_id", "asset_id");
CREATE INDEX IF NOT EXISTS "data_product_input_consents_asset_id_status_idx"
  ON "data_product_input_consents"("asset_id", "status");

-- Inputs already in use keep working: governed tables (an open owner on the
-- table or its source) and other products' ports.
INSERT INTO "data_product_input_consents"
  ("id", "data_product_id", "asset_id", "status", "reason", "requested_at", "decided_at")
SELECT md5(ip."data_product_id" || ':' || ip."source_asset_id")::uuid::text,
       ip."data_product_id", ip."source_asset_id", 'approved', 'existing_use',
       MIN(ip."created_at"), CURRENT_TIMESTAMP
  FROM "data_product_input_ports" ip
  JOIN "assets" a ON a."id" = ip."source_asset_id"
 WHERE EXISTS (
         SELECT 1 FROM "governance_roles" g
          WHERE g."role"::text = 'OWNER' AND g."date_out" IS NULL
            AND ((g."scope_type"::text = 'ASSET' AND g."scope_id" = a."id")
              OR (g."scope_type"::text = 'SOURCE' AND g."scope_id" = a."source_id")))
    OR a."source_type"::text = 'DATA_PRODUCT'
 GROUP BY ip."data_product_id", ip."source_asset_id"
ON CONFLICT DO NOTHING;
