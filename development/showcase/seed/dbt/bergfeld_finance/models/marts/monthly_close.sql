{{ config(materialized='table') }}
-- What finance signs off each month: spend against budget, and how much is still open.
WITH spend AS (
  SELECT month, cost_center_id, sum(net_eur) AS spend_eur,
         sum(net_eur) FILTER (WHERE status <> 'paid') AS open_eur
  FROM {{ ref('stg_invoices') }}
  GROUP BY month, cost_center_id
), plan AS (
  SELECT month, cost_center_id, sum(budget_eur) AS budget_eur
  FROM {{ source('ledger', 'budgets') }}
  GROUP BY month, cost_center_id
)
SELECT
  p.month,
  p.cost_center_id,
  coalesce(s.spend_eur, 0) AS spend_eur,
  p.budget_eur,
  coalesce(s.open_eur, 0) AS open_eur,
  round(100 * coalesce(s.spend_eur, 0) / nullif(p.budget_eur, 0), 1) AS budget_used_pct,
  p.month < date '2026-12-01' AS closed
FROM plan AS p
LEFT JOIN spend AS s ON s.month = p.month AND s.cost_center_id = p.cost_center_id
