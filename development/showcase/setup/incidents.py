"""Things that go wrong in the workspace of examples.py, for real, and the incidents that open by themselves.

    development/showcase/run.sh incidents.py outage       the weather service stops: source, workflow, Data Product
    development/showcase/run.sh incidents.py password     somebody changes the password four sources sign in with
    development/showcase/run.sh incidents.py import       the nightly import of invoices loses the due dates
    development/showcase/run.sh incidents.py leak         an export with personal data appears in the accounting system
    development/showcase/run.sh incidents.py address      a web service moves, and one workflow stops alone
    development/showcase/run.sh incidents.py repair       everything back, whatever happened
    development/showcase/run.sh incidents.py list

Nothing is pretended: servers are switched off, passwords changed, rows written. Every scenario checks what
docs/investigations/automatic.mdx promises and leaves the workspace healthy. PAUSE=1 stops after the
incident is there, so somebody can look at it; `repair` ends it. Run one at a time: two failures within an hour may
share an incident, on purpose.
"""

from __future__ import annotations

import os
import subprocess
import sys
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import dataproducts as dp
import examples  # noqa: F401 — points the helpers of dataproducts.py at this workspace
import examples_products as x
from sc import DONE, SIDE, secrets, steps

ws = examples.ws
START = time.time()
RESULTS: list[tuple[bool, str]] = []
SHARED_LOGIN = ("Shop", "Finance", "Support", "Loyalty")


# ── looking ─────────────────────────────────────────────────────────────────
def say(text: str) -> None:
    print(f"[{time.time() - START:5.0f}s] {text}")


def expect(good: object, what: str, detail: object = "") -> bool:
    RESULTS.append((bool(good), what))
    say(f"{'ok  ' if good else 'FAIL'} {what}" + (f" — {detail}" if detail != "" and not good else ""))
    return bool(good)


def until(what: str, look: Callable[[], Any], limit: float = 90) -> Any:
    """The first answer that is something, or None once the time is up."""
    end = time.monotonic() + limit
    while time.monotonic() < end:
        if found := look():
            return found
        time.sleep(2)
    say(f"     waited {limit:.0f} s for {what}")
    return None


def source_id(name: str) -> str:
    return next(str(s["id"]) for s in ws.platform.get("sources") if s["name"] == name)


def workflow(name: str) -> dict[str, Any]:
    return next(w for w in ws.admin.get("workflows") if w["name"].startswith(name))


def incidents(state: str = "") -> list[dict[str, Any]]:
    found = ws.admin.get("cases?automatic=true&limit=50")["items"]
    return [ws.admin.get(f"cases/{c['id']}") for c in found if not state or c["status"] in state.split(",")]


def about(name: str, state: str = "OPEN,IN_PROGRESS") -> dict[str, Any] | None:
    return next((c for c in incidents(state) if any(s["name"].startswith(name) for s in c["affected"])), None)


def show(incident: dict[str, Any]) -> None:
    say(f"     ▸ {incident['title']} [{incident['status']}, {incident['severity']}]")
    for s in incident["affected"]:
        signals = "; ".join(f"{g['kind']} {g['details']} ×{g['occurrences']}{' over' if g['recoveredAt'] else ''}" for g in s["signals"])
        say(f"         {s['subjectType']:<12} {s['name']} · {s['state']} · {signals}")


# ── making things happen ────────────────────────────────────────────────────
def kubectl(*args: str, text: str | None = None) -> str:
    return subprocess.run(["kubectl", "-n", SIDE, *args], input=text, text=True, check=True, capture_output=True).stdout


def psql(database: str, sql: str) -> str:
    return kubectl("exec", "-i", "deploy/postgres", "--", "psql", "-q", "-At", "-U", "postgres", "-d", database, "-v", "ON_ERROR_STOP=1", text=sql).strip()


def scan(*names: str) -> dict[str, dict[str, Any]]:
    """Scans them side by side; the ended scans by name."""
    def one(name: str) -> dict[str, Any]:
        run = ws.platform.post(f"sources/{source_id(name)}/run", {"forceFullRescan": True})
        while (state := ws.platform.get(f"runners/{run['id']}"))["status"] not in DONE:
            time.sleep(2)
        return dict(state)
    with ThreadPoolExecutor(4) as pool:
        ended = dict(zip(names, pool.map(one, names), strict=True))
    for name, state in ended.items():
        say(f"     scan {name}: {state['status']}, {state.get('totalFindings')} findings"
            + (f" — {str(state['errorMessage'])[:160]}" if state.get("errorMessage") else ""))
    return ended


def every_minute(flow: dict[str, Any], on: bool) -> None:
    api = ws.as_(next(p.owner for p in x.EVERY if p.name == flow["name"]))
    now = api.get(f"workflows/{flow['id']}")
    api.call("PATCH", f"workflows/{flow['id']}", {"revision": now["revision"], "scheduleEnabled": on, "scheduleCron": "* * * * *" if on else None})


def scheduled_runs(flow: dict[str, Any], since: str, status: str) -> list[dict[str, Any]]:
    runs = ws.admin.get(f"workflows/{flow['id']}/runs")
    runs = runs if isinstance(runs, list) else runs.get("items") or runs.get("runs")
    return [r for r in runs if r["createdAt"] > since and r["status"] == status]


def now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime())


def fresh_rule(slug: str, hours: float) -> None:
    """The result this product reads may be so old, and is measured now."""
    made = next(i for i in dp.refresh(dp.find(slug))["outputPorts"][0]["inputs"] if i["sqlName"].startswith("workflow_"))
    asset = made["assetId"]
    ws.quality(asset, [{"name": "Calculated lately", "dimension": "timeliness", "type": "metadata", "metric": "freshness",
                        "operator": "mustBeLessOrEqualTo", "threshold": hours, "severity": "HIGH",
                        "businessImpact": "People plan with an answer that is out of date."}], timer=False)


def pause() -> None:
    if os.environ.get("PAUSE"):
        done()
        say("     left as it is. `repair` ends it.")
        sys.exit(0)


def done() -> None:
    bad = [what for good, what in RESULTS if not good]
    say(f"{len(RESULTS) - len(bad)} of {len(RESULTS)} checks passed" + "".join(f"\n        FAIL {b}" for b in bad))


# ── the scenarios ───────────────────────────────────────────────────────────
WEATHER, RAIN = "Weather", "workflow_06_regression_rain_and_sales"


def outage() -> None:
    """The weather service is switched off. Its source fails, then the workflow that reads it, then the Data Product."""
    flow = workflow("Workflow 06")
    kubectl("scale", "deploy/api", "--replicas=0")
    kubectl("wait", "--for=delete", "pod", "-l", "app.kubernetes.io/name=api", "--timeout=60s")
    since = now()
    every_minute(flow, True)  # fails beside the scans, so the whole thing takes three minutes
    scan(WEATHER)
    scan(WEATHER)
    expect(not about(WEATHER), "two failures in a row open nothing")
    scan(WEATHER)
    found = until("an incident about Weather", lambda: about(WEATHER))
    if expect(found, "the third failure opens an incident"):
        lead = next(s for s in found["affected"] if s["name"] == WEATHER)["signals"][0]
        expect(lead["details"].get("reason") == "unreachable", "it says why: the service cannot be reached", lead["details"])
        expect(lead["occurrences"] == 3, "it counts three failures", lead["occurrences"])
        expect(lead["firstSeenAt"] < found["createdAt"], "since when is the first failure, not the third", lead["firstSeenAt"])
    until("three failed runs", lambda: len(scheduled_runs(flow, since, "ERROR")) >= 3, 300)
    every_minute(flow, False)
    joined = until("the workflow on it", lambda: (i := about(WEATHER)) and any(s["subjectType"] == "workflow" for s in i["affected"]) and i, 40)
    expect(joined, "the workflow joins the same incident", [c["title"] for c in incidents("OPEN")])
    fresh_rule(RAIN, 0.02)
    joined = until("the Data Product on it", lambda: (i := about(WEATHER)) and any(s["subjectType"] == "data_product" for s in i["affected"]) and i, 60)
    expect(joined, "the Data Product joins the same incident", dp.state(dp.find(RAIN)))
    expect(len(incidents("OPEN")) == 1, "one cause, one incident", [c["title"] for c in incidents("OPEN")])
    show(about(WEATHER) or {"title": "nothing", "status": "", "severity": "", "affected": []})
    pause()
    kubectl("scale", "deploy/api", "--replicas=1")
    kubectl("rollout", "status", "deploy/api", "--timeout=90s")
    scan(WEATHER)
    expect(about(WEATHER), "it stays open while the workflow still fails")
    examples._run(next(p for p in x.EVERY if p.slug == RAIN), flow)
    fresh_rule(RAIN, 24 * 8)
    over = until("the end", lambda: about(WEATHER, "CLOSED"))
    if expect(over, "it resolves itself when all three work again", about(WEATHER) and [(s["name"], s["state"]) for s in about(WEATHER)["affected"]]):
        show(over)


def password() -> None:
    """The database team changes the password of the login that four sources share, and tells nobody."""
    psql("postgres", "ALTER ROLE classifyre_reader PASSWORD 'changed-on-friday-evening'")
    try:
        for _ in range(3):
            scan(*SHARED_LOGIN)
        found = until("one incident about four sources", lambda: (i := about("Shop")) and len(i["affected"]) >= 4 and i, 60)
        expect(found, "four sources with one cause share one incident", [(c["title"], len(c["affected"])) for c in incidents("OPEN")])
        for s in (about("Shop") or {"affected": []})["affected"]:
            expect(s["signals"][0]["details"].get("reason") == "sign_in", f"{s['name']}: it says the sign-in failed", s["signals"][0]["details"])
        for c in incidents("OPEN"):
            show(c)
        pause()
    finally:
        if not os.environ.get("PAUSE"):
            _password_back()
    scan(*SHARED_LOGIN)
    expect(until("the end", lambda: about("Shop", "CLOSED")), "it resolves itself when all four work again")


def _password_back() -> None:
    psql("postgres", f"ALTER ROLE classifyre_reader PASSWORD '{secrets()['postgresReader']}'")


def _measure(table: str) -> None:
    ws.admin.post(f"assets/{ws.asset(table)}/quality/run")


def import_() -> None:
    """The nightly import loses the due dates of 60 invoices. No scan and no run fails, only the rule on the table."""
    # The dates wait in a schema the login of the source cannot see.
    psql("dp_finance", "CREATE SCHEMA IF NOT EXISTS put_back; "
         "CREATE TABLE put_back.due AS SELECT invoice_id, due_date FROM ledger.invoices ORDER BY invoice_date DESC, invoice_id LIMIT 60; "
         "UPDATE ledger.invoices i SET due_date = NULL FROM put_back.due d WHERE d.invoice_id = i.invoice_id")
    _measure(f"{x.LEDGER}.invoices")
    found = until("an incident about the finance products", lambda: next(iter(incidents("OPEN")), None))
    if expect(found, "an incident opens at once, without waiting for three failures"):
        count = 0
        while (now_listed := sum(len(c["affected"]) for c in incidents("OPEN"))) > count:  # they join one after the other
            count = now_listed
            time.sleep(12)
        # Workflow 03 is unhealthy on purpose, since long before.
        broken = [p for p in x.EVERY if (state := dp.find(p.slug)) and state["healthStatus"] == "degraded" and not p.slug.startswith("workflow_03")]
        opened = incidents("OPEN")
        listed = {s["name"] for c in opened for s in c["affected"]}
        expect(len(opened) == 1, "one bad batch, one incident", [(c["title"], len(c["affected"])) for c in opened])
        expect(all(p.name in listed for p in broken), f"all {len(broken)} unhealthy Data Products are listed", [p.slug for p in broken if p.name not in listed])
        expect(any(c.get("evidence") for c in opened), "the table with the failing rule is evidence, so the cause is on the board")
        for c in opened:
            show(c)
    pause()
    _due_dates()
    _measure(f"{x.LEDGER}.invoices")
    expect(until("the end", lambda: not incidents("OPEN"), 120), "it resolves itself when the rows are right again", [c["title"] for c in incidents("OPEN")])


def _due_dates() -> None:
    if psql("dp_finance", "SELECT to_regclass('put_back.due')"):
        psql("dp_finance", "UPDATE ledger.invoices i SET due_date = d.due_date FROM put_back.due d WHERE d.invoice_id = i.invoice_id; DROP SCHEMA put_back CASCADE")


def leak() -> None:
    """Somebody exports customers into the accounting database "for a moment". The next scan finds hundreds of people."""
    before = scan("Finance")["Finance"]["totalFindings"]
    names = ("Anna Hofer", "Lukas Gruber", "Maria Berger", "Jonas Huber", "Sophie Wagner", "Paul Steiner", "Laura Moser", "Felix Bauer")
    rows = ", ".join(f"({n}, '{names[n % 8]}', '{names[n % 8].lower().replace(' ', '.')}{n}@example.com', '+43 664 {1000000 + n * 7919 % 8999999}')" for n in range(4000))
    psql("dp_finance", "CREATE TABLE IF NOT EXISTS ledger.customers_export_tmp (id int, full_name text, email text, phone text); "
         f"TRUNCATE ledger.customers_export_tmp; INSERT INTO ledger.customers_export_tmp VALUES {rows}; "
         "GRANT SELECT ON ledger.customers_export_tmp TO classifyre_reader")
    after = scan("Finance")["Finance"]["totalFindings"]
    say(f"     findings: {before} before, {after} after")
    found = until("an incident about the rise", lambda: about("Finance"), 60)
    if expect(found, "a sudden rise opens an incident at once"):
        found = until("the evidence", lambda: (i := about("Finance")) and i.get("evidence") and i, 30) or found
        expect(found.get("evidence"), "the new findings come along as evidence")
        show(found)
    pause()
    _no_export()
    scan("Finance")
    time.sleep(6)
    still = about("Finance")
    if expect(still, "it waits for a person, also when the rows are gone"):
        expect(still["affected"][0]["signals"][0]["occurrences"] == 1, "cleaning up is not a second rise", still["affected"][0]["signals"])
        ws.admin.post(f"cases/{still['id']}/close", {"conclusion": "Somebody copied the customers into accounting to check addresses. The table is deleted, nobody else had read it."})
        expect(about("Finance", "CLOSED"), "and a person resolves it")


def _no_export() -> None:
    psql("dp_finance", "DROP TABLE IF EXISTS ledger.customers_export_tmp")


def address() -> None:
    """The service with the exchange rates moves. Only one workflow notices."""
    flow = workflow("Workflow 05")
    _rates("https://rates.example.com/v1")
    since = now()
    every_minute(flow, True)
    until("three failed runs", lambda: len(scheduled_runs(flow, since, "ERROR")) >= 3, 300)
    every_minute(flow, False)
    found = until("an incident about it", lambda: about("Workflow 05"), 40)
    if expect(found, "three scheduled runs in a row open an incident"):
        expect(len(found["affected"]) == 1, "of its own, whatever else is open", [s["name"] for s in found["affected"]])
        show(found)
    pause()
    _rates()
    examples._run(next(p for p in x.EVERY if p.slug.startswith("workflow_05")), flow)
    expect(until("the end", lambda: about("Workflow 05", "CLOSED")), "one good run resolves it")


def _rates(url: str = "https://api.frankfurter.dev/v1") -> None:
    api, flow = ws.as_(x.JAKOB), workflow("Workflow 05")
    state = api.get(f"workflows/{flow['id']}")
    if state["variables"].get("rates_url") != url:
        api.call("PATCH", f"workflows/{flow['id']}", {"revision": state["revision"], "variables": {"rates_url": url}, "note": "The service has a new address"})


def repair() -> None:
    kubectl("scale", "deploy/api", "--replicas=1")
    _password_back()
    _due_dates()
    _no_export()
    _rates()
    for name in ("Workflow 05", "Workflow 06"):
        every_minute(workflow(name), False)


def list_() -> None:
    for incident in incidents():
        show(incident)


if __name__ == "__main__":
    try:
        steps({**globals(), "list": list_, "import": import_}, ["list"])
    finally:
        if RESULTS:
            done()
