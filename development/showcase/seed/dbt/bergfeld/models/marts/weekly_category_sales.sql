{{ config(materialized='table') }}
-- The old weekly report. Its next release renames units_sold (var drift).
SELECT
  date_trunc('week', o.order_date)::date AS week_start,
  l.category,
  sum(l.quantity) AS {{ 'units' if var('drift') else 'units_sold' }},
  sum(l.line_amount) AS revenue,
  sum(l.line_amount - l.line_cost) AS gross_margin
FROM {{ ref('stg_order_lines') }} AS l
JOIN {{ ref('stg_orders') }} AS o ON o.order_id = l.order_id
GROUP BY 1, 2
