{{ config(materialized='materialized_view') }}
-- Net revenue per day, store and channel, in the order's currency.
SELECT
  o.order_date,
  o.store_id,
  s.country,
  s.region,
  o.channel,
  o.currency,
  count(*) AS orders,
  sum(o.gross_amount) AS gross_revenue,
  sum(o.discount_amount) AS discounts,
  sum(o.net_amount) AS net_revenue
FROM {{ ref('stg_orders') }} AS o
JOIN {{ source('shop', 'stores') }} AS s ON s.store_id = o.store_id
GROUP BY o.order_date, o.store_id, s.country, s.region, o.channel, o.currency
