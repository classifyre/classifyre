"""Runs every query and notebook of examples_products.py on this machine, over the generated data.

No stack needed: DuckDB holds the tables under the names they have in the workspace. It
finds a wrong column, an empty result or a notebook that fails in seconds. Spark is left out.

    cd development/showcase/setup && uv run --with duckdb,pyarrow,pandas==2.3.3,polars==1.44.2,statsmodels==0.15.0,\
scikit-learn==1.10.0,networkx==3.7,scipy==1.18.1,rapidfuzz==4.0.1,httpx python examples_dry.py [show]
"""

from __future__ import annotations

import hashlib
import json
import pickle
import re
import sys
import tempfile
import traceback
from pathlib import Path
from typing import Any

import duckdb
import pyarrow as pa

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "seed"))
import dataproducts  # noqa: E402
import examples  # noqa: E402
import examples_products as x  # noqa: E402

SHOW = "show" in sys.argv
failed: list[str] = []


def note(ok: bool, what: str, detail: Any = "") -> None:
    if not ok:
        failed.append(what)
    if SHOW or not ok:
        print(f"{'ok  ' if ok else 'FAIL'} {what} {str(detail)[:900]}")


def tables() -> dict[str, list[dict[str, Any]]]:
    """Generated once per change of the generators, then kept in the temp folder."""
    sources = [HERE.parent / "seed" / f"{n}.py" for n in ("examples", "dataproducts", "common")]
    kept = Path(tempfile.gettempdir()) / f"examples-{hashlib.sha256(b''.join(f.read_bytes() for f in sources)).hexdigest()[:16]}.pickle"
    if kept.exists():
        return pickle.loads(kept.read_bytes())
    made = _tables()
    kept.write_bytes(pickle.dumps(made))
    return made


def _tables() -> dict[str, list[dict[str, Any]]]:
    new, shop = examples.build(), dataproducts.build()
    lake = {"delta/clickstream": f"{x.DELTA}.clickstream", "delta/sessions_hourly": f"{x.DELTA}.sessions_hourly",
            "parquet/partner_settlements.parquet": f"{x.PARQUET}.partner_settlements", "avro/courier_scans.avro": f"{x.AVRO}.courier_scans",
            "json/product_reviews.jsonl": f"{x.JSON}.product_reviews", "csv/supplier_register.csv": f"{x.CSV}.supplier_register"}
    found: dict[str, Any] = {}
    for prefix, group in ((x.SHOP, shop["postgres"]["dp_commerce"]["shop"]), (x.SUPPORT, shop["postgres"]["dp_support"]["support"]),
                          (x.PAY, shop["iceberg"]["dp_payments"]), (x.STOCK, shop["iceberg"]["dp_supply"]),
                          (x.LEDGER, new["postgres"]["dp_finance"]["ledger"]), (x.PLAN, new["iceberg"]["dp_planning"]),
                          (x.LOYALTY, new["ducklake"]["dp_loyalty.loyalty"])):
        found |= {f"{prefix}.{name}": rows for name, rows in group.items()}
    for kind in ("delta", "parquet", "formats"):
        found |= {lake[name]: rows for name, rows in new[kind]["dp-lake"].items()}
    found |= {f"{x.AZURE}.{name.split('.')[0]}": rows for name, rows in new["azure"]["dp-facilities"].items()}
    found |= {f"{x.WEB}.{name.split('.')[0]}": rows for name, rows in shop["parquet"]["dp-marketing"].items()}
    found[x.WEATHER] = new["api"]["weather.json"]
    return {name: rows[1] if isinstance(rows, tuple) else rows for name, rows in found.items()}


db = duckdb.connect()
for name, rows in tables().items():
    catalog, schema, table = name.split(".")
    db.execute(f"ATTACH IF NOT EXISTS ':memory:' AS {catalog}")
    db.execute(f"CREATE SCHEMA IF NOT EXISTS {catalog}.{schema}")
    data = pa.Table.from_pylist(rows)  # noqa: F841 - read by DuckDB
    db.execute(f"CREATE TABLE {name} AS SELECT * FROM data")
db.execute(f"ALTER TABLE {x.WEATHER} ALTER day TYPE DATE")
db.execute("CREATE SCHEMA finance.reporting; CREATE SCHEMA finance.staging; CREATE SCHEMA finance.marts")
db.execute(examples.OPEN_PAYABLES.replace("VIEW reporting.", "VIEW finance.reporting.").replace("ledger.", "finance.ledger."))
for model in ("staging/stg_invoices", "marts/cost_center_actuals", "marts/monthly_close", "marts/supplier_spend"):
    text = (HERE.parent / f"seed/dbt/bergfeld_finance/models/{model}.sql").read_text()
    text = re.sub(r"\{% if.*?endif %\}", "", re.sub(r"\{\{ config.*?\}\}", "", text), flags=re.S)
    text = re.sub(r"\{\{ source\('ledger', '(\w+)'\) \}\}", r"finance.ledger.\1", text)
    text = re.sub(r"\{\{ ref\('(\w+)'\) \}\}", r"finance.staging.\1", text)
    db.execute(f"CREATE TABLE finance.{model.replace('/', '.')} AS {text}")
db.execute("ATTACH ':memory:' AS products")


class Ctx:
    """What a notebook gets, over DuckDB."""

    def __init__(self, product: x.Product) -> None:
        self.product, self.written, self.said = product, {}, []
        for name, table in product.inputs.items():
            db.execute(f"CREATE OR REPLACE TEMP VIEW {name} AS SELECT * FROM {table}")

    def read(self, name: str) -> pa.Table:
        return db.sql(f"SELECT * FROM {name}").to_arrow_table()

    def sql(self, text: str) -> pa.Table:
        return db.sql(text).to_arrow_table()

    def var(self, name: str) -> str:
        return self.product.variables[name]

    def log(self, text: str) -> None:
        self.said.append(text)

    def write(self, name: str, data: Any) -> None:
        if isinstance(data, list):
            data = pa.Table.from_pylist(data)
        elif type(data).__module__.startswith("polars"):
            data = data.to_arrow()
        elif not isinstance(data, pa.Table):
            data = pa.Table.from_pandas(data, preserve_index=False)
        self.written[name] = data


def check(product: x.Product) -> None:
    db.execute(f"CREATE SCHEMA products.{product.slug}")
    made: dict[str, pa.Table] = {}
    if product.notebook:
        ctx = Ctx(product)
        try:
            exec(compile((HERE / f"workflows/{product.notebook}.py").read_text(), product.notebook, "exec"), {"ctx": ctx})
        except Exception:
            return note(False, product.slug, traceback.format_exc()[-700:])
        made = ctx.written
        note(set(made) == {p.name for p in product.ports}, f"{product.slug}: writes its results", sorted(made))
        if SHOW:
            print("     log:", " | ".join(ctx.said))
    for port in product.ports:
        where = f"products.{product.slug}.{port.name}"
        try:
            def query(made: str | list[str], port: x.Port = port) -> str:
                return made if isinstance(made, str) else f"SELECT {', '.join(made)} FROM {port.target}"

            for version in product.versions:
                if port.name in version.ports:
                    rows = db.execute(f"SELECT count(*) FROM ({query(version.ports[port.name])})").fetchone()[0]
                    note(rows > 0, f"{where} {version.bump}: {rows} rows")
            main = [v.ports[port.name] for v in product.versions if v.main and port.name in v.ports]
            sql = query(main[-1]) if main else port.sql
            if port.name in made:
                data = made[port.name]  # noqa: F841
                sql = "SELECT * FROM data"
            elif port.target:
                have = [r[0] for r in db.execute(f"DESCRIBE {port.target}").fetchall()]
                note(set(port.columns) <= set(have), f"{where}: columns", (port.columns, have))
                sql = sql or f"SELECT {', '.join(port.columns)} FROM {port.target}"
            db.execute(f"CREATE TABLE {where} AS {sql}")
            note(db.execute(f"SELECT count(*) FROM {where}").fetchone()[0] > 0, f"{where} has rows")
        except Exception as error:
            note(False, where, error)
    for port in product.ports:
        for title, sql in port.samples:
            try:
                rows = db.execute(sql.replace("{p}", f"products.{product.slug}")).fetch_df()
                note(len(rows) > 0, f"{product.slug} · {title}", "\n" + rows.head(8).to_string() if SHOW else "no rows")
            except Exception as error:
                note(False, f"{product.slug} · {title}", error)


if __name__ == "__main__":
    only = [a for a in sys.argv[1:] if a != "show"]
    for product in x.EVERY:
        if not product.notebook.startswith("s0") and (not only or any(o in product.slug for o in only)):
            check(product)
    print(json.dumps({"products": len(x.EVERY), "failed": failed}, indent=1))
    sys.exit(bool(failed))
