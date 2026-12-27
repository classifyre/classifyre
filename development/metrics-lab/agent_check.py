"""Metrics as an AI agent meets them: found, asked and proposed over MCP.

    ./run.sh agent_check.py [shop_numbers file_numbers]

Every call goes through `/mcp` with a token of one person, so with their rights.
The draft of the owner is put back at the end.
"""

from __future__ import annotations

import sys
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from api_check import Product, failed, ok
from lab import COLM, EDDA, NOOR, PETRA, SLUG, TILO
from sc import Api, Assistant


@contextmanager
def agent(who: str) -> Iterator[Assistant]:
    made = Assistant(who, "metrics-lab agent check", SLUG)
    try:
        yield made
    finally:
        made.forget()


def reads(slug: str) -> None:
    question: dict[str, Any] = {"dataProductId": slug, "metrics": ["order_lines.net_revenue"],
                                "groupBy": [{"column": "customers.region"}]}
    with agent(COLM) as colm:
        ok("the three tools are offered", {"list_metrics", "query_metrics", "propose_metrics"} <= set(colm.tools()))
        found = colm.do("list_metrics", search="net revenue")
        first = found["dataProducts"][0]["metrics"][0]
        ok(f"{slug}: a search finds net revenue first", first["name"] == "order_lines.net_revenue", first)
        ok(f"{slug}: and says it can be used", first["usable"] is True, first)
        ok(f"{slug}: and by which tables", "customers" in first["groupByTables"], first)
        answer = colm.do("query_metrics", **question)
        by_hand = colm.do("query_data", sql=f"SELECT c.region, sum(o.net_amount) AS n FROM products.{slug}.order_lines o "
                                            f"JOIN products.{slug}.customers c USING (customer_id) GROUP BY 1")
        a = sorted(f"{float(row['net_revenue']):.2f}" for row in answer["rows"])
        b = sorted(f"{float(row['n']):.2f}" for row in by_hand["rows"])
        ok(f"{slug}: the numbers are those of SQL by hand", bool(a) and a == b, (a, b))
        ok(f"{slug}: nothing to add for who sees all", "notes" not in answer, answer.get("notes"))
        refused, why = colm.try_("propose_metrics", dataProductId=slug, metrics=[])
        ok(f"{slug}: a reader proposes nothing", refused, why)
    with agent(NOOR) as noor:
        # Amounts of the files are masked for everyone but colm, so noor counts lines.
        answer = noor.do("query_metrics", **{**question, "metrics": ["order_lines.line_count"]})
        ok(f"{slug}: a row rule travels with the number",
           any("Say so" in note.get("message", "") for note in answer.get("notes", [])), answer)
    with agent(PETRA) as petra:
        listed = petra.do("list_metrics", dataProductId=slug)
        blocked = [m for m in listed["metrics"] if not m["usable"]]
        refused, answer = petra.try_("query_metrics", **question)
        if blocked:
            ok(f"{slug}: a masked reader hears why", "masked" in blocked[0]["why"], blocked)
            ok(f"{slug}: and gets no number", refused and "rows" in answer and not answer["rows"], answer)
        else:
            ok(f"{slug}: what petra sees gives her the number", not refused, answer)
    refused, why = True, ""
    try:
        with agent(EDDA) as edda:
            refused, why = edda.try_("query_metrics", **question)
    except Exception as error:  # no workspace to make a token for
        why = str(error)
    ok(f"{slug}: without access there is no number", refused, why)


def proposes(slug: str) -> None:
    product = Product(slug)
    before = product.draft()
    published = Api(TILO, SLUG).get(f"data-products/{product.id}/metrics")
    good = {"name": "largest_line", "label": "Largest line", "description": "The highest net amount of one order line.",
            "table": "order_lines", "aggregation": "max", "column": "net_amount", "unit": "EUR", "format": "currency"}
    with agent(TILO) as tilo:
        listed = tilo.do("list_metrics", dataProductId=slug)
        ok(f"{slug}: the owner's agent sees the draft", "suggestedKeys" in listed.get("draft", {}), listed.get("draft"))
        for name, proposal, says in (
            ("an unknown table", {**good, "table": "invoices"}, "no table invoices"),
            ("an unknown column", {**good, "column": "nett"}, "nett"),
            ("a formula that fails", {**good, "aggregation": None, "column": None, "formula": "SUM(nett)"}, "nett"),
            ("a published metric", {**good, "name": "net_revenue"}, "Only a person changes it"),
        ):
            refused, answer = tilo.try_("propose_metrics", dataProductId=slug, metrics=[proposal])
            ok(f"{slug}: {name} is not saved", refused and says in str(answer), answer)
        ok(f"{slug}: the draft is as it was", product.draft()["draftVersion"] == before["draftVersion"])
        ratio = {"name": "return_share", "label": "Share returned", "description": "Returned amount per net revenue.",
                 "formula": "AGG(returns.returned) / NULLIF(AGG(order_lines.net_revenue), 0)", "format": "percent"}
        answer = tilo.do("propose_metrics", dataProductId=slug, metrics=[good, ratio])
        ok(f"{slug}: two good ones are saved, with a value", answer["saved"] and len(answer["values"]) == 2
           and all(v["value"] is not None for v in answer["values"]), answer)
        print("    ", answer["values"])
    after = product.draft()
    names = {m["name"] for m in after["semantics"]["metrics"]}
    ok(f"{slug}: they wait in the draft of the owner", after["hasDraft"] and {"largest_line", "return_share"} <= names, names)
    now = Api(COLM, SLUG).get(f"data-products/{product.id}/metrics")
    ok(f"{slug}: readers have what they had", now["version"] == published["version"]
       and len(now["metrics"]) == len(published["metrics"]), now["version"])
    if before["hasDraft"]:
        product.save(before["semantics"])
    else:
        Api(TILO, SLUG).call("DELETE", f"data-products/{product.id}/semantics/draft?draftVersion={after['draftVersion']}")


if __name__ == "__main__":
    for one in sys.argv[1:] or ["shop_numbers", "file_numbers"]:
        reads(one)
        proposes(one)
    print(f"\n{len(failed)} failed" if failed else "\nall ok")
    sys.exit(bool(failed))
