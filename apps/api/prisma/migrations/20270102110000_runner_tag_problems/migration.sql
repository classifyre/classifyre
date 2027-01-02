-- What went wrong with tags in a scan, once per tag and reason, with the
-- sentence the scan page shows (docs/prd/tags/01-model-and-guard.md §6).
ALTER TABLE "runners"
  ADD COLUMN IF NOT EXISTS "tag_problems" JSONB;
