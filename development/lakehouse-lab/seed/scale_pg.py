"""Generate a large warehouse to try the Discover Assets map at scale.

    python3 seed/scale_pg.py | docker exec -i lakehouse-lab-search-graph-shop-pg-1 \
        psql -q -v ON_ERROR_STOP=1 -U lab -d postgres

Two databases in the shop Postgres (re-created on every run):

`scale` (about 10,000 assets)
  raw_01 .. raw_10  800 tables each, nothing reads them (no lineage)
  stage             600 tables, the inputs of the marts
  mart_a, mart_b    600 views each over stage tables and over each other's
                    views (up to four views deep, across the two schemas), with
                    renamed and computed columns: table and column lineage
  ops               400 tables chained by foreign keys (references, no lineage)

`scale_two` (about 1,800 assets): a second source
  crm, billing, events  400 tables each; `reports` 600 views over them

Every table is empty: the map needs the catalog, not rows. Fixed seed, so a
rerun builds the same warehouse. Standard library only.
"""

import random
import sys

rng = random.Random(11)
out = sys.stdout.write

COLUMNS = ["id", "account_id", "name", "email", "country", "amount", "status", "created_at"]
TYPES = {
    "id": "bigint",
    "account_id": "bigint",
    "name": "text",
    "email": "text",
    "country": "text",
    "amount": "numeric(12,2)",
    "status": "text",
    "created_at": "timestamptz",
}
WORDS = [
    "orders", "customers", "invoices", "payments", "shipments", "returns", "leads", "accounts",
    "contracts", "tickets", "sessions", "clicks", "refunds", "products", "suppliers", "stock",
]


def table(schema: str, name: str, columns: list[str], fk: str | None = None) -> None:
    cols = ",\n  ".join(f"{c} {TYPES[c]}" + (" primary key" if c == "id" else "") for c in columns)
    if fk:
        cols += f",\n  parent_id bigint references {fk}(id)"
    out(f"create table {schema}.{name} (\n  {cols}\n);\n")


def word(i: int) -> str:
    return f"{WORDS[i % len(WORDS)]}_{i:04d}"


def view(schema: str, name: str, inputs: list[tuple[str, list[str]]]) -> list[str]:
    """A view over one to three inputs, joined on account_id; returns its columns."""
    first, first_cols = inputs[0]
    selected = ["t0.id", "t0.account_id"]
    names = ["id", "account_id"]
    def unique(alias: str) -> str:
        base, n = alias, 1
        while alias in names:
            alias, n = f"{base}_{n}", n + 1
        names.append(alias)
        return alias

    for j, (_, cols) in enumerate(inputs):
        for c in cols:
            if c in ("id", "account_id") or len(names) >= 7:
                continue
            if c == "amount" and rng.random() < 0.5:
                selected.append(f"round(t{j}.amount * 1.19, 2) as {unique(f'gross_{j}')}")
            elif c == "name" and rng.random() < 0.5:
                selected.append(f"upper(t{j}.name) as {unique(f'display_name_{j}')}")
            else:
                selected.append(f"t{j}.{c} as {unique(c)}")
    joins = "".join(
        f"\n  join {src} t{j} on t{j}.account_id = t0.account_id" for j, (src, _) in enumerate(inputs) if j
    )
    out(f"create view {schema}.{name} as\nselect {', '.join(selected)}\nfrom {first} t0{joins};\n")
    return names


def scale() -> None:
    out("drop database if exists scale;\ncreate database scale;\n\\c scale\n")
    for r in range(1, 11):
        schema = f"raw_{r:02d}"
        out(f"create schema {schema};\n")
        for i in range(800):
            table(schema, word(i), rng.sample(COLUMNS[2:], 3) + ["id"])
    out("create schema stage;\n")
    stage: list[tuple[str, list[str]]] = []
    for i in range(600):
        cols = ["id", "account_id"] + rng.sample(COLUMNS[2:], 4)
        table("stage", f"stg_{word(i)}", cols)
        stage.append((f"stage.stg_{word(i)}", cols))
    out("create schema mart_a;\ncreate schema mart_b;\n")
    # Views in layers: each reads stage tables or views of earlier layers.
    made: list[list[tuple[str, list[str]]]] = [stage]
    counts = {"mart_a": 0, "mart_b": 0}
    for layer in range(1, 5):
        this: list[tuple[str, list[str]]] = []
        per_schema = {1: 260, 2: 180, 3: 110, 4: 50}[layer]
        for schema in ("mart_a", "mart_b"):
            for _ in range(per_schema):
                pool = made[-1] if rng.random() < 0.7 else rng.choice(made)
                inputs = rng.sample(pool, k=min(len(pool), rng.choice([1, 1, 2, 3])))
                name = f"v{layer}_{word(counts[schema])}"
                counts[schema] += 1
                cols = view(schema, name, inputs)
                this.append((f"{schema}.{name}", cols))
        made.append(this)
    out("create schema ops;\n")
    for i in range(400):
        parent = f"ops.{word(i - 1 - rng.randrange(min(i, 5)))}" if i and rng.random() < 0.8 else None
        table("ops", word(i), ["id", "account_id", "status", "created_at"], fk=parent)


def scale_two() -> None:
    out("drop database if exists scale_two;\ncreate database scale_two;\n\\c scale_two\n")
    sources: list[tuple[str, list[str]]] = []
    for schema in ("crm", "billing", "events"):
        out(f"create schema {schema};\n")
        for i in range(400):
            cols = ["id", "account_id"] + rng.sample(COLUMNS[2:], 3)
            table(schema, word(i), cols)
            sources.append((f"{schema}.{word(i)}", cols))
    out("create schema reports;\n")
    for i in range(600):
        view("reports", f"r_{word(i)}", rng.sample(sources, k=rng.choice([1, 2, 3])))


if __name__ == "__main__":
    out("\\set ON_ERROR_STOP on\n")
    scale()
    out("\\c postgres\n")
    scale_two()
