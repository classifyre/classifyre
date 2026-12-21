SELECT
  customer_id,
  email,
  country,
  segment,
  loyalty_member,
  marketing_consent,
  created_at
FROM {{ source('shop', 'customers') }}
