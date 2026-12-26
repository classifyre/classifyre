-- Results of workflows are kept in a bucket, a PostgreSQL database or a
-- Databricks catalog (docs/prd/WF-workflows.md §5a), so the column no longer
-- says "bucket".
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = current_schema()
       AND table_name = 'storage_places' AND column_name = 'bucket'
  ) THEN
    ALTER TABLE "storage_places" RENAME COLUMN "bucket" TO "container";
  END IF;
END $$;

ALTER INDEX IF EXISTS "storage_places_source_id_bucket_key"
  RENAME TO "storage_places_source_id_container_key";
