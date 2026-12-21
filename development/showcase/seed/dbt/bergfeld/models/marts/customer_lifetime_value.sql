{{ config(materialized='materialized_view') }}
-- One row per customer who ordered. email comes along for CRM matching: its
-- mask comes from shop.customers through lineage.
SELECT
  c.customer_id,
  c.email,
  c.country,
  c.segment,
  c.loyalty_member,
  min(o.order_date) AS first_order_date,
  max(o.order_date) AS last_order_date,
  count(*) AS orders,
  sum(o.net_amount) AS lifetime_net_revenue,
  CASE
    WHEN sum(o.net_amount) >= 2000 THEN 'A'
    WHEN sum(o.net_amount) >= 700 THEN 'B'
    ELSE 'C'
  END AS ltv_band
FROM {{ ref('stg_customers') }} AS c
JOIN {{ ref('stg_orders') }} AS o ON o.customer_id = c.customer_id
GROUP BY c.customer_id, c.email, c.country, c.segment, c.loyalty_member
