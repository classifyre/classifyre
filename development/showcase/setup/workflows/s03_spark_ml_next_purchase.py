# %% [markdown]
# # Who will buy in this visit?
#
# Four systems meet on Spark: clicks (Delta), customers and orders (PostgreSQL), loyalty tiers (DuckLake). Spark turns 90,000
# events into one row per visit, using only what is known *before* anything is put in the cart, or the model would be told
# the answer. The training is small enough for scikit-learn, so it happens in the notebook: use each tool for what it is
# good at.

# %% [code] send
from pyspark.sql import Window
from pyspark.sql import functions as F

clicks, orders, tiers = ctx.spark_read("clicks"), ctx.spark_read("orders"), ctx.spark_read("tiers")

# %% [code] visits
in_order = Window.partitionBy("session_id").orderBy("event_at", "event_id")
until_cart = in_order.rowsBetween(Window.unboundedPreceding, Window.currentRow)
marked = clicks.withColumn("past_cart", F.max((F.col("event_type") != "view").cast("int")).over(until_cart))
outcome = clicks.groupBy("session_id").agg(F.max((F.col("event_type") == "purchase").cast("int")).alias("bought"))

before = marked.where("past_cart = 0").groupBy("session_id", "device", "country", "customer_id").agg(
    F.count("*").alias("views"), F.countDistinct("sku").alias("articles"), F.min("event_at").alias("started_at"),
    (F.unix_timestamp(F.max("event_at")) - F.unix_timestamp(F.min("event_at"))).alias("seconds"))
history = orders.where("status <> 'cancelled'").groupBy("customer_id").agg(
    F.count("*").alias("earlier_orders"), F.round(F.sum(F.col("net_amount").cast("double")), 2).alias("earlier_spend"))

visits = (
    before.join(outcome, "session_id").join(history, "customer_id", "left").join(tiers.select("customer_id", "tier"), "customer_id", "left")
    .withColumn("hour", F.hour("started_at")).withColumn("signed_in", F.col("customer_id").isNotNull().cast("int"))
    .fillna({"earlier_orders": 0, "earlier_spend": 0.0, "tier": "none"}).drop("customer_id", "started_at")
)

# %% [code] train
import pandas as pd
from sklearn.compose import make_column_transformer
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.inspection import permutation_importance
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OrdinalEncoder

data = visits.toPandas().sort_values("session_id")
words = ["device", "country", "tier"]
inputs = [*words, "views", "articles", "seconds", "earlier_orders", "earlier_spend", "hour", "signed_in"]
learn, check = train_test_split(data, test_size=0.3, random_state=7, stratify=data["bought"])
model = make_pipeline(make_column_transformer((OrdinalEncoder(), words), remainder="passthrough"),
                      HistGradientBoostingClassifier(max_depth=3, learning_rate=0.05, max_iter=150, random_state=7))
model.fit(learn[inputs], learn["bought"])
chance = model.predict_proba(check[inputs])[:, 1]
quality = roc_auc_score(check["bought"], chance)
ctx.log(f"{len(data):,} visits, {data['bought'].mean():.1%} bought; AUC on unseen visits {quality:.3f} (0.5 is guessing)")

# %% [code] write
weight = permutation_importance(model, check[inputs], check["bought"], scoring="roc_auc", n_repeats=5, random_state=7)
ctx.write("what_matters", pd.DataFrame({"input": inputs, "importance": weight.importances_mean.round(4)}).sort_values("importance", ascending=False))
tenths = pd.qcut(pd.Series(chance).rank(method="first"), 10, labels=range(1, 11)).astype(int)
ctx.write("model_check", pd.DataFrame({"tenth": tenths.to_numpy(), "expected": chance, "bought": check["bought"].to_numpy()})
          .groupby("tenth", as_index=False).agg(visits=("bought", "size"), expected_pct=("expected", lambda v: round(100 * v.mean(), 2)),
                                                bought_pct=("bought", lambda v: round(100 * v.mean(), 2))).assign(auc=round(quality, 3)))
