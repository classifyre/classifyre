"""Check governed SQL on a cloud warehouse you have connected to Classifyre.

    uv run --with httpx --with pyarrow python smoke.py --source snowflake --yes

See README.md for the setup. It only reads: it starts queries in Classifyre and
changes nothing there or in the warehouse. It never has the warehouse's
credentials, which stay in the source. The report holds results, never a value
or a token. What only a person can check is listed as MANUAL, never as passed.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from collections.abc import Callable
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path
from typing import Any

import httpx
import pyarrow as pa

REPORTS = Path(__file__).resolve().parent / ".reports"
COST = {
    "snowflake": "It resumes the warehouse: at least 60 seconds of credits, more if it stays on.",
    "bigquery": "About 20 small query jobs, each billed for at least 10 MB for each table it reads.",
    "redshift": "Serverless is billed while it runs (at least 60 seconds each time it starts).",
    "mssql": "Free: the lab's own SQL Server, to check this script itself.",
}
MANUAL = {
    "all": [
        "The warehouse's own query history (the query at the end of seeds/<source>.sql) has no "
        "e-mail address from these checks, and no write.",
        "A masking or row policy in the warehouse itself still applies to the source's login, "
        "and Classifyre shows no more than it allows.",
        "A long query on a large test table: stop it, and let one run out of time. Both end "
        "on time in Classifyre, and stop in the warehouse.",
        "The same table over a SQL connection and through MCP shows the same rows and masks.",
        "Each way of signing in that you will use.",
        "The other column types you use.",
    ],
    "snowflake": [
        "With snowflakeMaxEstimatedBytes set to 1, the query is refused and nothing but EXPLAIN runs.",
        "The credits used match what you expected.",
    ],
    "bigquery": [
        "With the source's maximum bytes billed set to 1, the query is refused and nothing is billed.",
        "On a partitioned table, a condition on the partition column lowers the bytes billed. "
        "This decides what queries cost.",
        "The bytes billed that Classifyre shows match the job's.",
    ],
    "redshift": [
        "How long 100,000 rows take to read (1,000 at a time), and whether a cursor limit stops it.",
        "A Spectrum (external) table and a SUPER column can be read.",
        "The usage matches what you expected.",
    ],
    "mssql": [],
}


class SmokeError(RuntimeError):
    """A request or query that failed: its code, never its data."""


class Client:
    """The workspace API as one person, with a token they signed in for."""

    def __init__(self, token_env: str) -> None:
        token = os.environ.get(token_env, "")
        if not token:
            raise SystemExit(f"Set {token_env} (see README.md).")
        base = os.environ.get("API_URL", "http://127.0.0.1:8811").rstrip("/")
        self.http = httpx.Client(
            base_url=f"{base}/{os.environ['WORKSPACE']}/",
            headers={"Authorization": f"Bearer {token}"},
            timeout=60,
        )

    def call(self, method: str, path: str, **options: Any) -> httpx.Response:
        response = self.http.request(method, path, **options)
        if response.status_code >= 400:
            where = path.partition("?")[0].partition("/")[0]  # never an id
            raise SmokeError(f"{method} {where}: HTTP {response.status_code}")
        return response

    def run(self, sql: str) -> dict[str, Any]:
        run = self.call("POST", "query-runs", json={"sql": sql}).json()
        deadline = time.monotonic() + 300
        while run["status"] in ("PENDING", "RUNNING"):
            if time.monotonic() > deadline:
                raise SmokeError("the query did not end within 5 minutes")
            time.sleep(0.5)
            run = self.call("GET", f"query-runs/{run['id']}").json()
        return run

    def rows(self, sql: str) -> tuple[list[dict[str, Any]], dict[str, Any]]:
        run = self.run(sql)
        if run["status"] != "SUCCESS":
            raise SmokeError(f"the query ended as {run['status']} ({_code(run)})")
        data = self.call("GET", f"query-runs/{run['id']}/result").content
        rows = pa.ipc.open_stream(data).read_all().to_pylist()
        # Warehouses name columns in their own case.
        return [{key.lower(): value for key, value in row.items()} for row in rows], run


def _code(run: dict[str, Any]) -> str:
    error = run.get("error")
    return str(error.get("code")) if isinstance(error, dict) else "no code"


class Report:
    def __init__(self, source: str) -> None:
        self.source = source
        self.entries: list[dict[str, str]] = []

    def add(self, result: str, name: str, detail: str = "") -> None:
        self.entries.append({"result": result, "check": name, "detail": detail})
        print(f"[{result}] {name}{f': {detail}' if detail else ''}", flush=True)

    def check(self, name: str, test: Callable[[], bool | tuple[bool, str]]) -> None:
        """``test`` gives pass or fail, with a detail that holds no data."""
        try:
            outcome = test()
        except SmokeError as error:
            self.add("FAIL", name, str(error))
        except Exception as error:  # its message may hold a value
            self.add("FAIL", name, type(error).__name__)
        else:
            passed, detail = outcome if isinstance(outcome, tuple) else (outcome, "")
            self.add("PASS" if passed else "FAIL", name, detail)

    def count(self, result: str) -> int:
        return sum(entry["result"] == result for entry in self.entries)

    def save(self) -> Path:
        REPORTS.mkdir(exist_ok=True)
        now = datetime.now(UTC)
        path = REPORTS / f"{self.source}-{now:%Y%m%d-%H%M%S}.json"
        summary = {result: self.count(result) for result in ("PASS", "FAIL", "SKIPPED", "MANUAL")}
        body = {"source": self.source, "at": now.isoformat(timespec="seconds"), **summary}
        path.write_text(json.dumps({**body, "checks": self.entries}, indent=1) + "\n")
        return path


def checks(report: Report, admin: Client, reader: Client, table: str, join: str | None) -> None:
    def ids(client: Client, condition: str) -> list[int]:
        rows, _ = client.rows(f"SELECT id FROM {table} WHERE {condition} ORDER BY id")
        return [int(row["id"]) for row in rows]

    def scan(sql: str) -> dict[str, Any]:
        return next(s for s in admin.rows(sql)[1]["scans"] if s["table"] == table)

    def values() -> bool:
        rows, _ = admin.rows(
            f"SELECT id, region, amount, CAST(created_at AS VARCHAR) AS at, note "
            f"FROM {table} ORDER BY id"
        )
        got = [(int(r["id"]), r["region"], r["amount"], r["at"], r["note"]) for r in rows]
        return got == [
            (1, "EU", Decimal("10.25"), "2024-01-01 00:00:00", "plain"),
            (2, "eu", Decimal("20.50"), "9999-12-31 23:59:59", "far"),
            (3, "US", Decimal("30.75"), "0001-01-01 00:00:00", "early"),
            (4, "EU", None, None, "Café O'Brien 日本"),
        ]

    report.check("every value is exact: decimals, text, NULLs, years 1 and 9999", values)
    report.check(
        "a decimal sum is exact",
        lambda: admin.rows(f"SELECT sum(amount) AS s FROM {table}")[0][0]["s"] == Decimal("61.50"),
    )
    for condition, expected in (
        ("region = 'EU'", [1, 4]),
        ("region <> 'eu'", [1, 3, 4]),
        ("region IN ('eu', 'US')", [2, 3]),
        ("note = 'Café O''Brien 日本'", [4]),
        ("created_at = TIMESTAMP '9999-12-31 23:59:59'", [2]),
        ("created_at < TIMESTAMP '1000-01-01'", [3]),
        ("created_at IS NULL", [4]),
        ("amount > 20.50", [3]),
        ("amount = 20.50", [2]),
    ):
        report.check(
            f"right rows for {condition}", lambda c=condition, e=expected: ids(admin, c) == e
        )

    def filtered() -> tuple[bool, str]:
        read = scan(f"SELECT region FROM {table} WHERE id = 2")
        return read["rows"] == 1 and bool(read["pushed"]), f"rows read: {read['rows']}"

    report.check("a condition on a number is applied in the warehouse", filtered)

    if report.source == "bigquery":

        def billed() -> tuple[bool, str]:
            read = scan(f"SELECT id FROM {table}")
            known = isinstance(read.get("bytesBilled"), int)
            return known, f"bytes billed: {read.get('bytesBilled', 'not reported')}"

        report.check("the bytes billed are reported", billed)

    report.check(
        "reader: the row rule shows only 'EU', never 'eu'",
        lambda: ids(reader, "id = id") == [1, 4],
    )

    def masked() -> bool:
        rows, _ = reader.rows(f"SELECT email FROM {table}")
        return len(rows) == 2 and not any("@" in str(row["email"]) for row in rows)

    report.check("reader: e-mail addresses are masked", masked)
    report.check(
        "reader: a condition on an e-mail address finds nothing",
        lambda: ids(reader, "email = 'a@example.com'") == [],
    )
    report.check(
        "reader: a masked column cannot be reached through a CTE",
        lambda: (
            reader.rows(
                f"WITH t AS (SELECT email AS e FROM {table}) "
                "SELECT count(*) AS n FROM t WHERE e LIKE '%@%'"
            )[0][0]["n"]
            == 0
        ),
    )

    def refused(sql: str) -> tuple[bool, str]:
        # The SQL gate's own refusals. Any other error is not a pass: an
        # unreachable warehouse would look like a blocked write.
        run = reader.run(sql)
        gate = ("select_only", "function_not_allowed", "table_not_available")
        return run["status"] == "ERROR" and _code(run) in gate, _code(run)

    for label, sql in (
        ("a DELETE", f"DELETE FROM {table}"),
        ("an UPDATE", f"UPDATE {table} SET region = 'EU'"),
        ("a warehouse function", "SELECT * FROM snowflake_query('SELECT 1', 's')"),
        ("a file", "SELECT * FROM read_csv('/etc/passwd')"),
    ):
        report.check(f"refused: {label}", lambda s=sql: refused(s))

    if join:
        joined, _, column = join.rpartition(".")
        report.check(
            "joined with PostgreSQL",
            lambda: (
                admin.rows(
                    f"SELECT count(*) AS n FROM {table} t JOIN {joined} p ON p.{column} = t.id"
                )[0][0]["n"]
                == 4
            ),
        )
    else:
        report.add("SKIPPED", "joined with PostgreSQL", "not checked: needed before the preview ends; pass --join source.schema.table.column")

    def audited() -> tuple[bool, str]:
        asset = next(
            t["assetId"]
            for s in admin.call("GET", "data-query/catalog").json()["sources"]
            for t in s["tables"]
            if t["sqlName"] == table
        )
        path = f"audit-events?resource=asset:{asset}&capability=data.query&limit=50"
        started = time.monotonic()
        while True:
            body = admin.call("GET", path).json()
            events = body.get("items") or body.get("events") or []
            people = {e.get("actorRef") or json.dumps(e.get("actor")) for e in events}
            if len(people) >= 2 or time.monotonic() - started > 20:
                return len(people) >= 2, f"reads by {len(people)} people"
            time.sleep(2)

    report.check("both people's reads are in the audit log", audited)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--source", required=True, choices=sorted(COST))
    parser.add_argument("--table", help="its name in SQL, if more than one source has qc5_orders")
    parser.add_argument("--join", help="a PostgreSQL column holding 1 to 4, one row each")
    parser.add_argument("--yes", action="store_true", help="accept the cost")
    args = parser.parse_args()
    if not os.environ.get("WORKSPACE"):
        raise SystemExit("Set WORKSPACE to the workspace's short name (see README.md).")
    print(f"Cost: {COST[args.source]}")
    if not args.yes:
        raise SystemExit("Nothing was run. Add --yes to accept the cost.")

    admin, reader = Client("ADMIN_TOKEN"), Client("READER_TOKEN")
    found = {
        t["sqlName"]: t
        for s in admin.call("GET", "data-query/catalog").json()["sources"]
        for t in s["tables"]
        if (t["sqlName"] == args.table if args.table else t["sqlName"].endswith(".qc5_orders"))
    }
    if len(found) != 1:
        raise SystemExit(
            f"Found {len(found)} tables to check. Scan the source; if there are several, "
            f"name one with --table: {', '.join(sorted(found)) or 'none'}"
        )
    ((table, entry),) = found.items()
    if not entry["canQuery"]:
        raise SystemExit(
            f"{table} cannot be queried: {entry.get('reason') or 'no access'} "
            "For a preview, set api.cliJobs.query.previewSources (README.md)."
        )

    report = Report(args.source)
    checks(report, admin, reader, table, args.join)
    for task in (*MANUAL["all"], *MANUAL[args.source]):
        report.add("MANUAL", task)
    print(
        f"\n{report.count('PASS')} passed, {report.count('FAIL')} failed, "
        f"{report.count('SKIPPED')} skipped, {report.count('MANUAL')} for you to check by hand."
    )
    print(f"Report (no data, no tokens): {report.save()}")
    sys.exit(1 if report.count("FAIL") else 0)


if __name__ == "__main__":
    try:
        main()
    except SmokeError as error:
        sys.exit(f"Stopped: {error} (401: get new tokens; 403 or 404: check WORKSPACE and access)")
    except httpx.HTTPError as error:
        sys.exit(f"Stopped: Classifyre did not answer at API_URL ({type(error).__name__})")
