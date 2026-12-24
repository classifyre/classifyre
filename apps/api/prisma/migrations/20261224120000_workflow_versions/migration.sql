-- Every saved state of a workflow, with who saved it and why, and whether
-- agents connected over MCP may change it (docs/prd/WF-workflows.md §6a, §6b).

ALTER TABLE "workflows" ADD COLUMN IF NOT EXISTS "agent_access" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "workflow_versions" (
  "id"            TEXT NOT NULL,
  "workflow_id"   TEXT NOT NULL,
  "revision"      INTEGER NOT NULL,
  "actor"         TEXT,
  "note"          TEXT,
  "snapshot"      JSONB NOT NULL,
  "changes"       JSONB NOT NULL DEFAULT '[]',
  "restored_from" INTEGER,
  "created_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "workflow_versions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "workflow_versions_workflow_id_revision_key"
  ON "workflow_versions"("workflow_id", "revision");

DO $$ BEGIN
  ALTER TABLE "workflow_versions"
    ADD CONSTRAINT "workflow_versions_workflow_id_fkey"
    FOREIGN KEY ("workflow_id") REFERENCES "workflows"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Workflows from before start their history with what they are now.
INSERT INTO "workflow_versions"
  ("id", "workflow_id", "revision", "snapshot", "created_at")
SELECT
  gen_random_uuid()::text, w."id", w."revision",
  jsonb_build_object(
    'name', w."name",
    'description', w."description",
    'cells', w."cells",
    'inputs', w."inputs",
    'outputs', w."outputs",
    'packages', w."packages",
    'variables', w."variables",
    'secretNames', (
      SELECT coalesce(jsonb_agg(k ORDER BY k), '[]'::jsonb)
      FROM jsonb_object_keys(w."secrets") AS k
    ),
    'schedule', CASE WHEN w."schedule_enabled"
      THEN jsonb_build_object('cron', w."schedule_cron", 'timezone', w."schedule_timezone")
      ELSE 'null'::jsonb END
  ),
  w."updated_at"
FROM "workflows" w
ON CONFLICT ("workflow_id", "revision") DO NOTHING;
