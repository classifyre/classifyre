{{ config(materialized='table') }}
-- A plain table: Postgres keeps no SQL for it, so nothing upstream is known.
SELECT
  s.store_id,
  s.store_name,
  s.country,
  s.region,
  count(o.order_id) AS orders_90d,
  coalesce(sum(o.net_amount), 0) AS net_revenue_90d,
  round(coalesce(avg(o.net_amount), 0), 2) AS avg_basket,
  round(avg(CASE WHEN o.status = 'returned' THEN 1.0 ELSE 0.0 END), 4) AS return_rate
FROM {{ source('shop', 'stores') }} AS s
LEFT JOIN {{ ref('stg_orders') }} AS o
  ON o.store_id = s.store_id AND o.order_date >= DATE '2026-12-11' - 90
GROUP BY s.store_id, s.store_name, s.country, s.region
