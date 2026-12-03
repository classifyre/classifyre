-- Allow explicit per-asset SQL connection exposure overrides (open = false
-- closes a table even when its source is open; open = true keeps it open even
-- when its source is closed). Existing rows represent open exposures.
ALTER TABLE "data_connection_exposures"
  ADD COLUMN IF NOT EXISTS "open" BOOLEAN NOT NULL DEFAULT true;
