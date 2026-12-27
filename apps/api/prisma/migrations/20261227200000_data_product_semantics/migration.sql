-- Metrics, keys and links on a Data Product (docs/prd/semantic_layer/01 §4).
-- One document per product and version, as `context` and `columns` are.
ALTER TABLE "data_products"
  ADD COLUMN IF NOT EXISTS "semantics" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "semantics_draft" JSONB,
  ADD COLUMN IF NOT EXISTS "semantics_draft_version" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "data_product_versions"
  ADD COLUMN IF NOT EXISTS "semantics_snapshot" JSONB NOT NULL DEFAULT '{}';

-- What was asked, beside the SQL that ran.
ALTER TABLE "query_runs"
  ADD COLUMN IF NOT EXISTS "metric_query" JSONB;
