-- Workflows: custom code that reads governed tables and builds new ones
-- (docs/prd/WF-workflows.md).

CREATE TABLE IF NOT EXISTS "workflows" (
  "id"                TEXT NOT NULL,
  "name"              TEXT NOT NULL,
  "description"       TEXT,
  "owner_sub"         TEXT NOT NULL,
  "source_id"         TEXT NOT NULL,
  "revision"          INTEGER NOT NULL DEFAULT 1,
  "cells"             JSONB NOT NULL DEFAULT '[]',
  "inputs"            JSONB NOT NULL DEFAULT '[]',
  "outputs"           JSONB NOT NULL DEFAULT '[]',
  "packages"          JSONB NOT NULL DEFAULT '[]',
  "variables"         JSONB NOT NULL DEFAULT '{}',
  "secrets"           JSONB NOT NULL DEFAULT '{}',
  "schedule_enabled"  BOOLEAN NOT NULL DEFAULT false,
  "schedule_cron"     TEXT,
  "schedule_timezone" TEXT DEFAULT 'UTC',
  "published_run_id"  TEXT,
  "created_by"        TEXT,
  "created_at"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "workflows_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "workflows_source_id_key" ON "workflows"("source_id");
CREATE INDEX IF NOT EXISTS "workflows_owner_sub_idx" ON "workflows"("owner_sub");

CREATE TABLE IF NOT EXISTS "workflow_runs" (
  "id"             TEXT NOT NULL,
  "workflow_id"    TEXT NOT NULL,
  "kind"           "WorkflowRunKind" NOT NULL DEFAULT 'RUN',
  "status"         "WorkflowRunStatus" NOT NULL DEFAULT 'PENDING',
  "revision"       INTEGER NOT NULL,
  "snapshot"       JSONB NOT NULL,
  "target_cell_id" TEXT,
  "run_as"         TEXT NOT NULL,
  "triggered_by"   TEXT,
  "token_hash"     TEXT,
  "reads"          JSONB NOT NULL DEFAULT '[]',
  "outputs"        JSONB NOT NULL DEFAULT '[]',
  "result"         JSONB,
  "error"          JSONB,
  "runner_id"      TEXT,
  "job_name"       TEXT,
  "job_namespace"  TEXT,
  "started_at"     TIMESTAMP(3),
  "finished_at"    TIMESTAMP(3),
  "published_at"   TIMESTAMP(3),
  "created_at"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "workflow_runs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "workflow_runs_workflow_id_created_at_idx"
  ON "workflow_runs"("workflow_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "workflow_runs_status_idx" ON "workflow_runs"("status");

DO $$ BEGIN
  ALTER TABLE "workflows"
    ADD CONSTRAINT "workflows_source_id_fkey"
    FOREIGN KEY ("source_id") REFERENCES "sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "workflow_runs"
    ADD CONSTRAINT "workflow_runs_workflow_id_fkey"
    FOREIGN KEY ("workflow_id") REFERENCES "workflows"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
