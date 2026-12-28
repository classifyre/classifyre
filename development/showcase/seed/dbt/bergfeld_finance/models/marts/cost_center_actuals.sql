{{ config(materialized='materialized_view') }}
-- Spend per cost center, account and month.
SELECT
  i.month,
  i.cost_center_id,
  c.cost_center_name,
  c.country,
  i.account_id,
  a.account_name,
  count(*) AS invoices,
  sum(i.net_eur) AS spend_eur
FROM {{ ref('stg_invoices') }} AS i
JOIN {{ source('ledger', 'cost_centers') }} AS c ON c.cost_center_id = i.cost_center_id
JOIN {{ source('ledger', 'accounts') }} AS a ON a.account_id = i.account_id
GROUP BY i.month, i.cost_center_id, c.cost_center_name, c.country, i.account_id, a.account_name
