# %% [markdown]
# # What is bought together
#
# Every order with two or more articles is a hint. As a network, articles are the points and shared orders the lines between
# them. *Lift* says how much more often two articles meet than chance would have it: 1 is chance, 2 is twice as often. The
# network then falls into groups of articles that belong together.

# %% [code] pairs
from itertools import combinations

import networkx as nx
import pandas as pd

lines = ctx.sql("SELECT DISTINCT l.order_id, l.sku, p.product_name, p.category FROM order_lines AS l JOIN products AS p ON p.sku = l.sku").to_pandas()
names = lines.drop_duplicates("sku").set_index("sku")
baskets = lines.groupby("order_id")["sku"].agg(lambda s: sorted(set(s)))
total, alone = len(baskets), lines["sku"].value_counts()

together: dict[tuple[str, str], int] = {}
for basket in baskets[baskets.str.len() > 1]:
    for pair in combinations(basket, 2):
        together[pair] = together.get(pair, 0) + 1

pairs = pd.DataFrame([
    {"article": names.at[a, "product_name"], "bought_with": names.at[b, "product_name"], "orders": n,
     "lift": round(n * total / (alone[a] * alone[b]), 2), "a": a, "b": b}
    for (a, b), n in together.items() if n >= 8]).sort_values("lift", ascending=False)

# %% [code] network
network = nx.Graph()
network.add_nodes_from(names.index)
network.add_weighted_edges_from((r.a, r.b, r.lift) for r in pairs.itertuples() if r.lift > 1)
groups = nx.community.louvain_communities(network, weight="weight", seed=7)
central = nx.pagerank(network, weight="weight")
members = [{"article_group": n + 1, "sku": sku, "product_name": names.at[sku, "product_name"], "category": names.at[sku, "category"],
            "importance": round(central[sku], 4)} for n, group in enumerate(sorted(groups, key=len, reverse=True)) for sku in sorted(group)]
ctx.log(f"{len(pairs)} pairs, {len(groups)} groups")

# %% [code] write
ctx.write("pairs", pairs.drop(columns=["a", "b"]))
ctx.write("article_groups", members)
