# %% [markdown]
# # Does rain sell jackets?
#
# Everybody in the shops is sure of it. This workflow asks the data, with a regression that knows about weekdays, the
# season and each shop. It writes the size of the effect *and* how sure we can be, because a number without the second
# part starts arguments.

# %% [code] days
import statsmodels.formula.api as smf

days = ctx.sql("""
    WITH clothing AS (
      SELECT o.store_id, CAST(o.ordered_at AS DATE) AS day, count(DISTINCT o.order_id) AS orders
      FROM orders AS o JOIN order_lines AS l ON l.order_id = o.order_id JOIN products AS p ON p.sku = l.sku
      WHERE o.channel = 'store' AND o.status <> 'cancelled' AND p.category = 'Clothing'
      GROUP BY ALL
    )
    SELECT s.store_name, s.city, w.day, w.celsius, w.rain_mm, coalesce(c.orders, 0) AS orders
    FROM weather AS w
    JOIN stores AS s ON s.city = w.city AND s.store_id <> 'WEB'
    LEFT JOIN clothing AS c ON c.store_id = s.store_id AND c.day = w.day
""").to_pandas()
days["rainy"] = (days["rain_mm"] > 0).astype(int)
days["weekday"] = days["day"].astype("datetime64[ns]").dt.day_name()
days["week"] = days["day"].astype("datetime64[ns]").dt.isocalendar().week.astype(int)

# %% [code] model
# Poisson, because orders are counts: 0, 1, 2, never 1.5.
model = smf.poisson("orders ~ rainy + celsius + C(weekday) + C(store_name) + C(week)", data=days).fit(disp=0, maxiter=200)
low, high = model.conf_int().loc["rainy"]
chance = float(model.pvalues["rainy"])
answer = [{
    "question": "Do shops sell clothing more often on rainy days?",
    "rainy_days": int(days["rainy"].sum()), "dry_days": int((1 - days["rainy"]).sum()),
    "effect_pct": round(100 * (2.718281828 ** float(model.params["rainy"]) - 1), 1),
    "at_least_pct": round(100 * (2.718281828 ** float(low) - 1), 1), "at_most_pct": round(100 * (2.718281828 ** float(high) - 1), 1),
    "p_value": round(chance, 4),
    "answer": "Yes, the effect is real" if chance < 0.05 else "Not proven: it may well be chance",
}]
ctx.log(answer[0]["answer"])

# %% [code] write
ctx.write("answer", answer)
ctx.write("shop_days", days[["store_name", "city", "day", "celsius", "rain_mm", "orders"]])
