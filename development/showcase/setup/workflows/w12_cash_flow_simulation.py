# %% [markdown]
# # Will the money last? 10,000 possible futures
#
# A plan with one number per week is always wrong. This simulation draws 10,000 possible quarters from what really happened:
# how weekly revenue goes up and down, how late customers' refunds and suppliers' bills are, and how prices of the two foreign
# currencies move. It ends with the question a finance lead asks: how likely is it that we need the credit line?

# %% [code] history
import numpy as np
import pandas as pd

RUNS, WEEKS = int(ctx.var("runs")), 13
START, CREDIT_LINE = float(ctx.var("opening_balance")), float(ctx.var("credit_line_from"))
rng = np.random.default_rng(7)

income = ctx.sql("""
    SELECT CAST(date_trunc('week', p.paid_at) AS DATE) AS week, p.currency, CAST(sum(p.amount) AS DOUBLE) AS amount
    FROM payments AS p WHERE p.status = 'captured' GROUP BY ALL ORDER BY 1
""").to_pandas().pivot(index="week", columns="currency", values="amount").fillna(0).iloc[1:-1]
refunds = ctx.sql("SELECT CAST(sum(r.amount) AS DOUBLE) AS amount FROM refunds AS r").to_pandas()["amount"][0]
refund_rate = refunds / income.to_numpy().sum()
bills = ctx.sql("""
    SELECT i.currency, CAST(i.net_amount + i.vat_amount AS DOUBLE) AS gross, i.due_date, date_diff('day', i.due_date, i.paid_on) AS days_late
    FROM invoices AS i WHERE i.invoice_date >= DATE '2026-06-01'
""").to_pandas()
rates = ctx.read("exchange_rates").to_pandas().astype({"eur_per_unit": float}).pivot(index="valid_from", columns="currency", values="eur_per_unit")
steps = np.log(rates).diff().dropna()

# %% [markdown]
# Weeks are drawn in blocks of three, so that a slow week is followed by a slow week as often as in real life. Drawing single
# weeks would make the future look calmer than it is.

# %% [code] simulate
starts = rng.integers(0, len(income) - 3, size=(RUNS, WEEKS // 3 + 1))
weeks = (starts[:, :, None] + np.arange(3)).reshape(RUNS, -1)[:, :WEEKS]
moved = np.exp(np.cumsum(rng.multivariate_normal(steps.mean(), steps.cov(), size=(RUNS, WEEKS)), axis=1))
value = {"EUR": np.ones((RUNS, WEEKS))} | {c: rates[c].iloc[-1] * moved[:, :, n] for n, c in enumerate(steps.columns)}
money_in = sum(income[c].to_numpy()[weeks] * value[c] for c in income.columns) * (1 - refund_rate)

late = bills["days_late"].dropna().to_numpy()
per_week = len(bills) / ((bills["due_date"].max() - bills["due_date"].min()).days / 7)
money_out = np.zeros((RUNS, WEEKS))
for week in range(WEEKS + 3):
    count = rng.poisson(per_week, RUNS)
    owner = np.repeat(np.arange(RUNS), count)
    bill = rng.integers(0, len(bills), count.sum())
    paid_in = week + np.floor_divide(rng.choice(late, count.sum()).astype(int) + 3, 7)
    keep = (paid_in >= 0) & (paid_in < WEEKS)
    currency = bills["currency"].to_numpy()[bill]
    rate = np.select([currency == c for c in value], [value[c][owner, np.clip(paid_in, 0, WEEKS - 1)] for c in value])
    np.add.at(money_out, (owner[keep], paid_in[keep]), (bills["gross"].to_numpy()[bill] * rate)[keep])

# Wages leave with the last week of every month, whatever happens.
wages = np.zeros(WEEKS)
wages[[3, 7, 12]] = float(ctx.var("monthly_wages"))
balance = START + np.cumsum(money_in - money_out - wages, axis=1)

# %% [code] write
marks = np.percentile(balance, [5, 25, 50, 75, 95], axis=0)
first = pd.Timestamp("2026-12-14")
ctx.write("balance_bands", pd.DataFrame({
    "week": [(first + pd.Timedelta(weeks=n)).date() for n in range(WEEKS)],
    **{f"p{p:02d}": marks[n].round(0) for n, p in enumerate((5, 25, 50, 75, 95))},
    "credit_line_chance_pct": (100 * (balance < CREDIT_LINE).mean(axis=0)).round(2)}))
lowest = balance.min(axis=1)
ctx.write("summary", [{
    "scenarios": RUNS, "opening_balance": START, "typical_closing_balance": round(float(np.median(balance[:, -1])), 0),
    "worst_of_20_lowest_point": round(float(np.percentile(lowest, 5)), 0),
    "chance_to_need_credit_line_pct": round(float(100 * (lowest < CREDIT_LINE).mean()), 2)}])
drivers = {"Revenue": money_in.sum(axis=1), "Supplier invoices": -money_out.sum(axis=1), **{f"Rate of {c}": value[c][:, -1] for c in steps.columns}}
ctx.write("drivers", [{"driver": name, "correlation_with_closing_balance": round(float(np.corrcoef(v, balance[:, -1])[0, 1]), 3)}
                      for name, v in drivers.items()])
