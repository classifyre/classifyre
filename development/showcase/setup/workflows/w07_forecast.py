# %% [markdown]
# # Eight weeks of revenue, forecast and checked
#
# A forecast nobody checked is a guess. For every country the model first predicts eight weeks that are already known, and
# the workflow writes down how far off it was. Then it predicts the next eight.

# %% [code] weeks
import warnings

import numpy as np
import pandas as pd
from statsmodels.tsa.holtwinters import ExponentialSmoothing

warnings.filterwarnings("ignore")  # the solver talks a lot on short series
AHEAD = int(ctx.var("weeks_ahead"))

weekly = ctx.sql("""
    SELECT s.country, CAST(date_trunc('week', o.ordered_at) AS DATE) AS week, CAST(sum(o.net_amount) AS DOUBLE) AS revenue
    FROM orders AS o JOIN stores AS s ON s.store_id = o.store_id
    WHERE o.status <> 'cancelled' GROUP BY ALL
""").to_pandas()
weekly["week"] = pd.to_datetime(weekly["week"])
# The first and the last week are cut off in the middle.
weekly = weekly[(weekly["week"] > weekly["week"].min()) & (weekly["week"] < weekly["week"].max())]


# %% [code] model
def predict(series: pd.Series, steps: int) -> tuple[pd.Series, float]:
    """The forecast and the usual size of its error."""
    fit = ExponentialSmoothing(series, trend="add", damped_trend=True, initialization_method="estimated").fit()
    return fit.forecast(steps).clip(lower=0), float(np.std(series - fit.fittedvalues))


rows, checks = [], []
for country, part in weekly.groupby("country"):
    series = part.set_index("week")["revenue"].asfreq("W-MON").fillna(0)
    known, hidden = series[:-AHEAD], series[-AHEAD:]
    guess, _ = predict(known, AHEAD)
    naive = np.full(AHEAD, known[-4:].mean())
    checks.append({
        "country": country, "weeks_checked": AHEAD,
        "error_pct": round(100 * float((guess - hidden).abs().sum() / hidden.sum()), 1),
        "error_of_last_months_average_pct": round(100 * float(np.abs(naive - hidden).sum() / hidden.sum()), 1)})
    future, spread = predict(series, AHEAD)
    rows += [{"country": country, "week": w.date(), "kind": "actual", "revenue": round(v, 2), "low": None, "high": None}
             for w, v in series.items()]
    rows += [{"country": country, "week": w.date(), "kind": "forecast", "revenue": round(v, 2),
              "low": round(max(0.0, v - 1.28 * spread * (1 + 0.05 * n)), 2), "high": round(v + 1.28 * spread * (1 + 0.05 * n), 2)}
             for n, (w, v) in enumerate(future.items())]

# %% [code] write
checked = pd.DataFrame(checks)
checked["better_than_average"] = checked["error_pct"] < checked["error_of_last_months_average_pct"]
ctx.write("forecast", pd.DataFrame(rows))
ctx.write("forecast_check", checked)
