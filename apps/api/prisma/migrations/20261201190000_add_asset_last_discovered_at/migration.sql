-- Track asset discovery timestamp separately from content-scan timestamp so
-- SKIPPED assets (discovered but not processed) do not falsely advance last_scanned_at.
ALTER TABLE "assets" ADD COLUMN IF NOT EXISTS "last_discovered_at" TIMESTAMP(3);
