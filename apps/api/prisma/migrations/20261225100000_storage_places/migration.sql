-- Files (results of workflows, uploads) are kept in a bucket of an S3 source
-- somebody chose, not in one the installation provides
-- (docs/prd/WF-workflows.md §5a).
CREATE TABLE IF NOT EXISTS "storage_places" (
  "id" TEXT NOT NULL,
  "source_id" TEXT NOT NULL,
  "bucket" TEXT NOT NULL,
  "test" JSONB,
  "created_by" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "storage_places_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "storage_places_source_id_bucket_key"
  ON "storage_places"("source_id", "bucket");

ALTER TABLE "sources" ADD COLUMN IF NOT EXISTS "workflow_storage" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "sources" ADD COLUMN IF NOT EXISTS "storage_place_id" TEXT;
ALTER TABLE "workflows" ADD COLUMN IF NOT EXISTS "storage_place_id" TEXT;
ALTER TABLE "workflow_runs" ADD COLUMN IF NOT EXISTS "storage_place_id" TEXT;
ALTER TABLE "source_files" ADD COLUMN IF NOT EXISTS "storage_place_id" TEXT;

CREATE INDEX IF NOT EXISTS "sources_storage_place_id_idx" ON "sources"("storage_place_id");
CREATE INDEX IF NOT EXISTS "workflows_storage_place_id_idx" ON "workflows"("storage_place_id");
CREATE INDEX IF NOT EXISTS "workflow_runs_storage_place_id_idx" ON "workflow_runs"("storage_place_id");
CREATE INDEX IF NOT EXISTS "source_files_storage_place_id_idx" ON "source_files"("storage_place_id");

-- RESTRICT: a place that still holds files is never forgotten.
ALTER TABLE "storage_places" DROP CONSTRAINT IF EXISTS "storage_places_source_id_fkey";
ALTER TABLE "storage_places" ADD CONSTRAINT "storage_places_source_id_fkey"
  FOREIGN KEY ("source_id") REFERENCES "sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sources" DROP CONSTRAINT IF EXISTS "sources_storage_place_id_fkey";
ALTER TABLE "sources" ADD CONSTRAINT "sources_storage_place_id_fkey"
  FOREIGN KEY ("storage_place_id") REFERENCES "storage_places"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "workflows" DROP CONSTRAINT IF EXISTS "workflows_storage_place_id_fkey";
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_storage_place_id_fkey"
  FOREIGN KEY ("storage_place_id") REFERENCES "storage_places"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "workflow_runs" DROP CONSTRAINT IF EXISTS "workflow_runs_storage_place_id_fkey";
ALTER TABLE "workflow_runs" ADD CONSTRAINT "workflow_runs_storage_place_id_fkey"
  FOREIGN KEY ("storage_place_id") REFERENCES "storage_places"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "source_files" DROP CONSTRAINT IF EXISTS "source_files_storage_place_id_fkey";
ALTER TABLE "source_files" ADD CONSTRAINT "source_files_storage_place_id_fkey"
  FOREIGN KEY ("storage_place_id") REFERENCES "storage_places"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
