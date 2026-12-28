"""The Data Products of examples.py, as data: what each is called, how it is built and why.

A name says the track, the step and the technique ("SQL 03 · Inner Join: …"). A
description says what one row is, why it is built this way, and what to open next.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

FELIX, MAJA, TOBIAS, CLARA = "felix.auer", "maja.lindqvist", "tobias.hagen", "clara.hofer"
MARKUS, JAKOB, IRIS, PETR = "markus.ebner", "jakob.lindner", "iris.falkner", "petr.novotny"
TEAM = {FELIX: "/commerce-analytics", MAJA: "/marketing-analytics", TOBIAS: "/supply-chain", CLARA: "/revenue-operations",
        MARKUS: "/finance/group-controlling", JAKOB: "/data-platform", IRIS: "/data-science", PETR: "/it-operations"}

SHOP, LEDGER, MARTS, STAGING = "shop.shop", "finance.ledger", "finance.marts", "finance.staging"
PAY, STOCK, PLAN = "payments.dp_payments", "supply.dp_supply", "planning.dp_planning"
DELTA, AVRO, JSON, CSV, PARQUET = (f"lake.dp_lake_{kind}" for kind in ("delta", "avro", "json", "csv", "parquet"))
WEB, LOYALTY, AZURE, SUPPORT = "marketing.dp_marketing", "loyalty.loyalty", "facilities.root", "support.support"
WEATHER = "weather.main.daily"

EVERYBODY = ("/bi-analysts", "/executive-office", "/ai-enablement", "/data-science", "/finance", "/finance/group-controlling")


@dataclass
class Port:
    name: str
    label: str
    row: str
    """What one row is: the port's description."""
    sql: str = ""
    target: str = ""
    """Built outside: the table it shares, with ``columns``."""
    columns: list[str] = field(default_factory=list)
    code: str = ""
    samples: list[tuple[str, str]] = field(default_factory=list)
    required: bool = True


@dataclass
class Version:
    bump: str
    why: str
    ports: dict[str, str | list[str]]
    main: bool = True
    previous: str = "keep"


@dataclass
class Product:
    slug: str
    name: str
    owner: str
    domains: list[str]
    text: str
    ports: list[Port]
    terms: list[str] = field(default_factory=list)
    tags: tuple[str, ...] = ()
    readers: tuple[str, ...] = EVERYBODY
    audience: str = ""
    hint: str = ""
    limits: tuple[str, ...] = ()
    fresh: str = "Live"
    notebook: str = ""
    """Built by a workflow: the file in workflows/ (its ports are the results it writes)."""
    inputs: dict[str, str] = field(default_factory=dict)
    packages: tuple[str, ...] = ()
    detectors: tuple[str, ...] = ()
    """Keys of DETECTORS that check the results, besides the built-in ones."""
    results: str = "Results"
    """The source its tables are kept in."""
    variables: dict[str, str] = field(default_factory=dict)
    semantics: list[tuple[str, Callable[[dict[str, str]], dict[str, Any]]]] = field(default_factory=list)
    """Metrics: what changed, and the model for the ids of the ports. One version each."""
    versions: list[Version] = field(default_factory=list)
    badge: str = ""


# ── track 1 · SQL ───────────────────────────────────────────────────────────
INVOICES = f"""
SELECT i.invoice_id, i.supplier_id, i.cost_center_id, i.invoice_date, i.due_date, i.currency, i.net_amount
FROM {LEDGER}.invoices AS i
"""
INVOICES_11 = f"""
SELECT i.invoice_id, i.supplier_id, i.cost_center_id, i.invoice_date, i.due_date, i.currency, i.net_amount, i.vat_amount, i.status
FROM {LEDGER}.invoices AS i
"""
INVOICES_20 = f"""
SELECT i.invoice_id, i.supplier_id, i.cost_center_id, i.account_id, i.invoice_date, i.due_date, i.paid_on, i.currency,
       i.net_amount, i.vat_amount, i.net_amount + i.vat_amount AS gross_amount, i.status AS payment_status
FROM {LEDGER}.invoices AS i
"""
OVERDUE = f"""
SELECT i.invoice_id, i.supplier_id, i.cost_center_id, i.due_date, i.currency, i.net_amount,
       date_diff('day', i.due_date, current_date) AS days_overdue
FROM {LEDGER}.invoices AS i
WHERE i.paid_on IS NULL
  AND i.due_date < current_date
"""
OVERDUE_11 = f"""
SELECT i.invoice_id, i.supplier_id, i.cost_center_id, i.due_date, i.currency, i.net_amount,
       date_diff('day', i.due_date, current_date) AS days_overdue,
       CASE
         WHEN date_diff('day', i.due_date, current_date) <= 30 THEN '1-30 days'
         WHEN date_diff('day', i.due_date, current_date) <= 60 THEN '31-60 days'
         ELSE 'over 60 days'
       END AS age_group
FROM {LEDGER}.invoices AS i
WHERE i.paid_on IS NULL
  AND i.due_date < current_date
"""
JOINED = f"""
SELECT i.invoice_id, i.invoice_date, s.supplier_name, s.country AS supplier_country, c.cost_center_name, a.account_name,
       i.currency, i.net_amount, i.status
FROM {LEDGER}.invoices AS i
JOIN {LEDGER}.suppliers AS s ON s.supplier_id = i.supplier_id
JOIN {LEDGER}.cost_centers AS c ON c.cost_center_id = i.cost_center_id
JOIN {LEDGER}.accounts AS a ON a.account_id = i.account_id
"""
RATINGS = f"""
SELECT p.sku, p.product_name, p.category, count(r.review_id) AS reviews, round(avg(r.stars), 2) AS avg_stars,
       count(r.review_id) = 0 AS never_reviewed
FROM {SHOP}.products AS p
LEFT JOIN {JSON}.product_reviews AS r ON r.sku = p.sku
GROUP BY p.sku, p.product_name, p.category
"""
PER_MONTH = f"""
SELECT CAST(date_trunc('month', o.ordered_at) AS DATE) AS month, o.channel, count(*) AS orders
FROM {SHOP}.orders AS o
WHERE o.status <> 'cancelled'
GROUP BY ALL
"""
PER_MONTH_11 = f"""
SELECT CAST(date_trunc('month', o.ordered_at) AS DATE) AS month, o.channel, count(*) AS orders,
       count(DISTINCT o.customer_id) AS customers
FROM {SHOP}.orders AS o
WHERE o.status <> 'cancelled'
GROUP BY ALL
"""
PER_MONTH_20 = f"""
SELECT CAST(date_trunc('month', o.ordered_at) AS DATE) AS month, o.channel, o.currency, count(*) AS orders,
       count(DISTINCT o.customer_id) AS customers, sum(o.net_amount) AS net_revenue
FROM {SHOP}.orders AS o
WHERE o.status <> 'cancelled'
GROUP BY ALL
"""
UNUSUAL = f"""
SELECT i.invoice_id, i.supplier_id, i.account_id, i.invoice_date, i.currency, i.net_amount,
       round(i.net_amount / (SELECT avg(x.net_amount) FROM {LEDGER}.invoices AS x WHERE x.supplier_id = i.supplier_id), 2)
         AS times_the_average
FROM {LEDGER}.invoices AS i
WHERE i.net_amount > 2 * (SELECT avg(x.net_amount) FROM {LEDGER}.invoices AS x WHERE x.supplier_id = i.supplier_id)
"""
BUDGET = f"""
WITH actual AS (
  SELECT CAST(date_trunc('month', i.invoice_date) AS DATE) AS month, i.cost_center_id, i.account_id, sum(i.net_amount) AS spent
  FROM {LEDGER}.invoices AS i
  GROUP BY ALL
), plan AS (
  SELECT b.month, b.cost_center_id, b.account_id, b.budget_eur
  FROM {LEDGER}.budgets AS b
)
SELECT p.month, c.cost_center_name, c.kind, a.account_name, p.budget_eur, coalesce(x.spent, 0) AS spent,
       p.budget_eur - coalesce(x.spent, 0) AS left_over,
       round(100 * coalesce(x.spent, 0) / p.budget_eur, 1) AS used_pct
FROM plan AS p
JOIN {LEDGER}.cost_centers AS c ON c.cost_center_id = p.cost_center_id
JOIN {LEDGER}.accounts AS a ON a.account_id = p.account_id
LEFT JOIN actual AS x ON x.month = p.month AND x.cost_center_id = p.cost_center_id AND x.account_id = p.account_id
"""
SELLERS = f"""
WITH sold AS (
  SELECT p.category, p.product_name, CAST(date_trunc('month', o.ordered_at) AS DATE) AS month, sum(l.quantity) AS units
  FROM {SHOP}.order_lines AS l
  JOIN {SHOP}.orders AS o ON o.order_id = l.order_id
  JOIN {SHOP}.products AS p ON p.sku = l.sku
  WHERE o.status = 'completed'
  GROUP BY ALL
)
SELECT s.month, s.category, s.product_name, s.units,
       rank() OVER (PARTITION BY s.month, s.category ORDER BY s.units DESC) AS place,
       s.units - lag(s.units) OVER (PARTITION BY s.product_name ORDER BY s.month) AS change_to_last_month,
       round(100.0 * s.units / sum(s.units) OVER (PARTITION BY s.month, s.category), 1) AS share_of_category_pct,
       round(avg(s.units) OVER (PARTITION BY s.product_name ORDER BY s.month ROWS BETWEEN 2 PRECEDING AND CURRENT ROW), 1)
         AS three_month_average
FROM sold AS s
"""
TWICE = f"""
SELECT a.invoice_id AS first_invoice, b.invoice_id AS second_invoice, a.supplier_id, a.cost_center_id, a.currency, a.net_amount,
       a.invoice_date AS first_date, b.invoice_date AS second_date, date_diff('day', a.invoice_date, b.invoice_date) AS days_apart
FROM {LEDGER}.invoices AS a
JOIN {LEDGER}.invoices AS b
  ON b.supplier_id = a.supplier_id
 AND b.net_amount = a.net_amount
 AND b.cost_center_id = a.cost_center_id
 AND b.invoice_date > a.invoice_date
 AND date_diff('day', a.invoice_date, b.invoice_date) <= 10
WHERE a.paid_on IS NOT NULL AND b.paid_on IS NOT NULL
"""
MONEY = f"""
SELECT CAST(p.paid_at AS DATE) AS booked_on, 'in' AS direction, 'customer payment' AS kind, p.order_id AS reference,
       p.currency, CAST(p.amount AS DECIMAL(14, 2)) AS amount
FROM {PAY}.payments AS p
WHERE p.status = 'captured'
UNION ALL
SELECT CAST(r.refunded_at AS DATE), 'out', 'refund', r.order_id, o.currency, CAST(-r.amount AS DECIMAL(14, 2))
FROM {PAY}.refunds AS r
JOIN {SHOP}.orders AS o ON o.order_id = r.order_id
UNION ALL
SELECT i.paid_on, 'out', 'supplier invoice', i.invoice_id, i.currency, CAST(-(i.net_amount + i.vat_amount) AS DECIMAL(14, 2))
FROM {LEDGER}.invoices AS i
WHERE i.paid_on IS NOT NULL
"""
QUARTERS = f"""
SELECT c.cost_center_name, a.account_name,
       sum(j.amount_eur) FILTER (WHERE quarter(j.booked_at) = 1) AS q1,
       sum(j.amount_eur) FILTER (WHERE quarter(j.booked_at) = 2) AS q2,
       sum(j.amount_eur) FILTER (WHERE quarter(j.booked_at) = 3) AS q3,
       sum(j.amount_eur) FILTER (WHERE quarter(j.booked_at) = 4) AS q4,
       sum(j.amount_eur) AS year_to_date
FROM {LEDGER}.journal_entries AS j
JOIN {LEDGER}.cost_centers AS c ON c.cost_center_id = j.cost_center_id
JOIN {LEDGER}.accounts AS a ON a.account_id = j.account_id
WHERE year(j.booked_at) = 2026
GROUP BY c.cost_center_name, a.account_name
"""
IN_EUROS = f"""
SELECT o.order_id, CAST(o.ordered_at AS DATE) AS order_date, o.store_id, o.currency, o.net_amount,
       coalesce(r.eur_per_unit, 1) AS eur_per_unit, r.valid_from AS rate_from,
       round(o.net_amount * coalesce(r.eur_per_unit, 1), 2) AS net_amount_eur
FROM {SHOP}.orders AS o
ASOF LEFT JOIN {LEDGER}.exchange_rates AS r
  ON r.currency = o.currency AND CAST(o.ordered_at AS DATE) >= r.valid_from
WHERE o.status <> 'cancelled'
"""
TAGS = f"""
WITH tagged AS (
  SELECT r.sku, r.stars, r.reviewer.verified AS verified, unnest(r.tags) AS tag
  FROM {JSON}.product_reviews AS r
)
SELECT p.category, t.tag, count(*) AS mentions, round(avg(t.stars), 2) AS avg_stars,
       count(*) FILTER (WHERE t.verified) AS from_verified_buyers
FROM tagged AS t
JOIN {SHOP}.products AS p ON p.sku = t.sku
GROUP BY p.category, t.tag
"""
COHORTS = f"""
WITH first_order AS (
  SELECT o.customer_id, CAST(date_trunc('month', min(o.ordered_at)) AS DATE) AS cohort
  FROM {SHOP}.orders AS o WHERE o.status <> 'cancelled' GROUP BY o.customer_id
), active AS (
  SELECT DISTINCT o.customer_id, CAST(date_trunc('month', o.ordered_at) AS DATE) AS month
  FROM {SHOP}.orders AS o WHERE o.status <> 'cancelled'
), size AS (
  SELECT f.cohort, count(*) AS customers FROM first_order AS f GROUP BY f.cohort
)
SELECT f.cohort, date_diff('month', f.cohort, a.month) AS months_later, s.customers AS cohort_size, count(*) AS still_buying,
       round(100.0 * count(*) / s.customers, 1) AS retention_pct
FROM first_order AS f
JOIN active AS a ON a.customer_id = f.customer_id
JOIN size AS s ON s.cohort = f.cohort
GROUP BY f.cohort, a.month, s.customers
"""
TREE = f"""
WITH RECURSIVE tree AS (
  SELECT a.account_id AS top_id, a.account_id AS below_id
  FROM {LEDGER}.accounts AS a
  UNION ALL
  SELECT t.top_id, a.account_id
  FROM tree AS t
  JOIN {LEDGER}.accounts AS a ON a.parent_id = t.below_id
), booked AS (
  SELECT j.account_id, sum(j.amount_eur) AS amount_eur, count(*) AS entries
  FROM {LEDGER}.journal_entries AS j
  GROUP BY j.account_id
)
SELECT a.account_id, a.parent_id, a.account_name, a.level, a.is_leaf, sum(b.amount_eur) AS amount_eur, sum(b.entries) AS entries
FROM tree AS t
JOIN {LEDGER}.accounts AS a ON a.account_id = t.top_id
JOIN booked AS b ON b.account_id = t.below_id
GROUP BY a.account_id, a.parent_id, a.account_name, a.level, a.is_leaf
"""
STORE_DAYS = f"""
SELECT CAST(o.ordered_at AS DATE) AS day, s.store_name, s.city, s.country, count(*) AS orders,
       sum(o.net_amount) AS net_revenue, o.currency, count(*) FILTER (WHERE o.status = 'returned') AS returned
FROM {SHOP}.orders AS o
JOIN {SHOP}.stores AS s ON s.store_id = o.store_id
WHERE o.status <> 'cancelled'
GROUP BY ALL
"""
JOURNEY = f"""
WITH parcel AS (
  SELECT c.order_id, min(c.courier) AS courier,
         date_diff('hour', min(CAST(c.scanned_at AS TIMESTAMP)), max(CAST(c.scanned_at AS TIMESTAMP))) AS hours_in_transit
  FROM {AVRO}.courier_scans AS c GROUP BY c.order_id
), visit AS (
  SELECT w.converted_order_id AS order_id, min(w.utm_source) AS came_from, max(w.pages_viewed) AS pages_viewed
  FROM {WEB}.web_sessions AS w WHERE w.converted_order_id IS NOT NULL GROUP BY w.converted_order_id
), ticket AS (
  SELECT t.order_id, count(*) AS tickets, min(t.satisfaction) AS lowest_rating FROM {SUPPORT}.tickets AS t GROUP BY t.order_id
), energy AS (
  SELECT e.store_id, e.day, sum(e.cost_eur) AS energy_eur FROM {AZURE}.energy_meters AS e GROUP BY e.store_id, e.day
)
SELECT o.order_id, CAST(o.ordered_at AS DATE) AS ordered_on, o.channel, st.store_name, o.currency, o.net_amount,
       m.tier AS loyalty_tier, p.method AS paid_with, p.status AS payment_status, v.came_from, v.pages_viewed,
       d.courier, d.hours_in_transit, t.tickets, t.lowest_rating, w.rain_mm AS rain_that_day, e.energy_eur AS shop_energy_eur
FROM {SHOP}.orders AS o
JOIN {SHOP}.stores AS st ON st.store_id = o.store_id
LEFT JOIN {PAY}.payments AS p ON p.order_id = o.order_id
LEFT JOIN parcel AS d ON d.order_id = o.order_id
LEFT JOIN visit AS v ON v.order_id = o.order_id
LEFT JOIN ticket AS t ON t.order_id = o.order_id
LEFT JOIN {LOYALTY}.member_tiers AS m ON m.customer_id = o.customer_id
LEFT JOIN {WEATHER} AS w ON w.city = st.city AND w.day = CAST(o.ordered_at AS DATE)
LEFT JOIN energy AS e ON e.store_id = o.store_id AND e.day = CAST(o.ordered_at AS DATE)
"""
COCKPIT_SALES = """
SELECT m.month, m.currency, sum(m.orders) AS orders, sum(m.net_revenue) AS net_revenue
FROM products.sql_05_group_by_orders_per_month.main AS m
GROUP BY ALL
"""
COCKPIT_BUDGET = """
SELECT b.month, b.kind, sum(b.budget_eur) AS budget_eur, sum(b.spent) AS spent,
       round(100 * sum(b.spent) / sum(b.budget_eur), 1) AS used_pct
FROM products.sql_07_cte_budget_against_actuals.main AS b
GROUP BY ALL
"""
COCKPIT_RISK = """
SELECT 'paid twice' AS risk, count(*) AS invoices, sum(d.net_amount) AS amount
FROM products.sql_09_self_join_invoices_paid_twice.main AS d
UNION ALL
SELECT 'overdue over 60 days', count(*), sum(o.net_amount)
FROM products.sql_02_filter_overdue_invoices.main AS o
WHERE o.age_group = 'over 60 days'
"""

def changed(sql: str, *changes: tuple[str, str]) -> str:
    """The next version of a query: the last one with these pieces replaced."""
    for old, new in changes:
        assert sql.count(old) == 1, old
        sql = sql.replace(old, new)
    return sql


JOINED_11 = changed(JOINED, ("i.currency, i.net_amount", "i.due_date, s.payment_terms_days, i.currency, i.net_amount"))
RATINGS_11 = changed(RATINGS, ("AS avg_stars,", "AS avg_stars, min(r.stars) AS lowest_stars,"))
BUDGET_101 = changed(BUDGET, ("sum(i.net_amount) AS spent", "CAST(sum(i.net_amount * coalesce(r.eur_per_unit, 1)) AS DECIMAL(38, 2)) AS spent"),
                     ("invoices AS i\n", f"invoices AS i\n  ASOF LEFT JOIN {LEDGER}.exchange_rates AS r ON r.currency = i.currency AND i.invoice_date >= r.valid_from\n"))
SELLERS_20 = changed(SELLERS, ("sum(l.quantity) AS units", "CAST(sum(l.quantity * l.unit_price * coalesce(r.eur_per_unit, 1)) AS DECIMAL(38, 2)) AS revenue_eur"),
                     ("  WHERE o.status", f"  ASOF LEFT JOIN {LEDGER}.exchange_rates AS r ON r.currency = o.currency AND CAST(o.ordered_at AS DATE) >= r.valid_from\n"
                                          "  WHERE o.status")).replace("s.units", "s.revenue_eur")
IN_EUROS_11 = changed(IN_EUROS, ("r.valid_from AS rate_from,", "r.valid_from AS rate_from, date_diff('day', r.valid_from, CAST(o.ordered_at AS DATE)) AS rate_age_days,"))


SQL: list[Product] = [
    Product(
        "sql_01_simple_select_invoices", "SQL 01 · Simple Select: Supplier Invoices", MARKUS, ["Finance"],
        "One row per supplier invoice, straight from the ledger. The SQL is a single SELECT that names its columns: no filter, no "
        "join, no calculation. Built like this because most Data Products start as one good table that more people should be able to "
        "find and use. The columns are written out instead of SELECT *, so a new column in the ledger never appears here by accident. "
        "Three versions show how it grew. Next: SQL 02 adds a filter.",
        [Port("main", "Invoices", "One row per supplier invoice.", INVOICES, samples=[
            ("The ten largest invoices", "SELECT invoice_id, supplier_id, currency, net_amount FROM {p}.main ORDER BY net_amount DESC LIMIT 10"),
            ("Invoices per month", "SELECT date_trunc('month', invoice_date) AS month, count(*) AS invoices FROM {p}.main GROUP BY 1 ORDER BY 1")])],
        ["simple-select"], ("sql", "finance", "beginner"), hint="Amounts are in the currency column's currency. Group by currency before you add them up.",
        versions=[
            Version("minor", "Adds vat_amount and status, which accounting asked for. New columns break nobody, so 1.0.0 is retired.",
                    {"main": INVOICES_11}, previous="retire"),
            Version("major", "Renames status to payment_status and adds gross_amount, paid_on and the account. A renamed column breaks "
                             "queries, so 2.0.0 runs beside 1.1.0 until everyone has moved.", {"main": INVOICES_20}, main=False)],
        badge="certified"),
    Product(
        "sql_02_filter_overdue_invoices", "SQL 02 · Filter and Calculate: Overdue Invoices", MARKUS, ["Finance"],
        "One row per invoice that is past its due date and not paid. A WHERE clause keeps the rows that matter, and one calculated "
        "column says how late they are. Built like this because the rule for overdue belongs in one place: without it, every report "
        "decides for itself. It is a live query, so an invoice paid this morning is gone from the list now. Next: SQL 03 joins tables.",
        [Port("main", "Overdue invoices", "One row per unpaid invoice past its due date.", OVERDUE, samples=[
            ("Overdue money by age", "SELECT age_group, currency, count(*) AS invoices, sum(net_amount) AS amount FROM {p}.main GROUP BY ALL ORDER BY 1, 2")])],
        ["where-filter"], ("sql", "finance", "beginner"),
        versions=[Version("minor", "Adds age_group, the three age bands the credit team reports in.", {"main": OVERDUE_11}, previous="retire")]),
    Product(
        "sql_03_inner_join_invoices", "SQL 03 · Inner Join: Invoices with Supplier, Cost Center and Account", MARKUS, ["Finance"],
        "One row per invoice, with names instead of numbers. Three INNER JOINs look up the supplier, the cost center and the account. "
        "Built like this because nobody knows what SU-214 is, and every analyst would write the same three joins. An inner join keeps "
        "only rows that match on both sides; the ledger enforces its keys, so no invoice gets lost. Next: SQL 04 shows when rows do "
        "not match.",
        [Port("main", "Invoices with names", "One row per invoice.", JOINED, samples=[
            ("Spend per supplier", "SELECT supplier_name, currency, sum(net_amount) AS net_amount FROM {p}.main GROUP BY ALL ORDER BY 3 DESC LIMIT 10"),
            ("What each shop spends on energy", "SELECT cost_center_name, sum(net_amount) AS energy FROM {p}.main WHERE account_name = 'Energy' GROUP BY 1 ORDER BY 2 DESC")])],
        ["inner-join"], ("sql", "finance", "join"), badge="certified",
        versions=[Version("minor", "Adds the due date and the supplier's payment terms, so purchasing can see who is paid too early.", {"main": JOINED_11},
                          previous="retire")]),
    Product(
        "sql_04_left_join_article_ratings", "SQL 04 · Left Join: Article Ratings, Unrated Articles Included", FELIX, ["Products"],
        "One row per article with the number of reviews and the average rating. A LEFT JOIN keeps every article, also those without a "
        "review; an inner join would drop them and nobody would notice. The articles are in PostgreSQL and the reviews in a JSON "
        "file on S3: one query reads both, and nothing is copied. Next: SQL 05 counts.",
        [Port("main", "Article ratings", "One row per article.", RATINGS, samples=[
            ("The best rated articles", "SELECT product_name, category, reviews, avg_stars FROM {p}.main WHERE reviews >= 20 ORDER BY avg_stars DESC LIMIT 10")])],
        ["left-join", "cross-source-join"], ("sql", "join", "json", "s3"),
        versions=[Version("minor", "Adds lowest_stars, because an average hides the one very unhappy customer.", {"main": RATINGS_11}, previous="retire")]),
    Product(
        "sql_05_group_by_orders_per_month", "SQL 05 · Count and Group By: Orders per Month", FELIX, ["Sales"],
        "One row per month, sales channel and currency. GROUP BY turns 7,200 orders into a small table that is quick to read. Built "
        "like this because a count needs a rule: cancelled orders are left out, here and for everyone. Its versions tell a true "
        "story: 2.0.0 added revenue and had to add the currency too, because adding euros to pounds gives a wrong number. "
        "Next: SQL 06 uses a query inside a query.",
        [Port("main", "Orders per month", "One row per month, channel and currency.", PER_MONTH, samples=[
            ("Web against shops", "SELECT month, channel, sum(orders) AS orders FROM {p}.main GROUP BY ALL ORDER BY 1, 2"),
            ("Revenue in euros only", "SELECT month, sum(net_revenue) AS net_revenue FROM {p}.main WHERE currency = 'EUR' GROUP BY 1 ORDER BY 1")])],
        ["group-by"], ("sql", "sales", "aggregation"), hint="net_revenue is in the row's currency. customers are counted per row: do not add them up.",
        versions=[
            Version("minor", "Adds customers: how many different people ordered.", {"main": PER_MONTH_11}, previous="retire"),
            Version("major", "Adds net_revenue, and with it one row per currency. Whoever read one row per month and channel now has to "
                             "group, so this is a new major version. It is the main one; 1.1.0 stays readable at its own address.",
                    {"main": PER_MONTH_20})],
        badge="certified"),
    Product(
        "sql_06_subquery_unusual_invoices", "SQL 06 · Subquery: Invoices over Twice the Supplier's Average", MARKUS, ["Finance"],
        "One row per invoice that is more than twice what the same supplier usually charges. A correlated subquery works out the "
        "average of that supplier for every invoice. Built like this because one limit for all suppliers finds nothing useful: 5,000 "
        "euros are normal for rent and strange for cleaning. Next: SQL 07 gives such steps names.",
        [Port("main", "Unusual invoices", "One row per invoice far above its supplier's average.", UNUSUAL, samples=[
            ("The most unusual first", "SELECT * FROM {p}.main ORDER BY times_the_average DESC LIMIT 10")])],
        ["subquery"], ("sql", "finance", "control")),
    Product(
        "sql_07_cte_budget_against_actuals", "SQL 07 · Common Table Expressions: Budget against Actuals", MARKUS, ["Finance"],
        "One row per month, cost center and account: the budget, what was spent and what is left. WITH gives the two halves a name, "
        "actual and plan, and the last SELECT puts them together. Built like this because it can be read from top to bottom, and "
        "because each side is reduced to one row per month before the join: joining first would count budgets several times. "
        "Next: SQL 08 looks at neighbouring rows.",
        [Port("main", "Budget and actuals", "One row per month, cost center and account.", BUDGET, samples=[
            ("Cost centers over budget", "SELECT cost_center_name, sum(budget_eur) AS budget, sum(spent) AS spent FROM {p}.main WHERE month <= DATE '2026-11-01' GROUP BY 1 HAVING sum(spent) > sum(budget_eur) ORDER BY 3 DESC")])],
        ["common-table-expression"], ("sql", "finance", "budget"), hint="spent is in euros since 1.0.1.",
        versions=[Version("patch", "Corrects spent: invoices in francs and pounds are now converted to euros before they are compared with a budget in "
                          "euros. The columns stay as they are, so nobody has to change a query.", {"main": BUDGET_101}, previous="retire")]),
    Product(
        "sql_08_window_best_sellers", "SQL 08 · Window Functions: Best Sellers per Category", FELIX, ["Products", "Sales"],
        "One row per article and month, with its place in the category, the change to the month before, its share and a three-month "
        "average. Window functions compare a row with its neighbours and keep every row, where GROUP BY would fold them together. "
        "Built like this because rank and change are what buyers ask for, and both are easy to get wrong in a spreadsheet. "
        "Next: SQL 09 joins a table with itself.",
        [Port("main", "Best sellers", "One row per article and month.", SELLERS, samples=[
            ("Number one in every category last month", "SELECT category, product_name, units, change_to_last_month FROM {p}.main WHERE place = 1 AND month = DATE '2026-11-01' ORDER BY category")])],
        ["window-function"], ("sql", "sales", "ranking"),
        versions=[Version("major", "Ranks by revenue in euros instead of units. The columns look alike but mean something else, so 2.0.0 runs beside 1.0.0 and "
                          "buyers can compare both lists before they choose.", {"main": SELLERS_20}, main=False)]),
    Product(
        "sql_09_self_join_invoices_paid_twice", "SQL 09 · Self Join: Invoices Paid Twice", MARKUS, ["Finance"],
        "One row per pair of invoices that look like the same one: same supplier, same amount, same cost center, at most ten days "
        "apart, both paid. The table is joined with itself, once as the first invoice and once as the second. Built like this because "
        "a duplicate can only be seen next to its twin. The list is short and worth money. Next: SQL 10 puts tables under each other.",
        [Port("main", "Pairs of invoices", "One row per suspicious pair.", TWICE, samples=[
            ("What could be claimed back", "SELECT currency, count(*) AS pairs, sum(net_amount) AS amount FROM {p}.main GROUP BY 1")])],
        ["self-join"], ("sql", "finance", "control"), readers=("/finance", "/finance/group-controlling", "/external-audit"),
        limits=("A pair is a suspicion, not a proof: check both documents before you ask for money back.",)),
    Product(
        "sql_10_union_money_in_and_out", "SQL 10 · Union: All Money In and Out", MARKUS, ["Finance"],
        "One row per movement of money: customer payments, refunds and paid supplier invoices in one list. UNION ALL puts three "
        "queries under each other, after each has been brought to the same six columns. Built like this because payments are Iceberg "
        "tables and invoices are in PostgreSQL, and a cash report needs both. Money that leaves is negative, so a sum is the "
        "balance. Next: SQL 11 turns rows into columns.",
        [Port("main", "Money movements", "One row per payment, refund or paid invoice.", MONEY, samples=[
            ("Balance per month in euros", "SELECT date_trunc('month', booked_on) AS month, sum(amount) AS balance FROM {p}.main WHERE currency = 'EUR' GROUP BY 1 ORDER BY 1")])],
        ["union", "cross-source-join"], ("sql", "finance", "iceberg", "cash")),
    Product(
        "sql_11_pivot_costs_by_quarter", "SQL 11 · Pivot: Costs by Quarter", MARKUS, ["Finance"],
        "One row per cost center and account, with a column for each quarter of 2026. Each column is a sum with its own FILTER. Built "
        "like this because people compare quarters side by side, and because the columns have to be fixed: a Data Product promises "
        "its columns, so they cannot depend on what is in the data. Next: SQL 12 finds the right rate for every day.",
        [Port("main", "Costs by quarter", "One row per cost center and account.", QUARTERS, samples=[
            ("Where costs rose the most", "SELECT cost_center_name, account_name, q3, q4 FROM {p}.main ORDER BY q4 - q3 DESC LIMIT 10")])],
        ["pivot"], ("sql", "finance", "report")),
    Product(
        "sql_12_asof_join_orders_in_euros", "SQL 12 · As-of Join: Orders in Euros at the Rate of the Day", FELIX, ["Sales", "Finance"],
        "One row per order, converted to euros. Exchange rates are noted once a week, so most orders have no rate with the same date. "
        "An ASOF JOIN takes the latest rate before the order. Built like this because a normal join on the date would lose six orders "
        "out of seven, and one average rate for the year would be wrong for all of them. The rate and its date are shown, so every "
        "number can be checked. Next: SQL 13 opens nested data.",
        [Port("main", "Orders in euros", "One row per order that was not cancelled.", IN_EUROS, samples=[
            ("Revenue per month, one currency", "SELECT date_trunc('month', order_date) AS month, round(sum(net_amount_eur)) AS revenue_eur FROM {p}.main GROUP BY 1 ORDER BY 1")])],
        ["as-of-join", "cross-source-join"], ("sql", "sales", "currency"), badge="certified",
        versions=[Version("minor", "Adds rate_age_days: how old the rate was on the day of the order.", {"main": IN_EUROS_11}, previous="retire")]),
    Product(
        "sql_13_nested_json_review_tags", "SQL 13 · Nested JSON: What Customers Write in Reviews", FELIX, ["Products"],
        "One row per product category and review tag, with how often it is mentioned and how many stars those reviews gave. In the "
        "JSON file every review holds a list of tags and an object about the reviewer. unnest makes one row per tag, and a dot reads "
        "into the object. Built like this because the file can stay as the shop system writes it. Next: SQL 14 follows customers "
        "over time.",
        [Port("main", "Review tags", "One row per category and tag.", TAGS, samples=[
            ("What bad reviews complain about", "SELECT tag, sum(mentions) AS mentions, round(avg(avg_stars), 2) AS stars FROM {p}.main GROUP BY 1 ORDER BY 3")])],
        ["nested-json"], ("sql", "json", "s3")),
    Product(
        "sql_14_cohort_customer_retention", "SQL 14 · Cohort Analysis: Customer Retention", CLARA, ["Customers"],
        "One row per group of customers and month since their first order: how many of them bought again. Three named steps find each "
        "customer's first month, the months they were active, and the size of the group. Built like this because one repeat rate for "
        "the whole shop hides whether newer customers stay longer than older ones. Customers are only counted, so nobody can be "
        "recognised. Next: SQL 15 walks a tree.",
        [Port("main", "Retention", "One row per first month and months since then.", COHORTS, samples=[
            ("Retention after three months", "SELECT cohort, cohort_size, retention_pct FROM {p}.main WHERE months_later = 3 ORDER BY cohort")])],
        ["cohort-analysis", "common-table-expression"], ("sql", "customers", "analysis")),
    Product(
        "sql_15_recursive_profit_and_loss", "SQL 15 · Recursive Query: Profit and Loss as a Tree", MARKUS, ["Finance"],
        "One row per account and per heading above it, each with the sum of everything below. Accounts form a tree: Energy belongs to "
        "Premises, Premises to Operating costs. A recursive query follows it down as many levels as there are. Built like this so "
        "that a new account appears under the right heading without anyone changing the SQL. Next: SQL 16 shows different rows to "
        "different people.",
        [Port("main", "Accounts and headings", "One row per account or heading.", TREE, samples=[
            ("The headings only", "SELECT level, account_name, amount_eur FROM {p}.main WHERE NOT is_leaf ORDER BY level, account_name")])],
        ["recursive-query"], ("sql", "finance", "hierarchy"), hint="Headings contain their accounts: never add up rows of different levels."),
    Product(
        "sql_16_row_rules_store_dashboard", "SQL 16 · Row Rules: One Dashboard, Every Shop Its Own Rows", FELIX, ["Sales"],
        "One row per day and shop. The SQL is a plain join and count; the interesting part is who sees what. Shop managers in Austria "
        "get Austrian rows, the UK sales team gets British rows, analysts get all of them, all from the same address. Built like this because one "
        "product with rules is easier to keep right than a copy per country. Whoever has no rule sees nothing. Next: SQL 17 joins "
        "eight systems.",
        [Port("main", "Shops per day", "One row per day, shop and currency.", STORE_DAYS, samples=[
            ("Which countries can I see?", "SELECT country, sum(orders) AS orders FROM {p}.main GROUP BY 1 ORDER BY 1")])],
        ["row-rules"], ("sql", "sales", "access"), readers=(*EVERYBODY, "/store-managers", "/sales", "/sales/sales-uk")),
    Product(
        "sql_17_eight_systems_order_journey", "SQL 17 · Eight Systems in One Join: The Journey of an Order", JAKOB, ["Sales", "Operations"],
        "One row per order, from the click that brought the customer to the parcel, the payment and the support ticket. It reads "
        "eight systems in one query: PostgreSQL twice, Iceberg, Avro and Parquet files on S3, DuckLake, a CSV file on Azure and a weather "
        "service written in Python. Built like this because the question is new and may not last: copying eight systems into a warehouse to "
        "find out would take weeks. Every side is reduced to one row per order before it is joined. Next: SQL 18 builds on products.",
        [Port("main", "Order journey", "One row per order.", JOURNEY, samples=[
            ("Do slow parcels cause tickets?", "SELECT courier, round(avg(hours_in_transit)) AS hours, round(100.0 * count(tickets) / count(*), 1) AS orders_with_ticket_pct FROM {p}.main WHERE courier IS NOT NULL GROUP BY 1 ORDER BY 2 DESC"),
            ("Does rain bring people into the shops?", "SELECT CASE WHEN rain_that_day > 0 THEN 'rain' ELSE 'dry' END AS weather, channel, count(*) AS orders FROM {p}.main WHERE rain_that_day IS NOT NULL GROUP BY ALL ORDER BY 1, 2")])],
        ["cross-source-join", "common-table-expression"], ("sql", "advanced", "iceberg", "avro", "azure", "ducklake", "python"),
        hint="Weather and energy are known since June 2026 only; earlier orders have empty values there."),
    Product(
        "sql_18_product_on_products_cockpit", "SQL 18 · Product on Products: Finance Cockpit", MARKUS, ["Finance"],
        "Three small tables for the monthly finance meeting: sales, budget and risks. It reads no raw table at all, only the products "
        "SQL 02, 05, 07 and 09. Built like this because their rules are already agreed: if the meaning of overdue changes there, it "
        "changes here. If one of them stops, this page says so. Next: open Built outside 01 for tables made by other tools.",
        [Port("sales", "Sales", "One row per month and currency.", COCKPIT_SALES, samples=[
            ("The last six months", "SELECT * FROM {p}.sales ORDER BY month DESC LIMIT 18")]),
         Port("budget", "Budget", "One row per month and kind of cost center.", COCKPIT_BUDGET, samples=[
             ("Shops and head office", "SELECT * FROM {p}.budget ORDER BY month, kind")]),
         Port("risks", "Risks", "One row per kind of risk.", COCKPIT_RISK, required=False, samples=[
             ("All risks", "SELECT * FROM {p}.risks")])],
        ["product-on-products"], ("sql", "finance", "board"), readers=("/executive-office", "/finance", "/finance/group-controlling", "/bi-analysts"),
        badge="promoted"),
]


# ── track 2 · built outside ─────────────────────────────────────────────────
DBT = "https://github.com/classifyre/classifyre/blob/develop/development/showcase/seed/dbt/bergfeld_finance/models"
KIT = "https://github.com/classifyre/classifyre/blob/develop/development/showcase/seed/examples.py"


def outside(step: int, slug: str, name: str, owner: str, domains: list[str], text: str, label: str, row: str, target: str,
            columns: str, code: str, samples: list[tuple[str, str]], terms: list[str], tags: tuple[str, ...], **more: Any) -> Product:
    return Product(f"outside_{step:02d}_{slug}", f"Built outside {step:02d} · {name}", owner, domains, text,
                   [Port("main", label, row, target=target, columns=columns.split(), code=code, samples=samples)],
                   terms, ("built outside", *tags), **more)


OUTSIDE: list[Product] = [
    outside(1, "database_view_open_invoices", "Database View: Open Supplier Invoices", JAKOB, ["Finance"],
            "One row per invoice nobody has paid yet, read from a view in PostgreSQL. The view was there before Classifyre and the "
            "accounting system uses it too. Built like this because working SQL does not have to be moved: the product adds an owner, a "
            "description, versions and access rules, and the database team keeps the view. Next: Built outside 02 reads a view made by dbt.",
            "Open invoices", "One row per unpaid invoice.", "finance.reporting.open_payables",
            "invoice_id supplier_name cost_center_id invoice_date due_date currency gross_amount status", KIT,
            [("Open money per supplier", "SELECT supplier_name, currency, sum(gross_amount) AS open FROM {p}.main GROUP BY ALL ORDER BY 3 DESC LIMIT 10")],
            ["database-view"], ("postgresql", "finance", "beginner")),
    outside(2, "dbt_view_clean_invoices", "dbt View: Invoices in Euros", JAKOB, ["Finance"],
            "One row per supplier invoice, cleaned and converted to euros. dbt keeps the SQL in Git and creates a view from it. Built "
            "like this because the finance models all start here: the exchange rate is chosen once. A view stores nothing, so it is "
            "always fresh and every read pays for the calculation. Next: Built outside 03 stores the result.",
            "Invoices in euros", "One row per supplier invoice.", f"{STAGING}.stg_invoices",
            "invoice_id supplier_id cost_center_id account_id invoice_date month status net_eur", f"{DBT}/staging/stg_invoices.sql",
            [("Spend per month in euros", "SELECT month, round(sum(net_eur)) AS net_eur FROM {p}.main GROUP BY 1 ORDER BY 1")],
            ["dbt-model", "database-view"], ("dbt", "postgresql", "finance")),
    outside(3, "dbt_table_monthly_close", "dbt Table: Monthly Close", JAKOB, ["Finance"],
            "One row per month and cost center: spend, budget, what is still open, and whether the month is closed. dbt builds a table "
            "every night. Built like this because finance signs these numbers: they must not change while people read them, and a table "
            "stays the same until the next run. It is also fast, because nothing is calculated when you open it. It has no badge: the "
            "database does not remember which tables dbt read, and nobody certifies numbers of unknown origin. Next: Built outside 04 only "
            "works on what is new.",
            "Monthly close", "One row per month and cost center.", f"{MARTS}.monthly_close",
            "month cost_center_id spend_eur budget_eur open_eur budget_used_pct closed", f"{DBT}/marts/monthly_close.sql",
            [("The last closed month", "SELECT * FROM {p}.main WHERE closed ORDER BY month DESC, budget_used_pct DESC LIMIT 14")],
            ["dbt-model"], ("dbt", "postgresql", "finance"), fresh="Every night, 03:00"),
    outside(4, "dbt_incremental_supplier_spend", "dbt Incremental Table: Supplier Spend", JAKOB, ["Finance"],
            "One row per supplier and month with the number of invoices and the spend in euros. dbt only recalculates the latest months "
            "and leaves the rest alone. Built like this because old months no longer change: a run takes seconds where a full build "
            "would take longer every month. The price is that a late correction of an old month needs a full build. "
            "Next: Built outside 05 lets the database do the storing.",
            "Supplier spend", "One row per supplier and month.", f"{MARTS}.supplier_spend",
            "month supplier_id supplier_name country invoices spend_eur", f"{DBT}/marts/supplier_spend.sql",
            [("Largest suppliers", "SELECT supplier_name, sum(spend_eur) AS spend_eur FROM {p}.main GROUP BY 1 ORDER BY 2 DESC LIMIT 10")],
            ["dbt-model", "incremental-table"], ("dbt", "postgresql", "finance"), fresh="Every night, 03:00",
            limits=("Corrections to months before last month arrive with the next full build.",),
            versions=[Version("major", "Leaves supplier_name out. Names change, and each month kept the name of its time; join the supplier table by "
                              "supplier_id instead. 1.0.0 stays the main version until the reports have moved.",
                              {"main": "month supplier_id country invoices spend_eur".split()}, main=False)]),
    outside(5, "materialized_view_cost_actuals", "Materialized View: Costs per Cost Center", JAKOB, ["Finance"],
            "One row per month, cost center and account with exact spend in euros. A materialized view is a query whose result PostgreSQL "
            "stores and refreshes when told to. Built like this because the question is always the same, the join is heavy, and the "
            "database can keep an index on the result. The database also knows which tables it reads, so this one could be certified. "
            "Next: Built outside 06 leaves the database.",
            "Costs", "One row per month, cost center and account.", f"{MARTS}.cost_center_actuals",
            "month cost_center_id cost_center_name country account_id account_name invoices spend_eur", f"{DBT}/marts/cost_center_actuals.sql",
            [("Energy per shop", "SELECT cost_center_name, sum(spend_eur) AS energy_eur FROM {p}.main WHERE account_name = 'Energy' GROUP BY 1 ORDER BY 2 DESC")],
            ["materialized-view", "dbt-model"], ("dbt", "postgresql", "finance"), fresh="Every night, 03:00", badge="certified"),
    outside(6, "iceberg_demand_plan", "Iceberg Table: Demand Plan for Next Quarter", JAKOB, ["Operations"],
            "One row per article, warehouse and month with the units planned. The planning tool writes an Apache Iceberg table: Parquet "
            "files plus a catalog that knows which files belong to which version. Built like this because Iceberg belongs to no vendor: "
            "Spark, Trino, Snowflake and Classifyre read the same table, and each new plan replaces the old one in one step. "
            "Workflow 11 uses it. Next: Built outside 07 shows the other open format.",
            "Demand plan", "One row per article, warehouse and month.", f"{PLAN}.demand_plan",
            "sku warehouse month planned_units plan_version", KIT,
            [("Planned units per warehouse", "SELECT warehouse, month, sum(planned_units) AS units FROM {p}.main GROUP BY ALL ORDER BY 1, 2")],
            ["iceberg-table"], ("iceberg", "lakehouse", "planning"), fresh="Every quarter"),
    outside(7, "delta_shop_visits_per_hour", "Delta Table: Web Shop Visits per Hour", JAKOB, ["Sales", "Marketing"],
            "One row per hour and device: visits, carts, checkouts and purchases. A streaming job adds to this Delta Lake table on S3 "
            "every hour. Built like this because the click stream behind it has a row per click, and dashboards only need the hours. "
            "Delta keeps a log of every change, so a reader never sees half an hour. Next: Built outside 08 reads a plain file.",
            "Visits per hour", "One row per hour and device.", f"{DELTA}.sessions_hourly",
            "hour device sessions views carts checkouts purchases", KIT,
            [("The busiest hours of the day", "SELECT hour(hour) AS hour_of_day, sum(sessions) AS visits, sum(purchases) AS purchases FROM {p}.main GROUP BY 1 ORDER BY 2 DESC LIMIT 5")],
            ["delta-table"], ("delta", "s3", "web"), fresh="Every hour"),
    outside(8, "parquet_partner_settlements", "Parquet File: Partner Settlements", JAKOB, ["Finance"],
            "One row per partner and month: orders, revenue and commission. A partner puts a Parquet file in a folder once a month. Built "
            "like this because it is the least two companies can agree on: one file, typed columns, no database. The product turns it "
            "into a table that finance can find and ask for. Next: Built outside 09 reads a small lakehouse.",
            "Settlements", "One row per partner and month.", f"{PARQUET}.partner_settlements",
            "month partner orders gross_eur commission_eur settled", KIT,
            [("What is not settled yet", "SELECT partner, sum(commission_eur) AS open_eur FROM {p}.main WHERE NOT settled GROUP BY 1")],
            ["parquet-file"], ("parquet", "s3", "finance"), fresh="Every month"),
    outside(9, "ducklake_loyalty_points", "DuckLake Table: Loyalty Points", JAKOB, ["Customers"],
            "One row per booking on a loyalty account: points earned and spent. The table is in DuckLake: Parquet files on S3, with a "
            "PostgreSQL database as the catalog. Built like this because a small team gets transactions and time travel without running "
            "a big platform. Only customer numbers, no names. Next: Built outside 10 reads another cloud.",
            "Points", "One row per booking.", f"{LOYALTY}.points_ledger",
            "entry_id customer_id booked_on points reason", KIT,
            [("What points are given for", "SELECT reason, count(*) AS bookings, sum(points) AS points FROM {p}.main GROUP BY 1 ORDER BY 3 DESC")],
            ["ducklake-table"], ("ducklake", "s3", "loyalty")),
    outside(10, "azure_csv_energy_meters", "CSV on Azure: Energy Meters of the Shops", PETR, ["Operations"],
            "One row per shop and day with the electricity used. The meters write a CSV file to Azure Blob Storage. "
            "Built like this because that is all they can do. A CSV file has no types and no promises, so the product says which columns "
            "count, and version 2.0.0 took one away that could not be trusted. Next: Workflow 01, where Classifyre itself does the work.",
            "Energy per day", "One row per shop and day.", f"{AZURE}.energy_meters",
            "store_id day kwh cost_eur", KIT,
            [("Use per shop", "SELECT store_id, round(avg(kwh)) AS kwh_per_day, round(sum(kwh)) AS kwh FROM {p}.main GROUP BY 1 ORDER BY 2 DESC")],
            ["csv-file"], ("azure", "csv", "energy"), fresh="Every day",
            versions=[Version("major", "Leaves cost_eur out. The meters multiply by one fixed price, but the contracts have a night price since "
                              "October. The real cost is on the invoices. 1.0.0 can still be read as main_v1_0_0.",
                              {"main": "store_id day kwh".split()})]),
]


# ── track 3 · workflows ─────────────────────────────────────────────────────
def result(name: str, label: str, row: str, sample: tuple[str, str], required: bool = True) -> Port:
    return Port(name, label, row, samples=[sample], required=required)


def first(name: str, order: str = "") -> str:
    return f"SELECT * FROM {{p}}.{name}" + (f" ORDER BY {order}" if order else "") + " LIMIT 20"


WORKFLOWS: list[Product] = [
    Product("workflow_01_copy_cost_centers", "Workflow 01 · Copy One Table: Cost Centers", JAKOB, ["Finance"],
            "One row per cost center, copied from the ledger by two lines of Python. Built like this to show the smallest workflow "
            "there is: read, write, done. What comes with it is the same as for the largest one: it runs with its owner's rights, masks "
            "stay on, the result is scanned for personal data, and every run is kept. A copy also protects the ledger from heavy "
            "reports. Next: Workflow 02 calculates.",
            [result("cost_centers", "Cost centers", "One row per cost center.", ("Shops only", "SELECT * FROM {p}.cost_centers WHERE kind = 'shop'"))],
            ["workflow"], ("workflow", "python", "beginner"), fresh="When it runs", notebook="w01_copy_one_table",
            inputs={"cost_centers": f"{LEDGER}.cost_centers"}),
    Product("workflow_02_sql_revenue_per_shop", "Workflow 02 · SQL Inside: Revenue per Shop and Month", JAKOB, ["Sales"],
            "One row per shop and month with orders, revenue and the average order. The work is one SQL statement; the workflow stores "
            "its result. Compare it with SQL 05, which calculates on every read. Built like this when a number should stay still until "
            "the next run, or when many people read what is slow to calculate. Next: Workflow 03 does what SQL cannot.",
            [result("revenue_per_shop", "Revenue per shop", "One row per shop, month and currency.",
                    ("The best shop of each month", "SELECT month, store_name, net_revenue FROM {p}.revenue_per_shop WHERE currency = 'EUR' AND country <> 'WEB' QUALIFY rank() OVER (PARTITION BY month ORDER BY net_revenue DESC) = 1 ORDER BY month"))],
            ["workflow", "group-by"], ("workflow", "sql", "sales"), fresh="When it runs", notebook="w02_sql_inside",
            inputs={"orders": f"{SHOP}.orders", "stores": f"{SHOP}.stores"}),
    Product("workflow_03_fuzzy_supplier_cleanup", "Workflow 03 · Data Cleaning: One Supplier, Many Spellings", JAKOB, ["Finance"],
            "Two tables: every entry of a messy supplier list with the supplier it means, and a clean list. pandas brings the names into "
            "one form, and the library rapidfuzz measures how alike two names are. Built like this because SQL compares text exactly, "
            "and people do not type exactly. Each match keeps its similarity, so a person can check the doubtful ones. "
            "It is marked degraded on purpose: the list has missing ratings, and a product shows the problems of its source. Next: Workflow 04 writes several results at once.",
            [result("matches", "Matches", "One row per entry of the list, matched or not.",
                    ("The least certain matches", "SELECT * FROM {p}.matches ORDER BY similarity LIMIT 10")),
             result("clean_suppliers", "Clean suppliers", "One row per supplier.",
                    ("Most spellings", "SELECT supplier_name, spellings, entries FROM {p}.clean_suppliers ORDER BY spellings DESC LIMIT 10"))],
            ["fuzzy-matching", "workflow"], ("workflow", "python", "pandas", "csv"), fresh="When it runs", notebook="w03_pandas_clean_up",
            inputs={"register": f"{CSV}.supplier_register", "suppliers": f"{LEDGER}.suppliers"}, packages=("rapidfuzz==4.0.1",)),
    Product("workflow_04_polars_margins", "Workflow 04 · Two Results from One Run: Margins", JAKOB, ["Products", "Finance"],
            "Margins per article and per shop, after discounts. One run reads four tables with polars and writes two results. Built like "
            "this because the two must agree: they come from the same rows at the same moment, so the totals match. polars plans the "
            "whole calculation before it starts and uses all cores. Next: Workflow 05 brings data from outside.",
            [result("margin_per_article", "Margin per article", "One row per article.",
                    ("Which articles earn the most", "SELECT product_name, revenue, margin, margin_pct FROM {p}.margin_per_article ORDER BY margin DESC LIMIT 10")),
             result("margin_per_shop", "Margin per shop", "One row per shop.",
                    ("Margin per shop", "SELECT store_name, margin, margin_pct FROM {p}.margin_per_shop ORDER BY margin DESC"))],
            ["workflow", "group-by"], ("workflow", "python", "polars", "sales"), fresh="When it runs", notebook="w04_polars_two_results",
            inputs={"order_lines": f"{SHOP}.order_lines", "orders": f"{SHOP}.orders", "products": f"{SHOP}.products", "stores": f"{SHOP}.stores"},
            packages=("polars==1.44.2",), hint="Revenue adds the shops' currencies as they are. For euros use Metrics 03."),
    Product("workflow_05_exchange_rates_api", "Workflow 05 · Data from an API: Official Exchange Rates", JAKOB, ["Finance"],
            "One row per working day and currency: the official rate, the rate in our ledger, and how far they are apart. The workflow "
            "asks a public web service for the rates of the European Central Bank. Built like this because the ledger's rates are typed "
            "in by hand once a week, and somebody has to check. The address is a setting of the workflow, not part of the code. "
            "Next: Workflow 06 answers a question with statistics.",
            [result("official_rates", "Official rates", "One row per working day and currency.",
                    ("Largest differences", "SELECT rate_date, currency, official_eur_per_unit, booked_eur_per_unit, difference_pct FROM {p}.official_rates ORDER BY abs(difference_pct) DESC LIMIT 10"))],
            ["external-api", "as-of-join"], ("workflow", "python", "api", "currency"), fresh="When it runs", notebook="w05_outside_api",
            inputs={"exchange_rates": f"{LEDGER}.exchange_rates"}, packages=("httpx==0.28.1",), variables={"rates_url": "https://api.frankfurter.dev/v1"}),
    Product("workflow_06_regression_rain_and_sales", "Workflow 06 · Regression: Does Rain Sell Jackets?", IRIS, ["Sales"],
            "One row with an answer, and the days it is based on. Everybody in the shops believes that rain sells clothing. A Poisson "
            "regression with statsmodels compares rainy and dry days of the same shop, weekday and week. Built like this because two "
            "averages would mix rain with the season. The product gives the size of the effect and how sure we can be, also when the "
            "answer is not the one people hoped for. Next: Workflow 07 looks ahead.",
            [result("answer", "The answer", "One row: the effect, its limits and how sure we are.", ("The answer", "SELECT * FROM {p}.answer")),
             result("shop_days", "Shop days", "One row per shop and day since June 2026.",
                    ("Rainy days against dry days", "SELECT rain_mm > 0 AS rainy, count(*) AS days, round(avg(orders), 2) AS avg_orders FROM {p}.shop_days GROUP BY 1"))],
            ["regression"], ("workflow", "python", "statistics", "weather"), fresh="When it runs", notebook="w06_statistics_rain",
            inputs={"weather": WEATHER, "stores": f"{SHOP}.stores", "orders": f"{SHOP}.orders", "order_lines": f"{SHOP}.order_lines",
                    "products": f"{SHOP}.products"}, packages=("statsmodels==0.15.0",)),
    Product("workflow_07_revenue_forecast", "Workflow 07 · Forecast: Revenue for the Next Eight Weeks", IRIS, ["Sales", "Finance"],
            "Weekly revenue per country, eight weeks into the future, with a range. Exponential smoothing learns the level and the trend. "
            "Built like this because a forecast needs a grade: the workflow first predicts eight weeks we already know, writes down how "
            "wrong it was, and compares itself with a plain average. In three of four countries the average wins, which is worth "
            "knowing before anybody plans with the curve. "
            "Next: Workflow 08 finds groups.",
            [result("forecast", "Forecast", "One row per country and week, actual or forecast.",
                    ("The next eight weeks", "SELECT country, week, revenue, low, high FROM {p}.forecast WHERE kind = 'forecast' ORDER BY country, week")),
             result("forecast_check", "How good is it?", "One row per country: how wrong it was on weeks we know.",
                    ("How good is it?", first("forecast_check", "error_pct")))],
            ["forecast"], ("workflow", "python", "statistics", "forecast"), fresh="When it runs", notebook="w07_forecast",
            inputs={"orders": f"{SHOP}.orders", "stores": f"{SHOP}.stores"}, packages=("statsmodels==0.15.0",), variables={"weeks_ahead": "8"},
            hint="Revenue is in each country's own currency.", limits=("Not for daily staffing: it knows weeks, not days.",)),
    Product("workflow_08_kmeans_customer_segments", "Workflow 08 · Machine Learning: Customer Segments", IRIS, ["Customers"],
            "Customer groups found by k-means: how recently, how often and for how much people buy, what they send back and how often "
            "they need help. Built like this because the old segments came from a workshop and nobody could say why there were four. The "
            "workflow tries three to seven groups and keeps the number that separates best. It never sees a name or an e-mail address. "
            "Next: Workflow 09 looks for what does not fit.",
            [result("segments", "Segments", "One row per segment.", ("The segments", "SELECT * FROM {p}.segments ORDER BY customers DESC")),
             result("customer_segment", "Segment per customer", "One row per customer number.",
                    ("Good customers who are drifting away", "SELECT customer_id, days_since_order, spent FROM {p}.customer_segment WHERE days_since_order > 120 ORDER BY spent DESC LIMIT 10"))],
            ["clustering"], ("workflow", "python", "machine learning", "customers"), fresh="When it runs", notebook="w08_customer_segments",
            inputs={"orders": f"{SHOP}.orders", "tickets": f"{SUPPORT}.tickets"}, packages=("scikit-learn==1.10.0",),
            limits=("Not for decisions about single customers, such as credit or service level.",), readers=("/bi-analysts", "/marketing-analytics", "/executive-office")),
    Product("workflow_09_anomalies_in_the_journal", "Workflow 09 · Anomaly Detection: Journal Entries Worth a Look", IRIS, ["Finance"],
            "Journal entries that differ from the rest, and the people who booked them. Two methods that know nothing of each other: an "
            "isolation forest looks at amount, hour and roundness, and Benford's law at the first digits, which people get wrong when "
            "they invent numbers. Built like this because one method raises false alarms; two that agree are worth an auditor's hour. "
            "User names arrive as hashes: enough to count, not enough to accuse. Next: Workflow 10 draws a network.",
            [result("flagged_entries", "Flagged entries", "One row per entry that stands out, with the reasons.",
                    ("What stands out", "SELECT reasons, count(*) AS entries, sum(amount_eur) AS amount_eur FROM {p}.flagged_entries GROUP BY 1 ORDER BY 2 DESC")),
             result("people", "People", "One row per user account that books entries.",
                    ("Who should be looked at", "SELECT * FROM {p}.people WHERE look_closer"))],
            ["anomaly-detection"], ("workflow", "python", "machine learning", "audit"), fresh="When it runs", notebook="w09_journal_anomalies",
            inputs={"journal": f"{LEDGER}.journal_entries"}, packages=("scikit-learn==1.10.0",), readers=("/external-audit", "/finance/group-controlling"),
            limits=("A flag is a reason to look, never proof that somebody did something wrong.",)),
    Product("workflow_10_network_bought_together", "Workflow 10 · Network Analysis: Bought Together", IRIS, ["Products", "Sales"],
            "Pairs of articles that people buy in one order more often than chance, and the groups they form. Built like this because "
            "counting pairs only finds best sellers. Lift compares with chance, and networkx sees the whole network: which articles "
            "belong together, and which one is in the middle. Use it for shelves and recommendations. Next: Workflow 11 decides.",
            [result("pairs", "Pairs", "One row per pair of articles.", ("The strongest pairs", first("pairs", "lift DESC"))),
             result("article_groups", "Article groups", "One row per article with its group.",
                    ("The most connected articles", "SELECT product_name, article_group, importance FROM {p}.article_groups ORDER BY importance DESC LIMIT 10"))],
            ["network-analysis"], ("workflow", "python", "networkx", "sales"), fresh="When it runs", notebook="w10_bought_together",
            inputs={"order_lines": f"{SHOP}.order_lines", "products": f"{SHOP}.products"}, packages=("networkx==3.7", "scipy==1.18.1")),
    Product("workflow_11_optimise_stock_transfers", "Workflow 11 · Optimisation: The Cheapest Way to Fill the Shelves", IRIS, ["Operations"],
            "What to move between warehouses and what to buy, so that next quarter's plan is met at the lowest cost. A solver (HiGHS, in "
            "SciPy) chooses whole units for 168 transfers and 84 purchases at once, within the space on the lorries. Built like this "
            "because a person can plan one article, not 28 that share the same lorries. The third table says what the plan saves. "
            "Next: Workflow 12 simulates.",
            [result("transfers", "Transfers", "One row per article and route.",
                    ("What to load", "SELECT from_warehouse, to_warehouse, sum(units) AS units, sum(cost_eur) AS cost_eur FROM {p}.transfers GROUP BY ALL ORDER BY 3 DESC")),
             result("purchases", "Purchases", "One row per article and warehouse that needs new goods.",
                    ("What to buy", first("purchases", "buy_new DESC"))),
             result("savings", "Savings", "One row: this plan against no transfers.", ("What it saves", "SELECT * FROM {p}.savings"), required=False)],
            ["optimisation"], ("workflow", "python", "scipy", "supply chain", "advanced"), fresh="When it runs", notebook="w11_transfer_optimisation",
            inputs={"stock_levels": f"{STOCK}.stock_levels", "demand_plan": f"{PLAN}.demand_plan", "lanes": f"{PLAN}.transport_lanes",
                    "products": f"{SHOP}.products"}, packages=("scipy==1.18.1",)),
    Product("workflow_12_monte_carlo_cash_flow", "Workflow 12 · Monte Carlo Simulation: Will the Money Last?", IRIS, ["Finance"],
            "Our bank balance for the next 13 weeks in 10,000 possible futures. Each one draws weeks, late payments, bills and exchange "
            "rates from what really happened. Built like this because a plan with one number per week is always wrong, and nobody knows "
            "by how much. This one says how likely it is that we need the credit line, and what drives it. "
            "Next: Workflow 13 checks its own results.",
            [result("balance_bands", "Balance per week", "One row per week: the balance in bad, normal and good cases.",
                    ("Week by week", first("balance_bands", "week"))),
             result("summary", "Summary", "One row: the chance that we need the credit line.", ("The short answer", "SELECT * FROM {p}.summary")),
             result("drivers", "Drivers", "One row per driver of the result.",
                    ("What drives it", first("drivers", "abs(correlation_with_closing_balance) DESC")), required=False)],
            ["simulation"], ("workflow", "python", "numpy", "finance", "advanced"), fresh="When it runs", notebook="w12_cash_flow_simulation",
            inputs={"payments": f"{PAY}.payments", "refunds": f"{PAY}.refunds", "invoices": f"{LEDGER}.invoices",
                    "exchange_rates": f"{LEDGER}.exchange_rates"},
            variables={"runs": "10000", "opening_balance": "2250000", "credit_line_from": "0", "monthly_wages": "95000"},
            readers=("/executive-office", "/finance", "/finance/group-controlling")),
    Product("workflow_13_courier_working_days", "Workflow 13 · Working Days: Which Courier Is Slow?", JAKOB, ["Sales", "Customers"],
            "One row per parcel: how many working days it took, whether that was late, and what the customer wrote. The scans of the couriers "
            "are files in S3; orders, customers and complaints are in PostgreSQL. Built like this because weekends and public holidays are "
            "no delay, and a small Python library knows them for every country. Two detectors of our own check the result before anyone can "
            "read it: is there an order number in every row, and does a customer's name hide in a complaint? The tables are kept in "
            "PostgreSQL. Next: Spark 01, for data that does not fit on one machine.",
            [result("deliveries", "Deliveries", "One row per parcel.",
                    ("Late parcels", "SELECT courier, country, working_days FROM {p}.deliveries WHERE late ORDER BY working_days DESC LIMIT 20")),
             result("couriers", "Couriers", "One row per courier.", ("The slowest first", first("couriers", "working_days DESC")))],
            ["workflow", "cross-source-join"], ("workflow", "python", "detectors", "postgresql", "avro"), fresh="When it runs",
            notebook="w13_courier_working_days", packages=("holidays==0.111",), detectors=("order_number", "customer_introduces_themselves"), results="Analytics",
            inputs={"courier_scans": f"{AVRO}.courier_scans", "orders": f"{SHOP}.orders", "customers": f"{SHOP}.customers", "tickets": f"{SUPPORT}.tickets"}),
]
DETECTORS: list[dict[str, Any]] = [  # patterns of our own; the second one masks the column it finds something in
    {"key": "order_number", "name": "Order number", "description": "Our order numbers: OR- and six digits.",
     "pipelineSchema": {"type": "REGEX", "patterns": {"Order number": {"pattern": r"\bOR-\d{6}\b", "description": "OR- and six digits"}}}},
    {"key": "customer_introduces_themselves", "name": "Customer says who they are", "description": "A sentence such as: I am Anna Example.",
     "columnClassification": "personal", "pipelineSchema": {"type": "REGEX", "patterns": {"Name in a sentence": {
         "pattern": r"\bI am [A-Z]\w+ [A-Z]\w+", "description": "I am, then a first and a last name"}}}},
]


# ── track 4 · Spark ─────────────────────────────────────────────────────────
CLICKS = f"{DELTA}.clickstream"
SPARK: list[Product] = [
    Product("spark_01_group_by_visits_per_day", "Spark 01 · First Job: Visits per Day", JAKOB, ["Marketing", "Sales"],
            "One row per day and device: visits, events and purchases, counted on a Spark server. Classifyre reads the clicks, already "
            "masked, and Spark does the counting. Built like this to show the way in: the code is ordinary PySpark, and only the small "
            "result comes back. For 95,000 clicks SQL would do; with 95 million it would not. Next: Spark 02 uses Spark SQL.",
            [result("visits_per_day", "Visits per day", "One row per day and device.",
                    ("Phones against computers", "SELECT device, sum(visits) AS visits, round(100.0 * sum(purchases) / sum(visits), 2) AS bought_pct FROM {p}.visits_per_day GROUP BY 1"))],
            ["spark", "group-by"], ("spark", "delta", "web"), fresh="When it runs", notebook="s01_spark_group_by", inputs={"clicks": CLICKS}),
    Product("spark_02_sql_funnel", "Spark 02 · Spark SQL: Where Visitors Give Up", JAKOB, ["Marketing", "Sales"],
            "The way through the web shop per device: looked, put in the cart, went to checkout, bought. And how long each kind of visit "
            "took. Built like this because the order of clicks matters, and window functions over all clicks are what Spark is good at. "
            "Both results come from one session, so the data is sent once. Next: Spark 03 trains a model.",
            [result("funnel", "Funnel", "One row per device.", ("The funnel", first("funnel", "visits DESC"))),
             result("pace", "Pace", "One row per outcome of a visit.", ("How long people take", "SELECT * FROM {p}.pace"))],
            ["spark", "window-function"], ("spark", "sql", "delta", "web"), fresh="When it runs", notebook="s02_spark_sql_funnel", inputs={"clicks": CLICKS}),
    Product("spark_03_next_purchase_model", "Spark 03 · Spark and scikit-learn: Who Will Buy?", IRIS, ["Marketing", "Customers"],
            "What tells a buyer from a visitor, before anything is in the cart. Spark joins clicks (Delta), orders (PostgreSQL) and "
            "loyalty tiers (DuckLake) into one row per visit; scikit-learn trains on them. Built like this because each tool does what "
            "it is good at. The second table checks the model on visits it has never seen: 0.5 is guessing, 1.0 would be too good to be "
            "true. Next: Spark 04 joins two systems.",
            [result("what_matters", "What matters", "One row per input of the model.", ("What matters", first("what_matters", "importance DESC"))),
             result("model_check", "How good is it?", "One row per tenth of the visits, from unlikely to likely buyers.",
                    ("Expected against real", first("model_check", "tenth")))],
            ["spark", "classification-model"], ("spark", "machine learning", "advanced"), fresh="When it runs", notebook="s03_spark_ml_next_purchase",
            inputs={"clicks": CLICKS, "orders": f"{SHOP}.orders", "tiers": f"{LOYALTY}.member_tiers"}, packages=("scikit-learn==1.10.0",),
            limits=("Not for showing different prices to different people.",)),
    Product("spark_04_left_in_basket", "Spark 04 · Join: What Is Left in the Basket?", JAKOB, ["Marketing", "Sales"],
            "One row per article: how often it was put in a basket and never paid for, and what that was worth at list price. The clicks are a "
            "Delta table in S3, the prices are in PostgreSQL. Built like this to show a join on Spark: the canvas suggests it and writes "
            "the first code, Spark does the work and keeps nothing, and the result is one Parquet file in our own bucket. "
            "Next: Metrics 01, where numbers get a fixed meaning.",
            [result("left_in_basket", "Left in the basket", "One row per article.", ("What it was worth", first("left_in_basket", "value_left DESC")))],
            ["spark", "inner-join"], ("spark", "sql", "delta", "postgresql", "web"), fresh="When it runs", notebook="s04_spark_left_in_basket",
            inputs={"clicks": CLICKS, "products": f"{SHOP}.products"}),
]


# ── track 5 · metrics ───────────────────────────────────────────────────────
def simple(name: str, label: str, table: str, how: str, column: str | None, text: str, **more: Any) -> dict[str, Any]:
    return {"id": name, "name": name, "label": label, "description": text, "table": table,
            "calculation": {"kind": "simple", "aggregation": how, "column": column, "where": more.pop("where", [])}, **more}


def formula(name: str, label: str, table: str | None, sql: str, text: str, **more: Any) -> dict[str, Any]:
    return {"id": name, "name": name, "label": label, "description": text, "table": table, "calculation": {"kind": "formula", "sql": sql}, **more}


EUR = {"unit": "EUR", "format": "currency", "decimals": 0}
RATE = f"""ASOF LEFT JOIN {LEDGER}.exchange_rates AS r
  ON r.currency = o.currency AND CAST(o.ordered_at AS DATE) >= r.valid_from"""
SALES_LINES = f"""
SELECT l.order_id || '-' || l.line_no AS line_id, o.order_id, CAST(o.ordered_at AS DATE) AS order_date, o.channel, s.country, p.category,
       l.quantity, round(l.quantity * l.unit_price * o.net_amount / o.gross_amount * coalesce(r.eur_per_unit, 1), 2) AS revenue_eur
FROM {SHOP}.order_lines AS l
JOIN {SHOP}.orders AS o ON o.order_id = l.order_id
JOIN {SHOP}.stores AS s ON s.store_id = o.store_id
JOIN {SHOP}.products AS p ON p.sku = l.sku
{RATE}
WHERE o.status <> 'cancelled'
"""


def sales_model(step: int) -> Callable[[dict[str, str]], dict[str, Any]]:
    def model(port: dict[str, str]) -> dict[str, Any]:
        t = port["sales"]
        metrics = [
            simple("revenue", "Revenue", t, "sum", "revenue_eur", "Net revenue in euros after discounts, without cancelled orders.",
                   betterWhen="higher", **EUR),
            simple("orders", "Orders", t, "count_distinct", "order_id", "How many different orders.", betterWhen="higher"),
            simple("units", "Units sold", t, "sum", "quantity", "How many pieces were sold.", betterWhen="higher")]
        if step > 1:
            metrics += [
                simple("web_revenue", "Web revenue", t, "sum", "revenue_eur", "Revenue from the web shop and the app only.",
                       where=[{"column": "channel", "op": "in", "values": ["web", "app"]}], betterWhen="higher", **EUR),
                formula("average_order", "Average order", t, "SUM(revenue_eur) / COUNT(DISTINCT order_id)",
                        "Revenue divided by orders. Correct for every group, which an average of averages is not.",
                        betterWhen="higher", **{**EUR, "decimals": 2})]
        return {"tables": {t: {"key": ["line_id"], "timeColumn": "order_date", "columns": {}}}, "links": [], "metrics": metrics}
    return model


def finance_model(step: int) -> Callable[[dict[str, str]], dict[str, Any]]:
    def model(port: dict[str, str]) -> dict[str, Any]:
        i, b = port["invoices"], port["budgets"]
        metrics = [
            simple("spend", "Spend", i, "sum", "net_eur", "All supplier invoices, net, in euros.", betterWhen="lower", **EUR),
            simple("open_spend", "Not yet paid", i, "sum", "net_eur", "Invoices that are not paid, net, in euros.",
                   where=[{"column": "status", "op": "in", "values": ["open", "overdue"]}], betterWhen="lower", **EUR),
            simple("budget", "Budget", b, "sum", "budget_eur", "The approved budget in euros.", **EUR),
            simple("days_to_pay", "Days until paid", i, "avg", "days_to_pay",
                   "Average days from the invoice to its payment. Open invoices are not counted.", format="number", decimals=1)]
        if step > 1:
            metrics += [
                formula("budget_used", "Budget used", None, "AGG(invoices.spend) / NULLIF(AGG(budgets.budget), 0)",
                        "Spend divided by budget. The two come from different tables; each is added up on its own first.",
                        format="percent", decimals=1, betterWhen="lower"),
                formula("open_share", "Share not yet paid", None, "AGG(invoices.open_spend) / NULLIF(AGG(invoices.spend), 0)",
                        "How much of the spend is still open.", format="percent", decimals=1, betterWhen="lower")]
        links = [{"id": f"{t}-centers", "name": "", "from": port[t], "to": port["cost_centers"], "fromColumns": ["cost_center_id"],
                  "toColumns": ["cost_center_id"], "cardinality": "many_to_one"} for t in ("invoices", "budgets")]
        return {"tables": {i: {"key": ["invoice_id"], "timeColumn": "invoice_date", "columns": {}},
                           b: {"key": ["budget_id"], "timeColumn": "month", "columns": {}},
                           port["cost_centers"]: {"key": ["cost_center_id"], "timeColumn": None, "columns": {}}},
                "links": links, "metrics": metrics}
    return model


#: port → (glossary term, {property: column}): what one row of a table is.
OBJECTS = {
    "customers": ("customer", {"number": "customer_id", "country": "country"}),
    "articles": ("article", {"number": "sku", "category": "category"}),
    "shops": ("shop", {"number": "store_id", "country": "country"}),
    "sales": ("order-line", {"number": "line_id", "ordered_by": "customer_id", "article": "sku", "sold_by": "store_id"}),
}


def retail_model(step: int) -> Callable[[dict[str, str]], dict[str, Any]]:
    def model(port: dict[str, str]) -> dict[str, Any]:
        s, f, r, k = port["sales"], port["refunds"], port["reviews"], port["tickets"]
        keys = {"customers": "customer_id", "articles": "sku", "shops": "store_id", "sales": "line_id", "refunds": "refund_id",
                "reviews": "review_id", "tickets": "ticket_id"}
        times = {"sales": "order_date", "refunds": "refunded_on", "reviews": "written_on", "tickets": "opened_on"}
        ways = [("sales", "customers"), ("sales", "articles"), ("sales", "shops"), ("refunds", "customers"), ("refunds", "shops"),
                ("reviews", "articles"), ("tickets", "customers")]
        metrics = [
            simple("revenue", "Revenue", s, "sum", "revenue_eur", "Net revenue in euros after discounts, without cancelled orders.",
                   betterWhen="higher", **EUR),
            formula("margin", "Margin", s, "SUM(revenue_eur - cost_eur)", "Revenue minus what the goods cost us, in euros.",
                    betterWhen="higher", **EUR),
            formula("margin_rate", "Margin rate", s, "SUM(revenue_eur - cost_eur) / NULLIF(SUM(revenue_eur), 0)", "Margin as a share of revenue.",
                    format="percent", decimals=1, betterWhen="higher"),
            simple("buyers", "Buyers", s, "count_distinct", "customer_id", "How many different customers bought something.", betterWhen="higher"),
            simple("refunded", "Refunded", f, "sum", "amount_eur", "Money given back, in euros.", betterWhen="lower", **EUR),
            formula("refund_rate", "Refund rate", None, "AGG(refunds.refunded) / NULLIF(AGG(sales.revenue), 0)",
                    "Money given back as a share of revenue.", format="percent", decimals=1, betterWhen="lower")]
        if step > 1:
            metrics += [
                simple("rating", "Average rating", r, "avg", "stars", "Average number of stars, from 1 to 5.", format="number", decimals=2,
                       betterWhen="higher"),
                simple("tickets", "Support tickets", k, "count_rows", None, "How often customers asked for help.", betterWhen="lower"),
                formula("tickets_per_buyer", "Tickets per buyer", None, "AGG(tickets.tickets) / NULLIF(AGG(sales.buyers), 0)",
                        "How often a buyer needs help.", format="number", decimals=2, betterWhen="lower")]
        return {"tables": {port[t]: {"key": [c], "timeColumn": times.get(t), "columns": {}} for t, c in keys.items()},
                "links": [{"id": f"{a}-{b}", "name": "", "from": port[a], "to": port[b], "fromColumns": [keys[b]], "toColumns": [keys[b]],
                           "cardinality": "many_to_one"} for a, b in ways],
                "metrics": metrics}
    return model


METRICS: list[Product] = [
    Product("metrics_01_one_table_sales", "Metrics 01 · One Table: Sales Numbers", FELIX, ["Sales"],
            "One table of order lines and the numbers people take from it: revenue, orders, units, average order. A metric is a "
            "calculation with a name, stored with the product. Built like this because revenue used to mean three things in three "
            "reports. Now a person, a dashboard and an AI assistant ask for revenue and get the same number, per month, country or "
            "category. Next: Metrics 02 divides two tables.",
            [Port("sales", "Sales", "One row per article in an order, in euros.", SALES_LINES,
                  samples=[("The same number in SQL", "SELECT sum(revenue_eur) AS revenue FROM {p}.sales")])],
            ["metric"], ("metrics", "sales", "beginner"),
            semantics=[("The first three metrics: revenue, orders and units.", sales_model(1)),
                       ("Adds web revenue and the average order. New metrics break nobody.", sales_model(2))], badge="certified"),
    Product("metrics_02_formulas_budget", "Metrics 02 · Formulas: Budget Used and Days Until Paid", MARKUS, ["Finance"],
            "Invoices, budgets and cost centers with the ratios finance looks at every month. Budget used divides a number from one table "
            "by a number from another. Built like this because joining invoices with budgets first would count every budget many times. "
            "A formula over two metrics adds up each table on its own and then divides, for the total and for every cost center. "
            "Next: Metrics 03 links seven tables.",
            [Port("invoices", "Invoices", "One row per supplier invoice, in euros.", f"""
SELECT i.invoice_id, i.supplier_id, i.cost_center_id, i.account_id, i.invoice_date, i.paid_on, i.status,
       date_diff('day', i.invoice_date, i.paid_on) AS days_to_pay, round(i.net_amount * coalesce(r.eur_per_unit, 1), 2) AS net_eur
FROM {LEDGER}.invoices AS i
ASOF LEFT JOIN {LEDGER}.exchange_rates AS r ON r.currency = i.currency AND i.invoice_date >= r.valid_from
WHERE year(i.invoice_date) = 2026
""", samples=[("Invoices per status", "SELECT status, count(*) AS invoices, sum(net_eur) AS net_eur FROM {p}.invoices GROUP BY 1")]),
             Port("budgets", "Budgets", "One row per month, cost center and account.", f"""
SELECT b.cost_center_id || '-' || b.account_id || '-' || strftime(b.month, '%Y-%m') AS budget_id, b.cost_center_id, b.account_id, b.month, b.budget_eur
FROM {LEDGER}.budgets AS b
WHERE b.month < DATE '2026-12-01'
""", samples=[("Budget per month", "SELECT month, sum(budget_eur) AS budget_eur FROM {p}.budgets GROUP BY 1 ORDER BY 1")]),
             Port("cost_centers", "Cost centers", "One row per cost center.", f"""
SELECT c.cost_center_id, c.cost_center_name, c.country, c.kind FROM {LEDGER}.cost_centers AS c
""", samples=[("All cost centers", "SELECT * FROM {p}.cost_centers")])],
            ["metric", "metric-formula"], ("metrics", "finance", "budget"),
            semantics=[("Spend, open invoices, budget and days until paid.", finance_model(1)),
                       ("Adds budget used and the share not yet paid, both over two metrics.", finance_model(2))]),
    Product("metrics_03_star_model_retail", "Metrics 03 · Star Model: The Whole Retail Business", FELIX, ["Sales", "Customers", "Products"],
            "Seven linked tables: sales, refunds, reviews and support tickets around customers, articles and shops. Links say how the "
            "tables belong together, so revenue, refunds and tickets can be asked per customer segment, and ratings next to margins per "
            "category. Four tables also say which business object a row is, in the words of the glossary. Built like this because it is "
            "what an AI assistant needs to answer without guessing a join. This is the last step: now build your own.",
            [Port("customers", "Customers", "One row per customer, without names or contact details.", f"""
SELECT c.customer_id, c.country, c.segment, coalesce(m.tier, 'none') AS loyalty_tier
FROM {SHOP}.customers AS c
LEFT JOIN {LOYALTY}.member_tiers AS m ON m.customer_id = c.customer_id
""", samples=[("Customers per segment", "SELECT segment, loyalty_tier, count(*) AS customers FROM {p}.customers GROUP BY ALL ORDER BY 1, 2")]),
             Port("articles", "Articles", "One row per article.", f"SELECT p.sku, p.product_name, p.category, p.brand FROM {SHOP}.products AS p",
                  samples=[("Articles per category", "SELECT category, count(*) AS articles FROM {p}.articles GROUP BY 1")]),
             Port("shops", "Shops", "One row per shop; WEB is the web shop.", f"SELECT s.store_id, s.store_name, s.city, s.country, s.region FROM {SHOP}.stores AS s",
                  samples=[("All shops", "SELECT * FROM {p}.shops")]),
             Port("sales", "Sales", "One row per article in an order, in euros.", f"""
SELECT l.order_id || '-' || l.line_no AS line_id, o.order_id, o.customer_id, l.sku, o.store_id, CAST(o.ordered_at AS DATE) AS order_date, o.channel,
       l.quantity, round(l.quantity * l.unit_price * o.net_amount / o.gross_amount * coalesce(r.eur_per_unit, 1), 2) AS revenue_eur,
       round(l.quantity * p.cost_price, 2) AS cost_eur
FROM {SHOP}.order_lines AS l
JOIN {SHOP}.orders AS o ON o.order_id = l.order_id
JOIN {SHOP}.products AS p ON p.sku = l.sku
{RATE}
WHERE o.status <> 'cancelled'
""", samples=[("Revenue per category", "SELECT a.category, round(sum(s.revenue_eur)) AS revenue_eur FROM {p}.sales AS s JOIN {p}.articles AS a ON a.sku = s.sku GROUP BY 1 ORDER BY 2 DESC")]),
             Port("refunds", "Refunds", "One row per refund, in euros.", f"""
SELECT f.refund_id, f.order_id, o.customer_id, o.store_id, CAST(f.refunded_at AS DATE) AS refunded_on, f.reason,
       round(f.amount * coalesce(r.eur_per_unit, 1), 2) AS amount_eur
FROM {PAY}.refunds AS f
JOIN {SHOP}.orders AS o ON o.order_id = f.order_id
{RATE}
""", samples=[("Why people send things back", "SELECT reason, count(*) AS refunds FROM {p}.refunds GROUP BY 1 ORDER BY 2 DESC")]),
             Port("reviews", "Reviews", "One row per review.", f"SELECT r.review_id, r.sku, r.stars, CAST(r.written_on AS DATE) AS written_on FROM {JSON}.product_reviews AS r",
                  samples=[("Stars", "SELECT stars, count(*) AS reviews FROM {p}.reviews GROUP BY 1 ORDER BY 1")]),
             Port("tickets", "Support tickets", "One row per ticket, without its text.", f"""
SELECT t.ticket_id, t.customer_id, t.category, CAST(t.opened_at AS DATE) AS opened_on FROM {SUPPORT}.tickets AS t
""", samples=[("What people ask about", "SELECT category, count(*) AS tickets FROM {p}.tickets GROUP BY 1 ORDER BY 2 DESC")])],
            ["metric", "star-model", "business-object"], ("metrics", "semantic layer", "ai", "advanced"),
            semantics=[("Revenue, margin, buyers and refunds over linked tables.", retail_model(1)),
                       ("Adds ratings and support tickets, and tickets per buyer.", retail_model(2))], badge="certified"),
]

EVERY = [*SQL, *OUTSIDE, *WORKFLOWS, *SPARK, *METRICS]
assert all(len(p.name) <= 120 and len(p.slug) <= 63 for p in EVERY), [p.slug for p in EVERY if len(p.slug) > 63]


# ── words ───────────────────────────────────────────────────────────────────
TERMS: dict[str, tuple[str, str]] = {
    "simple-select": ("Simple Select", "SQL that reads named columns of one table and changes nothing."),
    "where-filter": ("Filter", "Keeping only the rows that match a condition, with WHERE."),
    "inner-join": ("Inner Join", "Putting columns of two tables side by side, for rows that match in both."),
    "left-join": ("Left Join", "Like an inner join, but rows of the first table stay when nothing matches."),
    "self-join": ("Self Join", "Joining a table with itself, to compare its rows with each other."),
    "as-of-join": ("As-of Join", "Joining to the latest earlier row, such as the rate that was valid on a day."),
    "cross-source-join": ("Cross-source Join", "One query over tables in different systems, without copying them first."),
    "group-by": ("Group By", "Folding many rows into one per group, with counts and sums."),
    "subquery": ("Subquery", "A query inside another query, here once per row."),
    "common-table-expression": ("Common Table Expression", "A named step at the start of a query, written with WITH."),
    "window-function": ("Window Function", "A calculation over neighbouring rows that keeps every row: ranks, changes, moving averages."),
    "union": ("Union", "Putting the rows of several queries under each other."),
    "pivot": ("Pivot", "Turning values of a column into columns of their own."),
    "nested-json": ("Nested JSON", "Lists and objects inside one column, opened with unnest and dots."),
    "cohort-analysis": ("Cohort Analysis", "Following groups that started at the same time."),
    "recursive-query": ("Recursive Query", "A query that calls itself, to walk a tree of unknown depth."),
    "row-rules": ("Row Rules", "Rules that show each group only its own rows of the same table."),
    "product-on-products": ("Product on Products", "A Data Product that reads other Data Products instead of raw tables."),
    "database-view": ("Database View", "A query stored in the database. It keeps no data and is always fresh."),
    "materialized-view": ("Materialized View", "A query whose result the database stores and refreshes on demand."),
    "dbt-model": ("dbt Model", "SQL kept in Git that dbt turns into a view or a table."),
    "incremental-table": ("Incremental Table", "A table where each run only works on what is new."),
    "iceberg-table": ("Iceberg Table", "An open table format: Parquet files and a catalog of versions."),
    "delta-table": ("Delta Table", "An open table format: Parquet files and a log of every change."),
    "ducklake-table": ("DuckLake Table", "An open table format that keeps its catalog in a normal database."),
    "parquet-file": ("Parquet File", "A file with typed columns, stored column by column."),
    "csv-file": ("CSV File", "Plain text with commas. No types, no promises."),
    "workflow": ("Workflow", "Python that runs in Classifyre, reads governed tables and writes new ones."),
    "external-api": ("External API", "A web service of somebody else, asked for data."),
    "fuzzy-matching": ("Fuzzy Matching", "Finding names that mean the same but are spelled differently."),
    "regression": ("Regression", "Measuring the effect of one thing while others are held equal."),
    "forecast": ("Forecast", "A calculated look into the future, with a range and a check."),
    "clustering": ("Clustering", "Letting an algorithm find groups that nobody defined."),
    "anomaly-detection": ("Anomaly Detection", "Finding rows that do not look like the rest."),
    "network-analysis": ("Network Analysis", "Looking at things as points and at their connections as lines."),
    "optimisation": ("Optimisation", "Finding the best plan among all that keep the rules."),
    "simulation": ("Simulation", "Playing through many possible futures and counting how they end."),
    "classification-model": ("Classification Model", "A trained model that says how likely something is, such as a purchase."),
    "spark": ("Spark", "A server, or many, that shares out calculations over large data."),
    "metric": ("Metric", "A calculation with a name, defined once and the same for everybody who asks."),
    "metric-formula": ("Metric Formula", "A metric calculated from other metrics, such as a rate."),
    "star-model": ("Star Model", "Tables of events linked to the things they are about."),
    "business-object": ("Business Object", "What one row of a table stands for: a customer, an article, an order line."),
}
VALUES = [("Customer number", "customer-number", "The number the shop gives a customer: CU- and six digits.", "TEXT"),
          ("Article number", "article-number", "The number of an article (SKU): three letters and three digits.", "TEXT"),
          ("Country", "country", "Two letters: AT, DE, CH, UK. WEB stands for the web shop.", "TEXT")]
OBJECT_TERMS: list[tuple[str, str, str, list[dict[str, Any]]]] = [
    ("Customer", "customer", "Somebody who has bought from us at least once.", [
        {"label": "Number", "valueTerm": "customer-number", "identifies": True},
        {"label": "Country", "valueTerm": "country", "reading": "{object} lives in {value}"}]),
    ("Article", "article", "Something we sell.", [
        {"label": "Number", "valueTerm": "article-number", "identifies": True},
        {"label": "Category", "baseType": "TEXT", "reading": "{object} belongs to {value}"}]),
    ("Shop", "shop", "One of our nine shops, or the web shop.", [
        {"label": "Number", "baseType": "TEXT", "identifies": True},
        {"label": "Country", "valueTerm": "country", "reading": "{object} is in {value}"}]),
    ("Order line", "order-line", "One article in one order.", [
        {"label": "Number", "baseType": "TEXT", "identifies": True},
        {"label": "Ordered by", "valueTerm": "customer", "reading": "{object} was ordered by {value}"},
        {"label": "Article", "valueTerm": "article", "reading": "{object} is about {value}"},
        {"label": "Sold by", "valueTerm": "shop", "reading": "{object} was sold by {value}"}]),
]
assert {t for p in EVERY for t in p.terms} == set(TERMS), {t for p in EVERY for t in p.terms} ^ set(TERMS)


if __name__ == "__main__":  # the table of EXAMPLES.md
    for title, products in (("SQL, calculated on every read", SQL), ("Built outside Classifyre", OUTSIDE), ("Workflows", WORKFLOWS),
                            ("Workflows on Spark", SPARK), ("Metrics", METRICS)):
        print(f"\n### {title}\n\n| Data Product | Tables | Versions | Owner |\n| --- | --- | --- | --- |")
        for product in products:
            # The tables of a workflow are published one after the other, and each one makes a version.
            versions = ("one per change of the metrics" if product.semantics else
                        "one per table" if product.notebook else len(product.versions) + 1)
            print(f"| {product.name.split(' · ')[0]} · {product.name.split(' · ')[1]} | {len(product.ports)} | {versions} | {product.owner} |")
