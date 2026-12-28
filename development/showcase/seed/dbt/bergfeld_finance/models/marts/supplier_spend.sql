{{ config(materialized='incremental', unique_key=['month', 'supplier_id'], incremental_strategy='delete+insert') }}
-- Spend per supplier and month. A nightly run only works on the latest months.
SELECT
  i.month,
  i.supplier_id,
  s.supplier_name,
  s.country,
  count(*) AS invoices,
  sum(i.net_eur) AS spend_eur
FROM {{ ref('stg_invoices') }} AS i
JOIN {{ source('ledger', 'suppliers') }} AS s ON s.supplier_id = i.supplier_id
{% if is_incremental() %}
WHERE i.month >= (SELECT max(month) - interval '1 month' FROM {{ this }})
{% endif %}
GROUP BY i.month, i.supplier_id, s.supplier_name, s.country
