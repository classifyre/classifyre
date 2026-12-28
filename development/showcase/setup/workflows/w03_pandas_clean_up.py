# %% [markdown]
# # One supplier, many spellings
#
# Three teams and an old ERP typed suppliers into the same list: "Nordhang Gear Ltd", "NORDHANG GEAR LTD",
# "Nordhang Gear, Ltd." SQL cannot see that these are one company. pandas brings the names into one form, and rapidfuzz
# measures how alike two names are.

# %% [code] normalise
import re
import unicodedata

from rapidfuzz import fuzz, process

LEGAL_FORMS = re.compile(r"\b(gmbh|ag|ltd|limited|kg)\b")


def plain(name: str) -> str:
    """Lower case, no accents, no legal form, no punctuation: what is left can be compared."""
    text = name.lower().replace("ü", "ue").replace("ö", "oe").replace("ä", "ae")
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    text = LEGAL_FORMS.sub(" ", re.sub(r"[^a-z ]", " ", text))
    return " ".join(text.split())


register = ctx.read("register").to_pandas()
known = ctx.read("suppliers").to_pandas()
register["clean_name"] = register["supplier_name"].map(plain)
known["clean_name"] = known["supplier_name"].map(plain)
ctx.log(f"{len(register)} entries, {register['clean_name'].nunique()} names after cleaning")

# %% [code] match
candidates = known["clean_name"].tolist()


def best(name: str) -> tuple[str | None, float]:
    _, score, position = process.extractOne(name, candidates, scorer=fuzz.token_sort_ratio)
    return (known.iloc[position]["supplier_id"] if score >= 88 else None), round(score, 1)


register[["supplier_id", "similarity"]] = [best(name) for name in register["clean_name"]]
register["rating"] = register["rating"].fillna("").str.strip().str.upper().replace("", None)

# %% [markdown]
# Every entry keeps its number and the similarity, so that a person can check a match. Entries without a match are kept
# too: leaving them out would hide the problem.

# %% [code] write
matches = register.merge(known[["supplier_id", "supplier_name"]], on="supplier_id", how="left", suffixes=("_as_typed", ""))
ctx.write("matches", matches[["register_no", "entered_by", "supplier_name_as_typed", "supplier_id", "supplier_name", "similarity", "rating"]])

clean = (matches.dropna(subset=["supplier_id"]).groupby(["supplier_id", "supplier_name"], as_index=False)
         .agg(entries=("register_no", "size"), spellings=("supplier_name_as_typed", "nunique"), best_rating=("rating", lambda r: min(r.dropna(), default=None))))
ctx.write("clean_suppliers", clean)
