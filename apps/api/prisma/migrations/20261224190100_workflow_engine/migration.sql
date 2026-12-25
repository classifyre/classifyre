-- Where a workflow runs its code: the Spark source it names, or here.
ALTER TABLE "workflows" ADD COLUMN IF NOT EXISTS "engine_source_id" TEXT;
CREATE INDEX IF NOT EXISTS "workflows_engine_source_id_idx" ON "workflows"("engine_source_id");
