-- The end of a failed scan's log, kept with the run so the cause of a failure
-- is there even when whole logs are not kept (no object storage).
-- Idempotent: safe to re-run against an already-migrated schema.
ALTER TABLE "runners" ADD COLUMN IF NOT EXISTS "error_log" JSONB;
