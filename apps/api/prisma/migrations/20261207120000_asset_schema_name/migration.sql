-- The schema an asset lives in, as a column (POST /search/assets `schema`,
-- GET /search/assets/schemas, POST /explore/overview).
--
-- Connectors write it into metadata (`schema`; catalogs call it `namespace`).
-- Filtering and grouping on the JSONB path would read every asset's metadata;
-- a stored generated column with an index answers "the schemas of this
-- source, and how many assets each" from the index alone, and keeps itself in
-- step with every write. Nothing writes it: PostgreSQL rejects a write to a
-- generated column.
ALTER TABLE "assets"
  ADD COLUMN IF NOT EXISTS "schema_name" text
  GENERATED ALWAYS AS (
    NULLIF(COALESCE("metadata"->>'schema', "metadata"->>'namespace'), '')
  ) STORED;

CREATE INDEX IF NOT EXISTS "assets_source_id_schema_name_idx"
  ON "assets" ("source_id", "schema_name");
