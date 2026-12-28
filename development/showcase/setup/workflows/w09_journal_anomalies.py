# %% [markdown]
# # Journal entries worth a second look
#
# Two methods that know nothing of each other. An isolation forest finds entries unlike the rest: by amount, hour and how
# round the number is. Benford's law says how often numbers should start with 1, 2, 3…, and people who invent amounts get
# that wrong. When both point at the same person, an auditor should look.

# %% [code] entries
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest

entries = ctx.read("journal").to_pandas()
entries["amount_eur"] = entries["amount_eur"].astype(float)
entries["hour"] = entries["booked_at"].dt.hour

facts = pd.DataFrame({
    "log_amount": np.log10(entries["amount_eur"].clip(lower=1)),
    "hour": entries["hour"],
    "is_round": (entries["amount_eur"] % 10 == 0).astype(int),
    "just_under_limit": entries["amount_eur"].between(9500, 9999.99).astype(int),
})

# %% [code] forest
forest = IsolationForest(n_estimators=300, contamination=0.006, random_state=7).fit(facts)
entries["score"] = (-forest.score_samples(facts)).round(4)
odd = entries[forest.predict(facts) == -1].copy()
odd["reasons"] = [
    ", ".join(text for text, true in (
        ("booked at night", hour < 6), ("round amount", amount % 10 == 0), ("just under the 10,000 limit", 9500 <= amount < 10000),
        ("very large", amount > 5000), ("very small", amount < 15)) if true) or "unusual combination"
    for hour, amount in zip(odd["hour"], odd["amount_eur"], strict=True)]
ctx.log(f"{len(odd)} of {len(entries):,} entries stand out")

# %% [code] benford
expected = np.log10(1 + 1 / np.arange(1, 10))
people = []
for person, part in entries.groupby("posted_by"):
    digits = part["amount_eur"].map(lambda v: int(f"{v:e}"[0]))
    found = digits.value_counts(normalize=True).reindex(range(1, 10), fill_value=0).to_numpy()
    people.append({"posted_by": person, "entries": len(part), "flagged": int((odd["posted_by"] == person).sum()),
                   "distance_to_benford": round(float(np.abs(found - expected).mean()), 4),
                   "night_entries": int((part["hour"] < 6).sum())})
people = pd.DataFrame(people)
people["look_closer"] = (people["distance_to_benford"] > 0.015) & (people["flagged"] > 5)

# %% [code] write
ctx.write("flagged_entries", odd[["entry_id", "booked_at", "account_id", "cost_center_id", "amount_eur", "posted_by", "score", "reasons"]]
          .sort_values("score", ascending=False))
ctx.write("people", people.sort_values("distance_to_benford", ascending=False))
