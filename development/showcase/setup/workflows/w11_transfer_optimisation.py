# %% [markdown]
# # The cheapest way to fill the shelves
#
# Three warehouses, 28 articles, a demand plan for the next quarter, and lorries with limited space. Some warehouses have
# too much of what others miss. There are thousands of ways to move goods; this workflow asks a solver for the cheapest one
# that meets the plan, and lets it leave demand unmet only where buying new is cheaper than moving.

# %% [code] numbers
import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp

stock = ctx.sql("SELECT s.sku, s.warehouse, greatest(s.on_hand - s.reserved, 0) AS free FROM stock_levels AS s").to_pandas()
plan = ctx.sql("SELECT d.sku, d.warehouse, CAST(sum(d.planned_units) AS BIGINT) AS needed FROM demand_plan AS d GROUP BY ALL").to_pandas()
lanes = ctx.read("lanes").to_pandas().astype({"eur_per_unit": float})
prices = ctx.sql("SELECT p.sku, p.product_name, CAST(p.cost_price AS DOUBLE) AS cost_price FROM products AS p").to_pandas()

table = plan.merge(stock, on=["sku", "warehouse"], how="left").fillna({"free": 0}).merge(prices, on="sku").reset_index(drop=True)
moves = lanes.merge(prices, how="cross")
place = {(r.sku, r.warehouse): n for n, r in enumerate(table.itertuples())}
WEEKS = 13

# %% [markdown]
# The unknowns are whole units: how many of each article to move on each lane, and how many to buy new. Buying new costs a
# tenth of the purchase price for ordering and handling. For every article and warehouse:
#
# `free stock − sent away + received + bought new ≥ needed`

# %% [code] solve
n_moves, n_places = len(moves), len(table)
cost = np.concatenate([moves["eur_per_unit"].astype(float), 2 + 0.1 * table["cost_price"]])
balance = np.zeros((n_places, n_moves + n_places))
sent = np.zeros((n_places, n_moves + n_places))
for n, move in enumerate(moves.itertuples()):
    balance[place[move.sku, move.to_warehouse], n] += 1
    balance[place[move.sku, move.from_warehouse], n] -= 1
    sent[place[move.sku, move.from_warehouse], n] = 1
balance[:, n_moves:] = np.eye(n_places)
room = np.zeros((len(lanes), n_moves + n_places))
for n, move in enumerate(moves.itertuples()):
    lane = lanes.index[(lanes["from_warehouse"] == move.from_warehouse) & (lanes["to_warehouse"] == move.to_warehouse)][0]
    room[lane, n] = 1

answer = milp(cost, integrality=np.ones(len(cost)), bounds=Bounds(0, np.inf), constraints=[
    LinearConstraint(balance, lb=table["needed"] - table["free"]),       # everybody gets what the plan says
    LinearConstraint(sent, ub=table["free"]),                             # nobody sends what is not there
    LinearConstraint(room, ub=lanes["max_units_per_week"] * WEEKS)])      # lorries are only so large
if not answer.success:
    raise RuntimeError(f"No plan found: {answer.message}")
units = np.round(answer.x).astype(int)
without = float(((table["needed"] - table["free"]).clip(lower=0) * (2 + 0.1 * table["cost_price"])).sum())
ctx.log(f"Cost with transfers {answer.fun:,.0f} EUR, without {without:,.0f} EUR")

# %% [code] write
moves["units"] = units[:n_moves]
moves["cost_eur"] = (moves["units"] * moves["eur_per_unit"]).round(2)
ctx.write("transfers", moves[moves["units"] > 0][["from_warehouse", "to_warehouse", "sku", "product_name", "units", "cost_eur", "lead_days"]]
          .sort_values("units", ascending=False))
table["buy_new"] = units[n_moves:]
ctx.write("purchases", table[table["buy_new"] > 0][["warehouse", "sku", "product_name", "needed", "free", "buy_new"]].astype({"needed": int, "free": int}))
ctx.write("savings", [{"cost_without_transfers_eur": round(without, 2), "cost_of_this_plan_eur": round(float(answer.fun), 2),
                       "saved_eur": round(without - float(answer.fun), 2), "units_moved": int(units[:n_moves].sum()),
                       "units_bought": int(units[n_moves:].sum())}])
