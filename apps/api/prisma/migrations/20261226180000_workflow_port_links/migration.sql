-- Data Products that shared the result of a workflow before output ports named
-- the workflow behind them (docs/prd/DP-data-products.md). Without the link the
-- workflow looks free, and its output could be renamed under their readers.
-- A draft port has its table in the draft only. Two products that already share
-- one workflow both keep their link: the older one holds the workflow.
UPDATE "data_product_output_ports" p
   SET "workflow_id" = w."id",
       "workflow_output" = a."metadata"->>'object_key'
  FROM "assets" a
  JOIN "workflows" w ON w."source_id" = a."source_id"
 WHERE p."workflow_id" IS NULL
   AND p."version_id" IS NULL
   AND p."port_type" = 'external_table'
   AND a."id" = COALESCE(
         p."target_asset_id", p."draft"->'external'->>'targetAssetId')
   AND a."metadata"->>'object_key' IS NOT NULL;
