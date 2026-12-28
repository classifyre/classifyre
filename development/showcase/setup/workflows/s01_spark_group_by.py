# %% [markdown]
# # The first job on Spark
#
# `ctx.spark_read` sends a table to the Spark server, already masked. From there on it is ordinary Spark: this groupBy runs on
# the server, and only the small result comes back.

# %% [code] visits
from pyspark.sql import functions as F

clicks = ctx.spark_read("clicks")
per_day = (
    clicks.groupBy(F.to_date("event_at").alias("day"), "device")
    .agg(F.countDistinct("session_id").alias("visits"), F.count("*").alias("events"),
         F.sum(F.when(F.col("event_type") == "purchase", 1).otherwise(0)).alias("purchases"))
    .withColumn("purchases_per_100_visits", F.round(100 * F.col("purchases") / F.col("visits"), 2))
    .orderBy("day", "device")
)

# %% [code] write
ctx.write("visits_per_day", per_day)
