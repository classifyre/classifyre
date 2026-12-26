-- Data Products built by a workflow (docs/prd/DP-data-products.md): an output
-- port names the workflow and output its table comes from, also before the
-- first run made that table.
ALTER TABLE "data_product_output_ports"
  ADD COLUMN IF NOT EXISTS "workflow_id" TEXT,
  ADD COLUMN IF NOT EXISTS "workflow_output" TEXT,
  ADD COLUMN IF NOT EXISTS "publish_as" TEXT,
  ADD COLUMN IF NOT EXISTS "publish_held" TEXT;

CREATE INDEX IF NOT EXISTS "data_product_output_ports_workflow_id_idx"
  ON "data_product_output_ports" ("workflow_id");
