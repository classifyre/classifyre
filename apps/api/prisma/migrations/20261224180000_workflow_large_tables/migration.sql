-- Large tables in workflows (docs/prd/WF-workflows.md §5a): the rows a read
-- delivers are a file in object storage, and an admin decides how many.

ALTER TABLE "query_runs" ADD COLUMN IF NOT EXISTS "result_key" TEXT;
ALTER TABLE "data_query_settings" ADD COLUMN IF NOT EXISTS "workflow_max_rows" INTEGER;
