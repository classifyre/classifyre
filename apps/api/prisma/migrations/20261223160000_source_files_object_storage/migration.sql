-- Uploaded source file bytes live in object storage (S3, or the local data
-- volume in the all-in-one Docker image). Existing rows keep their `data`
-- readable; new uploads store only metadata and `storage_key` here.
ALTER TABLE "source_files"
  ALTER COLUMN "data" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "storage_key" TEXT;
