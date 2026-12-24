-- Runs of workflows: never two at once, and a clean-up that is remembered
-- (docs/prd/WF-workflows.md §5).

ALTER TABLE "workflow_runs" ADD COLUMN IF NOT EXISTS "copies_deleted_at" TIMESTAMP(3);
ALTER TABLE "workflow_runs" ADD COLUMN IF NOT EXISTS "files_deleted_at" TIMESTAMP(3);

-- Where two were started at the same moment, the newer one goes on.
UPDATE "workflow_runs" r
   SET "status" = 'ERROR',
       "error" = '{"code": "lost", "message": "Another run of this workflow was started at the same moment."}'::jsonb,
       "token_hash" = NULL,
       "finished_at" = CURRENT_TIMESTAMP
 WHERE r."status" IN ('PENDING', 'RUNNING', 'CHECKING')
   AND EXISTS (
     SELECT 1 FROM "workflow_runs" n
      WHERE n."workflow_id" = r."workflow_id"
        AND n."kind" = r."kind"
        AND n."status" IN ('PENDING', 'RUNNING', 'CHECKING')
        AND (n."created_at", n."id") > (r."created_at", r."id")
   );

CREATE UNIQUE INDEX IF NOT EXISTS "workflow_runs_one_active_key"
  ON "workflow_runs" ("workflow_id", "kind")
  WHERE "status" IN ('PENDING', 'RUNNING', 'CHECKING');
