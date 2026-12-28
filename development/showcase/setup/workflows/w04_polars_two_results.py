# %% [markdown]
# # Two results from one run
#
# Margins per article and per shop come from the same rows. Building both in one run means they always fit together: there
# is no moment when one is from today and the other from yesterday. polars does the work, lazily and on all cores.

# %% [code] lines
import polars as pl

lines = pl.from_arrow(ctx.read("order_lines")).lazy()
orders = pl.from_arrow(ctx.read("orders")).lazy().filter(pl.col("status") == "completed")
products = pl.from_arrow(ctx.read("products")).lazy()
stores = pl.from_arrow(ctx.read("stores")).lazy()

sold = (
    lines.join(orders.select("order_id", "store_id", "gross_amount", "discount_amount"), on="order_id")
    .join(products.select("sku", "product_name", "category", "cost_price"), on="sku")
    .with_columns(
        # A discount is given on the order: spread it over its lines.
        share=1 - (pl.col("discount_amount") / pl.col("gross_amount")).cast(pl.Float64),
    )
    .with_columns(
        revenue=pl.col("quantity") * pl.col("unit_price").cast(pl.Float64) * pl.col("share"),
        cost=pl.col("quantity") * pl.col("cost_price").cast(pl.Float64),
    )
)


def margin(keys: list[str]) -> pl.LazyFrame:
    return (
        sold.group_by(keys)
        .agg(units=pl.col("quantity").sum(), revenue=pl.col("revenue").sum().round(2), cost=pl.col("cost").sum().round(2))
        .with_columns(margin=(pl.col("revenue") - pl.col("cost")).round(2))
        .with_columns(margin_pct=(100 * pl.col("margin") / pl.col("revenue")).round(1))
        .sort("margin", descending=True)
    )


# %% [code] write
ctx.write("margin_per_article", margin(["sku", "product_name", "category"]).collect())
ctx.write("margin_per_shop", margin(["store_id"]).join(stores.select("store_id", "store_name", "country"), on="store_id").collect())
