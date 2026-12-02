-- Remove AUTOMATIC sampling strategy (migrating existing AUTOMATIC sources to LATEST)
-- and remove Automatic (AUTO) scheduling (migrating existing AUTO sources to fixed
-- nightly schedules at a randomized time between 00:00 and 01:59 UTC).
--
-- Runs per workspace schema via search_path; every statement is unqualified and
-- idempotent so partial applies can be re-run safely.

-- 1. Migrate existing AUTOMATIC sampling configs (and missing strategy on non-CUSTOM) to LATEST
UPDATE "sources"
SET "config" = jsonb_set("config", '{sampling,strategy}', '"LATEST"'::jsonb, true)
WHERE UPPER(COALESCE("config"->'sampling'->>'strategy', '')) = 'AUTOMATIC';

UPDATE "sources"
SET "config" = jsonb_set("config", '{optional,sampling,strategy}', '"LATEST"'::jsonb, true)
WHERE UPPER(COALESCE("config"->'optional'->'sampling'->>'strategy', '')) = 'AUTOMATIC';

UPDATE "sources"
SET "config" = jsonb_set(
  "config",
  '{sampling}',
  COALESCE("config"->'sampling', '{}'::jsonb) || '{"strategy":"LATEST"}'::jsonb,
  true
)
WHERE "type"::text <> 'CUSTOM'
  AND ("config"->'sampling' IS NULL OR NULLIF("config"->'sampling'->>'strategy', '') IS NULL);

-- Clear built-in AUTOMATIC cursors while preserving CUSTOM notebook cursors
UPDATE "sources"
SET "sampling_cursor" = NULL,
    "sampling_cursor_fingerprint" = NULL
WHERE "type"::text <> 'CUSTOM'
  AND ("sampling_cursor" IS NOT NULL OR "sampling_cursor_fingerprint" IS NOT NULL);

-- 2. Migrate existing AUTO scheduled sources to fixed nightly (random 00:00–01:59 UTC)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'sources'
      AND column_name = 'schedule_mode'
  ) THEN
    UPDATE "sources"
    SET
      "schedule_enabled" = true,
      "schedule_cron" = floor(random() * 60)::int || ' ' || floor(random() * 2)::int || ' * * *',
      "schedule_timezone" = COALESCE(NULLIF("schedule_timezone", ''), 'UTC')
    WHERE "schedule_mode"::text = 'AUTO';
  END IF;
END $$;

-- 3. Drop AUTO schedule index, columns, and enums
DROP INDEX IF EXISTS "sources_schedule_mode_schedule_next_at_idx";

ALTER TABLE "sources"
  DROP COLUMN IF EXISTS "schedule_next_at",
  DROP COLUMN IF EXISTS "schedule_mode",
  DROP COLUMN IF EXISTS "auto_phase",
  DROP COLUMN IF EXISTS "auto_interval_seconds",
  DROP COLUMN IF EXISTS "auto_no_progress_streak",
  DROP COLUMN IF EXISTS "auto_catch_up_runs",
  DROP COLUMN IF EXISTS "auto_reason",
  DROP COLUMN IF EXISTS "auto_last_runner_id";

DROP TYPE IF EXISTS "SourceScheduleMode";
DROP TYPE IF EXISTS "AutoSchedulePhase";

-- 4. Drop AUTO schedule workspace settings
ALTER TABLE "instance_settings"
  DROP COLUMN IF EXISTS "auto_schedule_enabled",
  DROP COLUMN IF EXISTS "auto_schedule_max_concurrent";

-- 5. Drop AUTOMATIC-sampling-only columns on assets & runners
ALTER TABLE "assets"
  DROP COLUMN IF EXISTS "payload_cursor";

ALTER TABLE "runners"
  DROP COLUMN IF EXISTS "sampling_cursor",
  DROP COLUMN IF EXISTS "sweep_complete";
