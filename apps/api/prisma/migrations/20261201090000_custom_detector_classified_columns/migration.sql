-- Which columns a custom detector's level protects when a finding is about
-- the whole table (GOV §5.1). Empty: every column.
ALTER TABLE "custom_detectors" ADD COLUMN IF NOT EXISTS "classified_columns" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
