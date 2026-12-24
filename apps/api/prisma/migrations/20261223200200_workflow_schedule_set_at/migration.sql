-- When a workflow's schedule was last set: a window from before then is not
-- one it missed (docs/prd/WF-workflows.md).
ALTER TABLE "workflows" ADD COLUMN IF NOT EXISTS "schedule_set_at" TIMESTAMP(3);
