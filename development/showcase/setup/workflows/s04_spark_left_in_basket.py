# %% [markdown]
# # What do visitors leave in the basket?
#
# Every click in the shop is a row in a Delta table in S3, the prices are in PostgreSQL. Spark joins both and keeps what was
# put in a basket and never paid for, with its value at list price.

# %% [code] baskets
ctx.spark_read("clicks").createOrReplaceTempView("clicks")
ctx.spark_read("products").createOrReplaceTempView("products")

baskets = ctx.spark.sql("""
SELECT
  c.session_id,
  c.sku,
  p.product_name,
  p.category,
  p.list_price,
  max(c.event_type = 'purchase') OVER (PARTITION BY c.session_id) AS paid,
  c.event_type
FROM clicks c
INNER JOIN products p ON c.sku = p.sku
""").where("event_type = 'add_to_cart'").cache()
ctx.log(f"{baskets.count():,} articles were put in a basket")

# %% [code] write
left = baskets.where("NOT paid")
ctx.log(left.groupBy("category").count().orderBy("count", ascending=False).toPandas().to_string(index=False))
ctx.write("left_in_basket", left.groupBy("sku", "product_name", "category").agg(
    {"session_id": "count", "list_price": "sum"}).withColumnsRenamed({"count(session_id)": "times_left", "sum(list_price)": "value_left"}))
