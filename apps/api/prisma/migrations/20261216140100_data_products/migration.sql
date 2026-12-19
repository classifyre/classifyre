-- Governed Data Products (RFC-DP-001): greenfield replacement of legacy
-- Shared Datasets / Shared Assets with multi-port Data Products
-- (`products.<slug>.<port_name>`), auto-derived Input Ports, strict-floor
-- Output Ports, unified Product grants, access requests, versions, and
-- glossary bindings.

-- 1. Purge legacy SHARED_DATASET rows, edges, case evidence, and tables.
DELETE FROM "edges" e
 USING "assets" a
 WHERE a."source_type"::text = 'SHARED_DATASET'
   AND e."from_type" = 'asset' AND e."from_id" = a."id";

DELETE FROM "edges" e
 USING "assets" a
 WHERE a."source_type"::text = 'SHARED_DATASET'
   AND e."to_type" = 'asset' AND e."to_id" = a."id";

DELETE FROM "edges" e
 USING "sources" s
 WHERE s."type"::text = 'SHARED_DATASET'
   AND e."asserted_by_source_id" = s."id";

DELETE FROM "case_evidence"
 WHERE "source_type" = 'SHARED_DATASET';

-- Detach legacy data_requests FK before dropping shared_datasets.
ALTER TABLE "data_requests"
  DROP CONSTRAINT IF EXISTS "data_requests_dataset_asset_id_fkey";

DROP TABLE IF EXISTS "shared_dataset_blocks" CASCADE;
DROP TABLE IF EXISTS "shared_dataset_versions" CASCADE;
DROP TABLE IF EXISTS "shared_datasets" CASCADE;

DELETE FROM "sources"
 WHERE "type"::text = 'SHARED_DATASET';

DELETE FROM "assets"
 WHERE "source_type"::text = 'SHARED_DATASET';

-- 2. Rebuild AssetType enum without SHARED_DATASET (keeping DATA_PRODUCT).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM pg_enum
     WHERE enumtypid = '"AssetType"'::regtype
       AND enumlabel = 'SHARED_DATASET'
  ) THEN
    ALTER TYPE "AssetType" RENAME TO "AssetType_old";

    CREATE TYPE "AssetType" AS ENUM (
      'JIRA',
      'CONFLUENCE',
      'CROWD',
      'BITBUCKET',
      'SERVICEDESK',
      'XRAY',
      'GOOGLE_DRIVE',
      'GOOGLE_SHEETS',
      'GOOGLE_DOCS',
      'GOOGLE_SLIDES',
      'S3_COMPATIBLE_STORAGE',
      'AZURE_BLOB_STORAGE',
      'GOOGLE_CLOUD_STORAGE',
      'POSTGRESQL',
      'MYSQL',
      'MSSQL',
      'ORACLE',
      'HIVE',
      'DATABRICKS',
      'SNOWFLAKE',
      'DREMIO',
      'MONGODB',
      'NEO4J',
      'POWERBI',
      'TABLEAU',
      'KAFKA',
      'ELASTICSEARCH',
      'OPENSEARCH',
      'MEILISEARCH',
      'LOCAL_FOLDER',
      'MICROSOFT_365',
      'GOOGLE_WORKSPACE',
      'DROPBOX',
      'HUGGING_FACE',
      'GIT',
      'SANDBOX',
      'ICEBERG_REST',
      'DUCKLAKE',
      'TRINO',
      'ODBC',
      'ATHENA',
      'BIGQUERY',
      'REDSHIFT',
      'CUSTOM',
      'SALESFORCE',
      'HUBSPOT',
      'DYNAMICS_365',
      'ATTIO',
      'DELTA_SHARING',
      'DATA_PRODUCT'
    );

    ALTER TABLE "sources"
      ALTER COLUMN "type" TYPE "AssetType"
      USING ("type"::text::"AssetType");

    ALTER TABLE "assets"
      ALTER COLUMN "source_type" TYPE "AssetType"
      USING ("source_type"::text::"AssetType");

    DROP TYPE "AssetType_old";
  END IF;
END
$$;

-- 3. Create Data Products core tables.
CREATE TABLE IF NOT EXISTS "data_products" (
  "id"                TEXT NOT NULL,
  "slug"              TEXT NOT NULL,
  "name"              TEXT NOT NULL,
  "domain"            TEXT NOT NULL,
  "description"       TEXT NOT NULL DEFAULT '',
  "intended_audience" TEXT NOT NULL DEFAULT '',
  "sla_metadata"      JSONB NOT NULL DEFAULT '{}',
  "owner_user_ref"    TEXT NOT NULL,
  "steward_user_refs" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "owning_group_id"   TEXT NOT NULL,
  "lifecycle_status"  TEXT NOT NULL DEFAULT 'draft',
  "badge"             TEXT NOT NULL DEFAULT 'none',
  "promoted_at"       TIMESTAMP(3),
  "promoted_by"       TEXT,
  "certified_at"      TIMESTAMP(3),
  "certified_by"      TEXT,
  "current_version"   TEXT NOT NULL DEFAULT '1.0.0',
  "health_status"     TEXT NOT NULL DEFAULT 'healthy',
  "health_summary"    JSONB NOT NULL DEFAULT '{}',
  "sql_gateway_open"  BOOLEAN NOT NULL DEFAULT false,
  "tags"              TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "created_by"        TEXT,
  "created_at"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_by"        TEXT,
  "updated_at"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "data_products_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "data_products_slug_key" ON "data_products"("slug");
CREATE INDEX IF NOT EXISTS "data_products_domain_idx" ON "data_products"("domain");
CREATE INDEX IF NOT EXISTS "data_products_owning_group_id_idx" ON "data_products"("owning_group_id");
CREATE INDEX IF NOT EXISTS "data_products_lifecycle_badge_health_idx"
  ON "data_products"("lifecycle_status", "badge", "health_status");

CREATE TABLE IF NOT EXISTS "data_product_output_ports" (
  "id"                     TEXT NOT NULL,
  "data_product_id"        TEXT NOT NULL,
  "port_name"              TEXT NOT NULL,
  "display_name"           TEXT NOT NULL,
  "description"            TEXT NOT NULL DEFAULT '',
  "port_type"              TEXT NOT NULL DEFAULT 'live_sql',
  "backing_asset_id"       TEXT NOT NULL,
  "owning_group_id"        TEXT NOT NULL,
  "sql_definition"         TEXT,
  "source_asset_id"        TEXT,
  "selected_columns"       TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "inputs"                 TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "columns"                JSONB NOT NULL DEFAULT '[]',
  "lineage"                JSONB NOT NULL DEFAULT '[]',
  "materialization_cfg"    JSONB,
  "external_share_cfg"     JSONB,
  "revision"               INTEGER NOT NULL DEFAULT 1,
  "is_required_for_health" BOOLEAN NOT NULL DEFAULT true,
  "sql_gateway_override"   BOOLEAN,
  "runtime_status"         TEXT NOT NULL DEFAULT 'ok',
  "unavailable_at"         TIMESTAMP(3),
  "unavailable_why"        TEXT,
  "sample_queries"         JSONB NOT NULL DEFAULT '[]',
  "created_by"             TEXT,
  "created_at"             TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_by"             TEXT,
  "updated_at"             TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "data_product_output_ports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "data_product_output_ports_data_product_id_fkey"
    FOREIGN KEY ("data_product_id") REFERENCES "data_products"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "data_product_output_ports_backing_asset_id_fkey"
    FOREIGN KEY ("backing_asset_id") REFERENCES "assets"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "data_product_output_ports_source_asset_id_fkey"
    FOREIGN KEY ("source_asset_id") REFERENCES "assets"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "data_product_output_ports_backing_asset_id_key"
  ON "data_product_output_ports"("backing_asset_id");
CREATE UNIQUE INDEX IF NOT EXISTS "data_product_output_ports_product_port_name_key"
  ON "data_product_output_ports"("data_product_id", "port_name");
CREATE INDEX IF NOT EXISTS "data_product_output_ports_data_product_id_idx"
  ON "data_product_output_ports"("data_product_id");
CREATE INDEX IF NOT EXISTS "data_product_output_ports_owning_group_id_idx"
  ON "data_product_output_ports"("owning_group_id");
CREATE INDEX IF NOT EXISTS "data_product_output_ports_inputs_idx"
  ON "data_product_output_ports" USING GIN ("inputs");

CREATE TABLE IF NOT EXISTS "data_product_input_ports" (
  "id"                      TEXT NOT NULL,
  "data_product_id"         TEXT NOT NULL,
  "output_port_id"          TEXT,
  "input_kind"              TEXT NOT NULL DEFAULT 'catalog_asset',
  "source_asset_id"         TEXT,
  "upstream_output_port_id" TEXT,
  "external_ref_uri"        TEXT,
  "derivation_mode"         TEXT NOT NULL DEFAULT 'auto_derived',
  "is_blocked"              BOOLEAN NOT NULL DEFAULT false,
  "blocked_scope_type"      TEXT,
  "blocked_scope_id"        TEXT,
  "blocked_by"              TEXT,
  "blocked_at"              TIMESTAMP(3),
  "blocked_reason"          TEXT,
  "owning_group_has_access" BOOLEAN NOT NULL DEFAULT true,
  "last_checked_at"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at"              TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "data_product_input_ports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "data_product_input_ports_data_product_id_fkey"
    FOREIGN KEY ("data_product_id") REFERENCES "data_products"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "data_product_input_ports_output_port_id_fkey"
    FOREIGN KEY ("output_port_id") REFERENCES "data_product_output_ports"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "data_product_input_ports_source_asset_id_fkey"
    FOREIGN KEY ("source_asset_id") REFERENCES "assets"("id")
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "data_product_input_ports_upstream_output_port_id_fkey"
    FOREIGN KEY ("upstream_output_port_id") REFERENCES "data_product_output_ports"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "data_product_input_ports_output_port_source_asset_key"
  ON "data_product_input_ports"("output_port_id", "source_asset_id");
CREATE INDEX IF NOT EXISTS "data_product_input_ports_source_asset_id_idx"
  ON "data_product_input_ports"("source_asset_id");
CREATE INDEX IF NOT EXISTS "data_product_input_ports_data_product_id_idx"
  ON "data_product_input_ports"("data_product_id");
CREATE INDEX IF NOT EXISTS "data_product_input_ports_upstream_output_port_id_idx"
  ON "data_product_input_ports"("upstream_output_port_id");

CREATE TABLE IF NOT EXISTS "data_product_versions" (
  "id"              TEXT NOT NULL,
  "data_product_id" TEXT NOT NULL,
  "version"         TEXT NOT NULL,
  "change_summary"  TEXT NOT NULL DEFAULT '',
  "ports_snapshot"  JSONB NOT NULL,
  "odps_manifest"   JSONB NOT NULL DEFAULT '{}',
  "published_by"    TEXT,
  "published_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "data_product_versions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "data_product_versions_data_product_id_fkey"
    FOREIGN KEY ("data_product_id") REFERENCES "data_products"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "data_product_versions_product_version_key"
  ON "data_product_versions"("data_product_id", "version");
CREATE INDEX IF NOT EXISTS "data_product_versions_product_published_at_idx"
  ON "data_product_versions"("data_product_id", "published_at");

CREATE TABLE IF NOT EXISTS "data_product_grants" (
  "id"              TEXT NOT NULL,
  "data_product_id" TEXT NOT NULL,
  "group_id"        TEXT NOT NULL,
  "role"            TEXT NOT NULL DEFAULT 'data-reader',
  "expires_at"      TIMESTAMP(3),
  "granted_by"      TEXT,
  "created_at"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "data_product_grants_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "data_product_grants_data_product_id_fkey"
    FOREIGN KEY ("data_product_id") REFERENCES "data_products"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "data_product_grants_product_group_role_key"
  ON "data_product_grants"("data_product_id", "group_id", "role");
CREATE INDEX IF NOT EXISTS "data_product_grants_group_id_idx"
  ON "data_product_grants"("group_id");

CREATE TABLE IF NOT EXISTS "data_product_access_requests" (
  "id"               TEXT NOT NULL,
  "data_product_id"  TEXT NOT NULL,
  "requester_ref"    TEXT NOT NULL,
  "group_id"         TEXT NOT NULL,
  "reason"           TEXT NOT NULL,
  "duration_days"    INTEGER NOT NULL DEFAULT 90,
  "status"           TEXT NOT NULL DEFAULT 'PENDING',
  "decided_by"       TEXT,
  "decided_at"       TIMESTAMP(3),
  "decision_note"    TEXT,
  "grant_id"         TEXT,
  "grant_expires_at" TIMESTAMP(3),
  "created_at"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "data_product_access_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "data_product_access_requests_data_product_id_fkey"
    FOREIGN KEY ("data_product_id") REFERENCES "data_products"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "data_product_access_requests_product_status_idx"
  ON "data_product_access_requests"("data_product_id", "status");
CREATE INDEX IF NOT EXISTS "data_product_access_requests_requester_idx"
  ON "data_product_access_requests"("requester_ref");

CREATE TABLE IF NOT EXISTS "data_product_glossary_terms" (
  "data_product_id"  TEXT NOT NULL,
  "glossary_term_id" TEXT NOT NULL,
  CONSTRAINT "data_product_glossary_terms_pkey" PRIMARY KEY ("data_product_id", "glossary_term_id"),
  CONSTRAINT "data_product_glossary_terms_product_fkey"
    FOREIGN KEY ("data_product_id") REFERENCES "data_products"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "data_product_glossary_terms_term_fkey"
    FOREIGN KEY ("glossary_term_id") REFERENCES "glossary_terms"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

-- 4. Update data_requests & data_request_deliveries to reference Data Products & Output Ports.
ALTER TABLE "data_requests"
  DROP COLUMN IF EXISTS "dataset_asset_id",
  DROP COLUMN IF EXISTS "delivered_version",
  ADD COLUMN IF NOT EXISTS "data_product_id" TEXT,
  ADD COLUMN IF NOT EXISTS "output_port_id" TEXT,
  ADD COLUMN IF NOT EXISTS "delivered_version" TEXT,
  ADD COLUMN IF NOT EXISTS "delivered_port_revision" INTEGER;

DO $$ BEGIN
  ALTER TABLE "data_requests"
    ADD CONSTRAINT "data_requests_data_product_id_fkey"
    FOREIGN KEY ("data_product_id") REFERENCES "data_products"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "data_requests"
    ADD CONSTRAINT "data_requests_output_port_id_fkey"
    FOREIGN KEY ("output_port_id") REFERENCES "data_product_output_ports"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DROP INDEX IF EXISTS "data_requests_dataset_asset_id_idx";
CREATE INDEX IF NOT EXISTS "data_requests_data_product_id_idx"
  ON "data_requests"("data_product_id");
CREATE INDEX IF NOT EXISTS "data_requests_output_port_id_idx"
  ON "data_requests"("output_port_id");

DELETE FROM "data_request_deliveries";

ALTER TABLE "data_request_deliveries"
  DROP COLUMN IF EXISTS "dataset_asset_id",
  DROP COLUMN IF EXISTS "dataset_version",
  ADD COLUMN IF NOT EXISTS "data_product_id" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "output_port_id" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "product_version" TEXT NOT NULL DEFAULT '1.0.0',
  ADD COLUMN IF NOT EXISTS "port_revision" INTEGER NOT NULL DEFAULT 1;

-- 5. Add Data Product scoping to SQL connections.
ALTER TABLE "data_connections"
  ADD COLUMN IF NOT EXISTS "scope_data_product_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- 6. Reserve `products` SQL name for the built-in Data Products source.
UPDATE "sources" AS s
   SET "sql_name" = (
     SELECT c.candidate
       FROM (SELECT 'products_source' AS candidate, 1 AS n
             UNION ALL
             SELECT 'products_source_' || g, g FROM generate_series(2, 999) AS g) AS c
      WHERE NOT EXISTS (SELECT 1 FROM "sources" AS o WHERE o."sql_name" = c.candidate)
      ORDER BY c.n
      LIMIT 1)
 WHERE s."sql_name" = 'products' AND s."type"::text <> 'DATA_PRODUCT';

INSERT INTO "sources" ("id", "name", "description", "type", "config", "sql_name", "updated_at")
SELECT md5(random()::text || clock_timestamp()::text)::uuid::text,
       'Data products',
       'Governed Data Products exposed as SQL output ports. Built in: never scanned, never deleted.',
       'DATA_PRODUCT',
       '{"type": "DATA_PRODUCT"}'::jsonb,
       'products',
       CURRENT_TIMESTAMP
 WHERE NOT EXISTS (SELECT 1 FROM "sources" WHERE "type"::text = 'DATA_PRODUCT');
