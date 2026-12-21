SELECT
  order_id,
  customer_id,
  store_id,
  channel,
  ordered_at,
  CAST(ordered_at AS date) AS order_date,
  status,
  currency,
  gross_amount,
  discount_amount,
  net_amount
FROM {{ source('shop', 'orders') }}
WHERE status <> 'cancelled'
