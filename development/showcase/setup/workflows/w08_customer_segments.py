# %% [markdown]
# # Customer segments nobody made up
#
# Marketing had four segments from a workshop. This workflow lets the data decide: k-means groups customers by how recently,
# how often and for how much they buy, and by returns and support tickets. It tries three to seven groups and keeps the
# number that separates best. Names and e-mails never enter it: the customer number is all it needs.

# %% [code] customers
import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

customers = ctx.sql("""
    WITH bought AS (
      SELECT o.customer_id, date_diff('day', CAST(max(o.ordered_at) AS DATE), DATE '2026-12-12') AS days_since_order, count(*) AS orders,
             CAST(sum(o.net_amount) AS DOUBLE) AS spent, avg(CASE WHEN o.status = 'returned' THEN 1.0 ELSE 0.0 END) AS return_rate
      FROM orders AS o WHERE o.status <> 'cancelled' GROUP BY 1
    ), asked AS (SELECT t.customer_id, count(*) AS tickets FROM tickets AS t GROUP BY 1)
    SELECT b.*, coalesce(a.tickets, 0) AS tickets FROM bought AS b LEFT JOIN asked AS a USING (customer_id)
    ORDER BY b.customer_id
""").to_pandas()

# %% [code] groups
features = customers[["days_since_order", "orders", "spent", "return_rate", "tickets"]].astype(float)
features["spent"], features["days_since_order"] = np.log1p(features["spent"]), np.log1p(features["days_since_order"])
points = StandardScaler().fit_transform(features)

tried = {k: KMeans(k, n_init=10, random_state=7).fit(points) for k in range(3, 8)}
scores = {k: silhouette_score(points, m.labels_) for k, m in tried.items()}
best = max(scores, key=scores.get)
ctx.log("separation per number of groups: " + ", ".join(f"{k}: {s:.3f}" for k, s in scores.items()) + f"; {best} is best")
customers["group"] = tried[best].labels_


# %% [code] names
def name(row: pd.Series, usual: pd.Series) -> str:
    """Says what is special about a group, in words a person would use."""
    if row["return_rate"] > 2 * usual["return_rate"]:
        return "Sends a lot back"
    if row["tickets"] > 1.7 * usual["tickets"]:
        return "Needs support often"
    if row["days_since_order"] > 2 * usual["days_since_order"]:
        return "Drifting away"
    return "Buys often and well" if row["spent"] > usual["spent"] else "Buys now and then"


measures = ["days_since_order", "orders", "spent", "return_rate", "tickets"]
profile = customers.groupby("group")[measures].mean()
labels = {g: f"{name(row, customers[measures].mean())}" for g, row in profile.iterrows()}
taken: dict[str, int] = {}
for g in labels:  # two groups can deserve the same name
    taken[labels[g]] = taken.get(labels[g], 0) + 1
    if taken[labels[g]] > 1:
        labels[g] += f" ({taken[labels[g]]})"
customers["segment"] = customers["group"].map(labels)

# %% [code] write
summary = customers.groupby("segment", as_index=False).agg(
    customers=("customer_id", "size"), avg_days_since_order=("days_since_order", "mean"), avg_orders=("orders", "mean"),
    avg_spent=("spent", "mean"), return_rate=("return_rate", "mean"), avg_tickets=("tickets", "mean")).round(2)
ctx.write("segments", summary.sort_values("customers", ascending=False))
ctx.write("customer_segment", customers[["customer_id", "segment", "days_since_order", "orders", "spent"]].round(2))
