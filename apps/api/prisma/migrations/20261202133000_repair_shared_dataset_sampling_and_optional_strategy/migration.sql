-- Repair workspaces that already ran an earlier revision of
-- 20261202120000_remove_automatic_sampling_and_auto_schedule before its
-- guards were tightened.
--
-- Runs per workspace schema via search_path; every statement is unqualified
-- and idempotent.

-- 1. Remove the spurious sampling block added to the built-in SHARED_DATASET source
UPDATE "sources"
SET "config" = "config" - 'sampling'
WHERE "type"::text = 'SHARED_DATASET'
  AND "config" ? 'sampling';

-- 2. Migrate any legacy optional.sampling.mode = 'AUTOMATIC' to 'LATEST'
UPDATE "sources"
SET "config" = jsonb_set("config", '{optional,sampling,mode}', '"LATEST"'::jsonb, true)
WHERE UPPER(COALESCE("config"->'optional'->'sampling'->>'mode', '')) = 'AUTOMATIC';

-- 3. Remove the spurious top-level {"strategy":"LATEST"} block when an explicit
--    non-LATEST strategy (RANDOM or ALL) already existed under optional.sampling
UPDATE "sources"
SET "config" = "config" - 'sampling'
WHERE "type"::text NOT IN ('CUSTOM', 'SHARED_DATASET')
  AND "config"->'sampling' = '{"strategy":"LATEST"}'::jsonb
  AND (
    UPPER(COALESCE("config"->'optional'->'sampling'->>'strategy', '')) IN ('RANDOM', 'ALL')
    OR UPPER(COALESCE("config"->'optional'->'sampling'->>'mode', '')) IN ('RANDOM', 'ALL')
  );
