-- Workflows (docs/prd/WF-workflows.md): enum values in their own migration,
-- because PostgreSQL cannot use newly added enum values in the same transaction
-- that adds them.

ALTER TYPE "AssetType" ADD VALUE IF NOT EXISTS 'WORKFLOW';

DO $$ BEGIN
  CREATE TYPE "WorkflowRunStatus" AS ENUM (
    'PENDING',
    'RUNNING',
    'CHECKING',
    'SUCCESS',
    'ERROR',
    'CANCELLED'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "WorkflowRunKind" AS ENUM ('RUN', 'CELL', 'TEST');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
