# %% [markdown]
# # SQL inside a workflow
#
# `ctx.sql` runs next to the data and sends back only the result: a few hundred rows instead of thousands.
# Use it for everything SQL is good at, and Python for the rest.

# %% [code] revenue
revenue = ctx.sql("""
    SELECT CAST(date_trunc('month', o.ordered_at) AS DATE) AS month, s.store_name, s.country, o.currency,
           count(*) AS orders, CAST(sum(o.net_amount) AS DOUBLE) AS net_revenue,
           CAST(sum(o.net_amount) / count(*) AS DOUBLE) AS average_order
    FROM orders AS o
    JOIN stores AS s ON s.store_id = o.store_id
    WHERE o.status <> 'cancelled'
    GROUP BY ALL
    ORDER BY month, store_name
""")

# %% [code] write
ctx.write("revenue_per_shop", revenue)
