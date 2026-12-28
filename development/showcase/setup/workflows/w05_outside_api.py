# %% [markdown]
# # Data from outside: official exchange rates
#
# The ledger notes a rate once a week, typed in by hand. The European Central Bank publishes one for every working day.
# This workflow fetches them, sets both side by side and shows how far they are apart. The address is a variable of the
# workflow, so nobody has to change code to use another service.

# %% [code] fetch
import httpx
import pandas as pd

booked = ctx.read("exchange_rates").to_pandas()
booked["valid_from"] = pd.to_datetime(booked["valid_from"]).astype("datetime64[ns]")
booked["eur_per_unit"] = booked["eur_per_unit"].astype(float)
first, last = booked["valid_from"].min().date(), booked["valid_from"].max().date()

answer = httpx.get(f"{ctx.var('rates_url')}/{first}..{last}", params={"base": "EUR", "symbols": "GBP,CHF"}, timeout=60,
                   follow_redirects=True)
answer.raise_for_status()
official = pd.DataFrame([
    {"rate_date": pd.Timestamp(day), "currency": currency, "official_eur_per_unit": round(1 / rate, 5)}
    for day, rates in answer.json()["rates"].items() for currency, rate in rates.items()
]).astype({"rate_date": "datetime64[ns]"})
ctx.log(f"{len(official)} official rates from {first} to {last}")

# %% [code] compare
compared = pd.merge_asof(
    official.sort_values("rate_date"), booked.rename(columns={"valid_from": "booked_on", "eur_per_unit": "booked_eur_per_unit"})
    .sort_values("booked_on"), left_on="rate_date", right_on="booked_on", by="currency")
compared["difference_pct"] = (100 * (compared["booked_eur_per_unit"] / compared["official_eur_per_unit"] - 1)).round(2)
for column in ("rate_date", "booked_on"):
    compared[column] = compared[column].dt.date

ctx.write("official_rates", compared)
