"""The Classifyre side of the comparison, as Ben Okafor of Pellbrook Logistics
(a partner guest in Tarnwick's workspace), the same questions as
recipient/checks.py asked the OpenSharing server.

    uv run --with httpx --with pyarrow python setup/classifyre_checks.py

Writes work/classifyre-transcript.json for the video's terminal replays.
"""

from __future__ import annotations

import json
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any

from govern import EXPIRES, LAKE, gids
from tw import Api, ApiError, as_admin

DS = "shared.partners.eu_deliveries"
OUT = Path(__file__).resolve().parent.parent / "work" / "classifyre-transcript.json"
transcript: list[dict[str, Any]] = []


def note(name: str, cmd: str, out: str, **facts: Any) -> None:
    print(f"\n── {name}\n$ {cmd}\n{out}")
    transcript.append({"name": name, "cmd": cmd, "out": out, "facts": facts})


def table(cols: list[str], rows: list[dict[str, Any]]) -> str:
    lines = [" | ".join(cols)]
    lines += [" | ".join(str(r[c]) for c in cols) for r in rows]
    return "\n".join(lines)


def result_bytes(api: Api, sql: str) -> tuple[list[str], list[dict[str, Any]], int]:
    state = api.run(sql)
    if state.get("status") != "SUCCESS":
        raise ApiError(0, str(state.get("error")), "query")
    raw = api.raw("GET", f"query-runs/{state['id']}/result")
    import pyarrow as pa

    t = pa.ipc.open_stream(raw.content).read_all()
    return t.column_names, t.to_pylist(), len(raw.content)


def main() -> None:
    ben = Api("ben.okafor")
    mara = as_admin()

    # 1. Identity and catalog: what a partner sees.
    names = sorted(ben.catalog())
    note("catalog", "GET /tarnwick/data-query/catalog  (as ben.okafor, partner-pellbrook)",
         "\n".join(names), tables=names)

    # 2. The tables behind it stay closed.
    try:
        ben.query(f"SELECT count(*) FROM {LAKE}.customers")
        refused = "(read!)"
    except ApiError as error:
        refused = str(error).split("ERROR: ")[-1][:220]
    note("base-table", f"SELECT count(*) FROM {LAKE}.customers", refused)

    # 3. Row filter: EU only, whatever the SQL asks.
    cols, rows, _ = result_bytes(ben, f"SELECT region, count(*) AS orders FROM {DS} GROUP BY 1 ORDER BY 1")
    note("row-filter", f"SELECT region, count(*) FROM {DS} GROUP BY 1", table(cols, rows),
         regions=[r["region"] for r in rows])

    # 4. Masks inside the engine: a hash still joins, a WHERE cannot probe it.
    cols, rows, _ = result_bytes(ben, f"SELECT order_id, customer_email, country, loyalty_tier FROM {DS} ORDER BY order_id LIMIT 3")
    note("masks", f"SELECT order_id, customer_email, country, loyalty_tier FROM {DS} LIMIT 3", table(cols, rows))
    cols, rows, _ = result_bytes(ben, f"SELECT count(*) AS n FROM {DS} WHERE customer_email LIKE '%@%'")
    note("probe", f"SELECT count(*) FROM {DS} WHERE customer_email LIKE '%@%'", table(cols, rows),
         n=rows[0]["n"])
    try:
        ben.query(f"SELECT iban FROM {DS}")
        iban = "(read!)"
    except ApiError as error:
        iban = str(error).split("ERROR: ")[-1][:200]
    note("no-iban", f"SELECT iban FROM {DS}", iban)

    # 5. Egress: the same EU revenue question as the share.
    sql = (f"SELECT date_trunc('month', order_date) AS month, round(sum(amount_eur)) AS revenue "
           f"FROM {DS} GROUP BY 1 ORDER BY 1")
    t0 = time.monotonic()
    cols, rows, size = result_bytes(ben, sql)
    note("egress", "SUM(amount_eur) by month (EU rows only, by the row filter)",
         f"{len(rows)} rows, {size:,} bytes sent to the partner in {time.monotonic() - t0:.1f}s",
         rows=len(rows), bytes=size)

    # 6. Expiry and revoke: the grant ends on a date, and a revoke is immediate.
    gid = gids()
    grant = next(g for g in mara.call("GET", "access/grants")
                 if g.get("subjectId") == gid["/partners/partner-pellbrook"] and g.get("roleKey") == "data-consumer")
    note("expiry", "GET /tarnwick/access/grants  (partner-pellbrook)",
         f"data-consumer  expires {grant.get('expiresAt')}", expires=grant.get("expiresAt"))
    mara.call("DELETE", f"access/grants/{grant['id']}")
    try:
        ben.query(f"SELECT count(*) FROM {DS}")
        after = "(still reads!)"
    except ApiError as error:
        after = "404 Unknown namespace 'tarnwick'  (the workspace is gone for him at once)" if "Unknown namespace" in str(error) else str(error)[:200]
    note("revoke", f"DELETE grant, then SELECT count(*) FROM {DS}", after)
    mara.call("POST", "access/grants", json={"subjectType": "group", "subjectId": gid["/partners/partner-pellbrook"],
                                             "roleKey": "data-consumer", "expiresAt": EXPIRES})

    # 7. Every SQL read of the dataset, recorded with who and which inputs.
    ben_ref = "user:e6d537de-b407-4271-a197-b45a2de37d78"
    events = mara.call("GET", "audit-events?limit=200")["items"]
    reads = [e for e in events if e.get("actor") == ben_ref and e.get("operation") == "query-runs.read-table"]
    sample = [f"{e['occurredAt'][11:19]}  ben.okafor  read {e['entityName']}  via {e['changes'][0]['to'] if e.get('changes') else '-'}"
              for e in reads[:4]]
    note("audit", "GET /tarnwick/audit-events  (as mara.lind)", "\n".join(sample), count=len(reads))

    OUT.write_text(json.dumps(transcript, indent=1, default=str))
    print(f"\nwrote {OUT}")


if __name__ == "__main__":
    main()
