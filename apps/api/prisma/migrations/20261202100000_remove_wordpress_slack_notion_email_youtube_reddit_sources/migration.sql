-- WordPress, Slack, Notion, Email, YouTube and Reddit are no longer sources
-- (the "Web & UGC" and "Social Media" catalog groups go with them). Remove
-- every source of those types together with what hangs off it, then drop the
-- values from the AssetType enum. No data is carried over.
--
-- Mirrors SourceService.deleteSource: `edges` has no foreign key (an endpoint
-- can be an external URN), so the links that name these assets — lineage,
-- duplicates, links people drew, and what the sources' notebooks asserted —
-- are deleted explicitly. Everything else cascades from the source: its
-- runners (scans), assets, findings and their evidence analyses, extractions
-- and schedules. A source with an owner is removed too: the type no longer
-- exists, so there is nothing left to govern.

DELETE FROM "edges" e
 USING "assets" a
 WHERE a."source_type"::text IN ('WORDPRESS', 'SLACK', 'NOTION', 'EMAIL', 'YOUTUBE', 'REDDIT')
   AND e."from_type" = 'asset' AND e."from_id" = a."id";

DELETE FROM "edges" e
 USING "assets" a
 WHERE a."source_type"::text IN ('WORDPRESS', 'SLACK', 'NOTION', 'EMAIL', 'YOUTUBE', 'REDDIT')
   AND e."to_type" = 'asset' AND e."to_id" = a."id";

DELETE FROM "edges" e
 USING "sources" s
 WHERE s."type"::text IN ('WORDPRESS', 'SLACK', 'NOTION', 'EMAIL', 'YOUTUBE', 'REDDIT')
   AND e."asserted_by_source_id" = s."id";

-- Case-evidence snapshots outlive their source on purpose, but a snapshot of a
-- type that no longer exists has nothing to render against.
DELETE FROM "case_evidence"
 WHERE "source_type" IN ('WORDPRESS', 'SLACK', 'NOTION', 'EMAIL', 'YOUTUBE', 'REDDIT');

DELETE FROM "sources"
 WHERE "type"::text IN ('WORDPRESS', 'SLACK', 'NOTION', 'EMAIL', 'YOUTUBE', 'REDDIT');

-- Orphans only: assets cascade from their source, this covers rows written
-- against a type without a surviving source.
DELETE FROM "assets"
 WHERE "source_type"::text IN ('WORDPRESS', 'SLACK', 'NOTION', 'EMAIL', 'YOUTUBE', 'REDDIT');

-- PostgreSQL cannot drop an enum value, so the type is rebuilt. Guarded so a
-- re-run (the migration is applied per workspace schema) is a no-op.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM pg_enum
     WHERE enumtypid = '"AssetType"'::regtype
       AND enumlabel IN ('WORDPRESS', 'SLACK', 'NOTION', 'EMAIL', 'YOUTUBE', 'REDDIT')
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
      'SHARED_DATASET'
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
