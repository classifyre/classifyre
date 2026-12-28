-- Invoices in euros: each at the rate that was valid on its date.
SELECT
  i.invoice_id,
  i.supplier_id,
  i.cost_center_id,
  i.account_id,
  i.invoice_date,
  CAST(date_trunc('month', i.invoice_date) AS date) AS month,
  i.status,
  round(i.net_amount * coalesce(r.eur_per_unit, 1), 2) AS net_eur
FROM {{ source('ledger', 'invoices') }} AS i
LEFT JOIN LATERAL (
  SELECT x.eur_per_unit
  FROM {{ source('ledger', 'exchange_rates') }} AS x
  WHERE x.currency = i.currency AND x.valid_from <= i.invoice_date
  ORDER BY x.valid_from DESC
  LIMIT 1
) AS r ON true
