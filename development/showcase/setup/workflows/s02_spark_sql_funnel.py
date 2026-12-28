# %% [markdown]
# # Where visitors give up
#
# The same clicks, this time with Spark SQL. Window functions put the events of a visit in order; from that come the funnel
# (how far a visit got) and the time people needed. Two results from one session: the table is sent only once.

# %% [code] steps
ctx.spark_read("clicks").createOrReplaceTempView("clicks")

ctx.spark.sql("""
    CREATE OR REPLACE TEMPORARY VIEW visits AS
    SELECT session_id, any_value(device) AS device, any_value(country) AS country,
           max(CASE event_type WHEN 'view' THEN 1 WHEN 'add_to_cart' THEN 2 WHEN 'checkout' THEN 3 ELSE 4 END) AS furthest,
           count(*) AS events, max(since_last) AS longest_pause_s,
           unix_timestamp(max(event_at)) - unix_timestamp(min(event_at)) AS seconds
    FROM (
      SELECT *, unix_timestamp(event_at) - unix_timestamp(lag(event_at) OVER (PARTITION BY session_id ORDER BY event_at)) AS since_last
      FROM clicks
    ) GROUP BY session_id
""")

# %% [code] funnel
funnel = ctx.spark.sql("""
    SELECT device, count(*) AS visits, count_if(furthest >= 2) AS put_in_cart, count_if(furthest >= 3) AS went_to_checkout,
           count_if(furthest = 4) AS bought,
           round(100 * count_if(furthest >= 2) / count(*), 1) AS cart_pct,
           round(100 * count_if(furthest >= 3) / count_if(furthest >= 2), 1) AS checkout_of_cart_pct,
           round(100 * count_if(furthest = 4) / count_if(furthest >= 3), 1) AS bought_of_checkout_pct
    FROM visits GROUP BY device ORDER BY visits DESC
""")
pace = ctx.spark.sql("""
    SELECT CASE furthest WHEN 1 THEN 'only looked' WHEN 2 THEN 'left with a full cart' WHEN 3 THEN 'left at checkout' ELSE 'bought' END AS outcome,
           count(*) AS visits, round(avg(events), 1) AS avg_events, CAST(percentile_approx(seconds, 0.5) AS BIGINT) AS typical_seconds,
           CAST(percentile_approx(longest_pause_s, 0.5) AS BIGINT) AS typical_longest_pause_s
    FROM visits GROUP BY furthest ORDER BY furthest
""")

# %% [code] write
ctx.write("funnel", funnel)
ctx.write("pace", pace)
