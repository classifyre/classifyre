-- Invented data. Run in a TEST project, and replace `qc5_smoke` if you need to.
-- Then make a service account with BigQuery Data Viewer on this dataset and
-- BigQuery Job User on the project, and nothing else. Set a low "maximum bytes
-- billed" on the source too (BigQuery bills at least 10 MB for each table).
CREATE SCHEMA IF NOT EXISTS qc5_smoke;
CREATE OR REPLACE TABLE qc5_smoke.qc5_orders (
  id INT64, region STRING, amount NUMERIC, email STRING, created_at DATETIME, note STRING);
INSERT INTO qc5_smoke.qc5_orders VALUES
  (1, 'EU', 10.25, 'a@example.com', '2024-01-01T00:00:00', 'plain'),
  (2, 'eu', 20.50, 'b@example.com', '9999-12-31T23:59:59', 'far'),
  (3, 'US', 30.75, 'c@example.com', '0001-01-01T00:00:00', 'early'),
  (4, 'EU', NULL, 'd@example.com', NULL, "Café O'Brien 日本");

-- Afterwards, what Classifyre sent, with its values. Replace the region.
-- Neither may be there: an e-mail address from the checks, or a write.
-- SELECT query, total_bytes_billed FROM `region-eu`.INFORMATION_SCHEMA.JOBS_BY_PROJECT
-- WHERE EXISTS (SELECT 1 FROM UNNEST(labels) WHERE key = 'app' AND value = 'classifyre-query')
-- ORDER BY creation_time DESC;
-- The parameters' values are on each job's page in the console.
