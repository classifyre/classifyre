-- Fennmark Supply's shop, made from row numbers: the same rows on every run.
CREATE SCHEMA shop;
CREATE TABLE shop.customers AS
SELECT 'C' || lpad(n::text, 5, '0') AS customer_id,
       (ARRAY['Anna','Bram','Carla','Dirk','Elsa','Finn','Greta','Hugo'])[1 + n % 8] || ' ' ||
       (ARRAY['Voss','Kramer','Lind','Maas','Noll','Oster'])[1 + n % 6] AS full_name,
       'customer' || n || '@example.com' AS email,
       (ARRAY['North','South','East','West'])[1 + n % 4] AS region,
       (ARRAY['retail','trade','public'])[1 + n % 3] AS segment,
       DATE '2024-01-01' + (n * 7 % 700) AS joined_on
FROM generate_series(1, 2000) AS n;
ALTER TABLE shop.customers ADD PRIMARY KEY (customer_id);

CREATE TABLE shop.order_lines AS
SELECT n AS order_line_id,
       'O' || lpad((n / 3)::text, 6, '0') AS order_id,
       'C' || lpad((1 + (n / 3) * 37 % 2000)::text, 5, '0') AS customer_id,
       DATE '2025-01-01' + (n / 3 * 13 % 720) AS order_date,
       (ARRAY['paid','paid','paid','open','cancelled'])[1 + n % 5] AS status,
       1 + n % 9 AS quantity,
       round((3 + n * 7919 % 49700 / 100.0)::numeric, 2) AS net_amount,
       CASE WHEN n % 11 = 0 THEN NULL ELSE (n % 20) / 100.0::double precision END AS discount
FROM generate_series(1, 60000) AS n;
ALTER TABLE shop.order_lines ADD PRIMARY KEY (order_line_id);

CREATE TABLE shop.returns AS
SELECT n AS return_id,
       'C' || lpad((1 + n * 53 % 2000)::text, 5, '0') AS customer_id,
       DATE '2025-01-10' + (n * 17 % 710) AS returned_on,
       round((2 + n * 6007 % 21000 / 100.0)::numeric, 2) AS amount
FROM generate_series(1, 5000) AS n;
ALTER TABLE shop.returns ADD PRIMARY KEY (return_id);

CREATE TABLE shop.visits AS
SELECT n AS visit_id,
       'C' || lpad((1 + n * 91 % 2000)::text, 5, '0') AS customer_id,
       TIMESTAMP '2025-01-01 06:00' + (n * 1009 % 1036000) * INTERVAL '1 minute' AS visited_at,
       1 + n % 14 AS pages
FROM generate_series(1, 40000) AS n;
ALTER TABLE shop.visits ADD PRIMARY KEY (visit_id);

-- A wide fact table, as BI teams have them: 90 measures.
DO $$
BEGIN
  EXECUTE 'CREATE TABLE shop.wide_daily AS SELECT n AS row_id, ''C'' || lpad((1 + n % 2000)::text, 5, ''0'') AS customer_id, '
    || 'DATE ''2025-01-01'' + n % 720 AS day, '
    || (SELECT string_agg(format('((n * %s) %% 1000) / 10.0::numeric(8,2) AS measure_%s', 7 + 2 * m, lpad(m::text, 2, '0')), ', ')
        FROM generate_series(1, 90) AS m)
    || ' FROM generate_series(1, 20000) AS n';
END $$;
ALTER TABLE shop.wide_daily ADD PRIMARY KEY (row_id);
