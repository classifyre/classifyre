-- Which renewals are at risk? One question across three systems:
-- live Salesforce, the product database and the billing lakehouse.
WITH renewals AS (
  SELECT Customer_Ref__c AS customer_ref, Region__c AS region, Name AS renewal,
         CloseDate AS closes_on, Amount AS amount
  FROM salesforce.objects.opportunity
  WHERE Type = 'Existing Business' AND NOT IsClosed
    AND CloseDate BETWEEN DATE '2026-11-30' AND DATE '2027-02-28'
),
open_cases AS (
  SELECT Customer_Ref__c AS customer_ref, count(*) AS open_cases
  FROM salesforce.objects."case"
  WHERE NOT IsClosed
  GROUP BY 1
),
usage AS (
  SELECT customer_ref,
         sum(active_employees) FILTER (WHERE month >= DATE '2026-09-01') AS last_three,
         sum(active_employees) FILTER (WHERE month < DATE '2026-09-01') AS three_before
  FROM product_database.product.usage_monthly
  GROUP BY 1
),
overdue AS (
  SELECT customer_ref, sum(amount) AS overdue, max(days_overdue) AS days_overdue
  FROM billing_lakehouse.quillmere_billing.invoices
  WHERE status = 'overdue'
  GROUP BY 1
)
SELECT r.customer_ref, r.region, r.renewal, r.closes_on, r.amount,
       c.open_cases, o.overdue, o.days_overdue,
       round(100.0 * u.last_three / u.three_before - 100) AS usage_change_percent
FROM renewals r
JOIN open_cases c USING (customer_ref)
JOIN usage u USING (customer_ref)
JOIN overdue o USING (customer_ref)
WHERE c.open_cases >= 3 AND u.last_three < 0.7 * u.three_before
ORDER BY r.amount DESC
