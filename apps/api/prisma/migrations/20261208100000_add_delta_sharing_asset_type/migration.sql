-- DELTA_SHARING: the tables a data provider shares with you over the Delta
-- Sharing protocol, read through pre-signed Parquet URLs with DuckDB.
ALTER TYPE "AssetType" ADD VALUE IF NOT EXISTS 'DELTA_SHARING';
