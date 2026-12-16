-- Add DATA_PRODUCT to AssetType in its own migration because PostgreSQL cannot
-- use a newly added enum value in the same transaction that adds it.
ALTER TYPE "AssetType" ADD VALUE IF NOT EXISTS 'DATA_PRODUCT';
