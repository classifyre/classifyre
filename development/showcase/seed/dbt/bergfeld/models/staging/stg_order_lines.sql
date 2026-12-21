SELECT
  l.order_id,
  l.line_no,
  l.sku,
  p.category,
  l.quantity,
  l.unit_price,
  l.quantity * l.unit_price AS line_amount,
  l.quantity * p.cost_price AS line_cost
FROM {{ source('shop', 'order_lines') }} AS l
JOIN {{ source('shop', 'products') }} AS p ON p.sku = l.sku
