-- What a custom detector's findings say a column holds (GOV §5.1, DQ §5.8):
-- confidential, personal, sensitive or secret. Null: nothing, as before.
ALTER TABLE "custom_detectors" ADD COLUMN IF NOT EXISTS "column_classification" TEXT;
