-- Invented data and a user that can only read it. Run in a TEST workgroup
-- (with a usage limit) or cluster. Choose your own password, or use IAM.
CREATE TABLE IF NOT EXISTS public.qc5_orders (
  id INTEGER, region VARCHAR(10), amount NUMERIC(12,2), email VARCHAR(100),
  created_at TIMESTAMP, note VARCHAR(200));
TRUNCATE public.qc5_orders;
INSERT INTO public.qc5_orders VALUES
  (1, 'EU', 10.25, 'a@example.com', '2024-01-01 00:00:00', 'plain'),
  (2, 'eu', 20.50, 'b@example.com', '9999-12-31 23:59:59', 'far'),
  (3, 'US', 30.75, 'c@example.com', '0001-01-01 00:00:00', 'early'),
  (4, 'EU', NULL, 'd@example.com', NULL, 'Café O''Brien 日本');
-- CREATE USER qc5_smoke_user PASSWORD '<choose one>';
-- GRANT USAGE ON SCHEMA public TO qc5_smoke_user;
-- GRANT SELECT ON public.qc5_orders TO qc5_smoke_user;

-- Afterwards, what Classifyre sent (provisioned clusters: STL_QUERYTEXT).
-- Neither may be there: an e-mail address from the checks, or a write.
-- SELECT query_text FROM sys_query_history
-- WHERE query_text LIKE '%qc5_orders%' ORDER BY start_time DESC;
