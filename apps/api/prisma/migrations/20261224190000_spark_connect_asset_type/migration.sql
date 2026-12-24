-- Spark as a source that runs the code of workflows instead of being scanned
-- (docs/prd/WF-workflows.md §5b).
ALTER TYPE "AssetType" ADD VALUE IF NOT EXISTS 'SPARK_CONNECT';
