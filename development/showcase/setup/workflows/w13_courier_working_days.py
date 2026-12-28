# %% [markdown]
# # Which courier makes our customers wait?
#
# Parcel scans are files in S3, orders, customers and complaints are in PostgreSQL. A parcel sent on 23 December is not slow
# when it arrives on the 29th: we count working days, and every country has its own holidays.

# %% [code] parcels
# One row per parcel: when it was picked up, when it arrived, and what the customer wrote
parcels = ctx.sql("""
SELECT
  c.order_id,
  c.courier,
  cu.country,
  min(CAST(c.scanned_at AS TIMESTAMP)) FILTER (c.step = 'picked up') AS picked_up,
  max(CAST(c.scanned_at AS TIMESTAMP)) FILTER (c.step = 'delivered') AS delivered,
  any_value(t.message) AS complaint
FROM courier_scans c
INNER JOIN orders o ON c.order_id = o.order_id
INNER JOIN customers cu ON o.customer_id = cu.customer_id
LEFT JOIN tickets t ON t.order_id = o.order_id
GROUP BY ALL
""").to_pandas()
ctx.log(f"{len(parcels):,} parcels")

# %% [code] working_days
import holidays
import numpy as np

for country, rows in parcels.groupby("country").groups.items():
    days_off = [np.datetime64(day) for day in holidays.country_holidays(country, years=range(2025, 2028))]
    parcels.loc[rows, "working_days"] = np.busday_count(
        parcels.loc[rows, "picked_up"].to_numpy().astype("datetime64[D]"),
        parcels.loc[rows, "delivered"].to_numpy().astype("datetime64[D]"), holidays=days_off)

# %% [code] write
parcels["working_days"] = parcels["working_days"].astype(int)
parcels["late"] = parcels["working_days"] > 3
ctx.write("deliveries", parcels[["order_id", "courier", "country", "working_days", "late", "complaint"]])
couriers = parcels.groupby("courier", as_index=False).agg(
    parcels=("order_id", "size"), working_days=("working_days", "mean"), late_pct=("late", "mean"))
couriers["working_days"], couriers["late_pct"] = couriers["working_days"].round(2), (100 * couriers["late_pct"]).round(1)
ctx.write("couriers", couriers)
