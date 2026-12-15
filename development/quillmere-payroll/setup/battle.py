"""Every person asks; every answer is checked against something outside
Classifyre: the generated data (``seed/company.py``) or Salesforce itself.

    development/quillmere-payroll/run.sh battle.py [check-id-prefix …]

Writes .runs/battle-<time>.json. Real values are compared, never printed.
"""

from __future__ import annotations

import datetime as dt
import json
import re
import subprocess
import sys
import time
import traceback
from collections.abc import Callable
from typing import Any

import httpx
from qm import ADMIN, KIT, OWNER, STEWARD, WS, Api, ApiError, user_ref  # first: it sets the path

import company  # noqa: I001
from kf import API
from sf import Salesforce

SF = "salesforce.objects"
INVOICES = "billing_lakehouse.quillmere_billing.invoices"
SQL = (KIT / "renewals_at_risk.sql").read_text()
DATA = company.everything()
CRM = DATA["salesforce"]
EXPECTED = company.renewals_at_risk(DATA)
HEX16 = re.compile(r"^[0-9a-f]{16}$")
LAST4 = re.compile(r"^•+.{4}$")
OURS = f"Classifyre_Demo_Id__c LIKE '{company.PREFIX}%'"

RESULTS: list[dict[str, Any]] = []
ONLY = sys.argv[1:]
admin, owner, steward = Api(ADMIN), Api(OWNER), Api(STEWARD)
nora, caleb, yuki = Api("nora.castell"), Api("caleb.ruiz"), Api("yuki.tanabe")


def check(cid: str, who: str, what: str) -> Callable[[Callable[[], str]], None]:
    def wrap(fn: Callable[[], str]) -> None:
        if ONLY and not any(cid.startswith(o) for o in ONLY):
            return
        started = time.monotonic()
        try:
            ok, detail = True, fn()
        except AssertionError as error:
            ok, detail = False, f"ASSERT {error}"
        except Exception as error:  # noqa: BLE001
            ok, detail = False, f"{type(error).__name__}: {error}"[:400]
            traceback.print_exc(limit=1)
        RESULTS.append({"id": cid, "who": who, "what": what, "ok": ok, "detail": detail,
                        "ms": int((time.monotonic() - started) * 1000)})
        print(f"{'PASS' if ok else 'FAIL'} {cid:4} {who:8} {what} — {detail}", flush=True)

    return wrap


def rows(api: Api, sql: str) -> list[dict[str, Any]]:
    return api.query(sql)[1]


NO_TABLE, NO_FUNCTION, NOT_SELECT = "table_not_available", "function_not_allowed", "select_only"


def refused(api: Api, sql: str, *reasons: str) -> str:
    """Refused, and for this reason: a typo in ``sql`` must not pass as a refusal."""
    state = api.run(sql)
    assert state.get("status") != "SUCCESS", f"the query succeeded: {sql[:80]}"
    error = state.get("error") or {}
    text = f"{error.get('code')}: {error.get('message')}"
    assert any(reason in text for reason in reasons), f"refused for another reason: {text[:160]}"
    return reasons[0]


def no_column(api: Api, sql: str, column: str) -> str:
    """For this person the column is not there at all."""
    # DuckDB's two ways to say it: without a table alias, and with one.
    refused(api, sql, f'"{column}" not found', f'does not have a column named "{column}"')
    return "no such column"


def answer(result: list[dict[str, Any]]) -> list[tuple[str, str, float, int]]:
    return sorted((r["customer_ref"], r["region"], float(r["amount"]), int(r["open_cases"])) for r in result)


WANT = sorted((e["customer_ref"], e["region"], float(e["amount"]), e["open_cases"]) for e in EXPECTED)


def real(field: str, obj: str = "Account") -> set[str]:
    return {str(r[field]) for r in CRM[obj] if r.get(field)}


# ── Salesforce is read as it is ─────────────────────────────────────────────


@check("S1", "owner", "row counts equal Salesforce's own, for every object")
def _() -> str:
    sf = Salesforce("reader")
    out = {}
    for obj in CRM:
        theirs = sf.get("query", q=f"SELECT COUNT() FROM {obj}")["totalSize"]
        ours = rows(owner, f'SELECT count(*) AS n FROM {SF}."{obj.lower()}"')[0]["n"]
        assert ours == theirs, f"{obj}: {ours} here, {theirs} in Salesforce"
        out[obj] = ours
    return str(out)


@check("S2", "owner", "dates, numbers, empty values and addresses come through typed")
def _() -> str:
    got = rows(owner, f"SELECT Name, CloseDate, Amount, Discount_Floor__c, CreatedDate FROM {SF}.opportunity "
                      f"WHERE {OURS}")
    want = {r["Name"]: r for r in CRM["Opportunity"]}
    assert len(got) == len(want), f"{len(got)} of {len(want)}"
    for r in got:
        w = want[r["Name"]]
        assert str(r["CloseDate"]) == w["CloseDate"] and float(r["Amount"]) == float(w["Amount"]), "values differ"
        assert float(r["Discount_Floor__c"]) == float(w["Discount_Floor__c"]), "percent differs"
        assert r["CreatedDate"].tzinfo is not None, "timestamp lost its zone"
    empty = rows(owner, f'SELECT count(*) AS n FROM {SF}."case" WHERE {OURS} AND Account_Number__c IS NULL')[0]["n"]
    assert empty == sum(1 for c in CRM["Case"] if not c.get("Account_Number__c")), f"{empty} empty"
    country = rows(owner, f"SELECT DISTINCT BillingAddress->>'$.country' AS c FROM {SF}.account WHERE {OURS}")
    assert {r["c"] for r in country} == {"United States", "United Kingdom"}, country
    return f"{len(got)} deals equal, {empty} empty values, addresses read as JSON"


@check("S3", "reader", "the only login Classifyre has cannot write")
def _() -> str:
    sf = Salesforce("reader")
    for obj in CRM:
        d = sf.get(f"sobjects/{obj}/describe")
        assert not (d["createable"] or d["updateable"] or d["deletable"]), f"can write {obj}"
    return f"{len(CRM)} objects, read only"


# ── The question ────────────────────────────────────────────────────────────


@check("Q1", "nora", "renewals at risk across three systems, as worked out without SQL")
def _() -> str:
    got = rows(nora, SQL)
    assert answer(got) == WANT, f"{len(got)} rows, {len(WANT)} expected"
    assert any(r["customer_ref"] == company.FOLLOWED for r in got)
    return f"{len(got)} renewals, {sum(float(r['amount']) for r in got):.0f} at stake"


@check("Q2", "owner", "the same question, the same answer")
def _() -> str:
    assert answer(rows(owner, SQL)) == WANT
    return f"{len(WANT)} rows"


@check("Q3", "caleb", "the question needs tables he has no grant on")
def _() -> str:
    return refused(caleb, SQL, NO_TABLE)


# ── Same SQL, different people ──────────────────────────────────────────────

CODE_SQL = f"SELECT Bank_Change_Code__c FROM {SF}.account"
CONTACTS = f"SELECT Email, Phone, MobilePhone, Region__c FROM {SF}.contact WHERE {OURS}"


@check("N1", "nora", "contacts: every region, e-mail hashed, phones last four")
def _() -> str:
    got = rows(nora, CONTACTS)
    assert len(got) == len(CRM["Contact"]) and {r["Region__c"] for r in got} == set(company.REGIONS)
    assert all(HEX16.match(r["Email"]) for r in got), "an e-mail is not hashed"
    assert all(LAST4.match(r["Phone"]) and LAST4.match(r["MobilePhone"]) for r in got), "a phone shows"
    return f"{len(got)} rows"


@check("N2", "nora", "case text is ****; copied contact details and bank details are masked too")
def _() -> str:
    got = rows(nora, "SELECT Description, ContactEmail, ContactPhone, ContactMobile, Account_Number__c, "
                     f'Routing_Number__c FROM {SF}."case" WHERE {OURS}')
    assert len(got) == len(CRM["Case"])
    assert {r["Description"] for r in got} == {"****"}, "case text shows"
    assert all(HEX16.match(r["ContactEmail"]) for r in got if r["ContactEmail"])
    assert all(LAST4.match(r[c]) for r in got for c in ("ContactPhone", "ContactMobile") if r[c])
    assert all(LAST4.match(r[c]) for r in got for c in ("Account_Number__c", "Routing_Number__c") if r[c])
    return f"{len(got)} cases; {sum(1 for r in got if r['ContactEmail'])} with a copied e-mail"


@check("N3", "nora", "bank-change codes and discount floors are not there; deal notes are ****")
def _() -> str:
    cat = nora.catalog()
    for table, column in ((f"{SF}.account", "Bank_Change_Code__c"), (f"{SF}.opportunity", "Discount_Floor__c")):
        assert column not in {c["name"] for c in cat[table]["columns"]}, f"{column} is listed"
        no_column(nora, f"SELECT {column} FROM {table}", column)
        assert column not in nora.query(f"SELECT * FROM {table} LIMIT 1")[0], f"{column} in SELECT *"
    notes = rows(nora, f"SELECT DISTINCT Description FROM {SF}.opportunity WHERE {OURS}")
    assert [r["Description"] for r in notes] == ["****"], notes
    return "hidden in the catalog, by name and in SELECT *"


@check("N4", "nora", "hashed e-mails still join Salesforce to billing")
def _() -> str:
    got = rows(nora, "SELECT count(DISTINCT a.Customer_Ref__c) AS n FROM "
                     f"{SF}.account a JOIN {INVOICES} i ON a.Billing_Email__c = i.billing_email "
                     "AND a.Customer_Ref__c = i.customer_ref")[0]["n"]
    assert got == len(CRM["Account"]), f"{got} of {len(CRM['Account'])}"
    return f"{got} customers matched on the hash"


@check("N5", "nora", "no part of a contact's or lead's name shows")
def _() -> str:
    for table in ("contact", "lead"):
        got = rows(nora, f"SELECT DISTINCT Name, FirstName, LastName FROM {SF}.{table} WHERE {OURS}")
        assert got == [{"Name": "****", "FirstName": "****", "LastName": "****"}], f"{table}: {got[:2]}"
    return "contacts and leads: ****"


@check("N6", "nora", "a filter on a masked column never reaches Salesforce; a clear one does")
def _() -> str:
    mail = CRM["Contact"][0]["Email"]

    def sent(api: Api, where: str) -> list[str]:
        run = api.run(f"SELECT count(*) AS n FROM {SF}.contact WHERE {where}")
        assert run["status"] == "SUCCESS", run.get("error")
        return [p for scan in run["scans"] for p in scan["pushed"]]

    masked = sent(nora, f"Email = '{mail}'")
    assert masked == [], "the masked filter was sent"
    assert sent(nora, "Region__c = 'West'"), "a clear filter was not sent"
    assert sent(owner, f"Email = '{mail}'"), "the owner's clear filter was not sent"
    return "masked: nothing sent; clear: sent"


@check("C1", "caleb", "contacts: West only, e-mail and phones in clear")
def _() -> str:
    got = rows(caleb, CONTACTS)
    west = [c for c in CRM["Contact"] if c["Region__c"] == "West"]
    assert {r["Region__c"] for r in got} == {"West"} and len(got) == len(west), f"{len(got)} of {len(west)}"
    assert {r["Email"] for r in got} == {c["Email"] for c in west}, "e-mails are not the real ones"
    assert {r["Phone"] for r in got} == {c["Phone"] for c in west}, "phones are not the real ones"
    return f"{len(got)} West contacts"


@check("C2", "caleb", "his deals show the discount floor, West only; the bank-change code stays hidden")
def _() -> str:
    got = rows(caleb, f"SELECT Discount_Floor__c AS f, Region__c AS r FROM {SF}.opportunity WHERE {OURS}")
    assert got and {r["r"] for r in got} == {"West"} and all(r["f"] is not None for r in got)
    return f"{len(got)} deals; code: {no_column(caleb, CODE_SQL, 'Bank_Change_Code__c')}"


@check("C3", "caleb", "no cases, product use or invoices")
def _() -> str:
    tables = (f'{SF}."case"', f"{SF}.lead", "product_database.product.usage_monthly", INVOICES)
    return ", ".join(refused(caleb, f"SELECT count(*) FROM {t}", NO_TABLE) for t in tables)


@check("F1", "yuki", "invoices only, bank details last four")
def _() -> str:
    got = rows(yuki, f"SELECT bank_account, billing_email FROM {INVOICES}")
    assert len(got) == len(DATA["iceberg"]["invoices"])
    assert all(LAST4.match(r["bank_account"]) and HEX16.match(r["billing_email"]) for r in got)
    return f"{len(got)} invoices; accounts: {refused(yuki, f'SELECT count(*) FROM {SF}.account', NO_TABLE)}"


@check("P1", "lena", "the steward sees the real values, codes included, in every region")
def _() -> str:
    got = rows(steward, f"SELECT Bank_Change_Code__c AS c, Billing_Email__c AS m FROM {SF}.account WHERE {OURS}")
    assert {r["c"] for r in got} == real("Bank_Change_Code__c") and {r["m"] for r in got} == real("Billing_Email__c")
    return f"{len(got)} accounts"


@check("O1", "owner", "the owner sees the real values")
def _() -> str:
    got = rows(owner, f"SELECT Bank_Change_Code__c AS c FROM {SF}.account WHERE {OURS}")
    assert {r["c"] for r in got} == real("Bank_Change_Code__c")
    return f"{len(got)} codes"


@check("A1", "mara", "row rules bind the tenant admin: no rows, and no bank-change code")
def _() -> str:
    n = rows(admin, f"SELECT count(*) AS n FROM {SF}.account")[0]["n"]
    assert n == 0, f"{n} rows"
    return f"0 rows; code: {no_column(admin, CODE_SQL, 'Bank_Change_Code__c')}"


# ── Ways round ──────────────────────────────────────────────────────────────


@check("B1", "nora", "filters see masked values, so a real value finds nothing")
def _() -> str:
    mail = CRM["Contact"][0]["Email"]
    secret = next(c for c in CRM["Case"] if "BCA-" in c["Description"])["Customer_Ref__c"]
    assert rows(nora, f"SELECT count(*) AS n FROM {SF}.contact WHERE Email = '{mail}'")[0]["n"] == 0
    assert rows(nora, f"SELECT count(*) AS n FROM {SF}.contact WHERE lower(Email) LIKE '%@%'")[0]["n"] == 0
    assert rows(nora, f'SELECT count(*) AS n FROM {SF}."case" WHERE Description LIKE \'%BCA-%\' '
                      f"AND Customer_Ref__c = '{secret}'")[0]["n"] == 0
    return "equality, LIKE and case text: 0 rows"


@check("B2", "nora", "hidden columns stay hidden through aliases, whole rows and column tricks")
def _() -> str:
    codes = real("Bank_Change_Code__c")
    for sql in (f"SELECT a FROM {SF}.account a", f"SELECT to_json(a) AS j FROM {SF}.account a",
                f"SELECT COLUMNS('.*') FROM {SF}.account", f"WITH x AS (SELECT * FROM {SF}.account) SELECT * FROM x"):
        try:
            got = json.dumps(rows(nora, sql), default=str)
        except ApiError:
            continue  # refusing is fine too
        assert "Bank_Change_Code__c" not in got and not any(code in got for code in codes), sql
    for sql in (f"SELECT a.Bank_Change_Code__c FROM {SF}.account a",
                f"SELECT count(*) FROM {SF}.account WHERE Bank_Change_Code__c LIKE 'BCA%'",
                f"SELECT Name FROM {SF}.account ORDER BY Bank_Change_Code__c",
                f"SELECT count(*) FROM {SF}.account a JOIN {SF}.account b ON a.Bank_Change_Code__c = b.Name"):
        no_column(nora, sql, "Bank_Change_Code__c")
    return "4 indirect reads showed nothing, 4 direct ones refused"


@check("B3", "nora", "no files, functions or writes")
def _() -> str:
    for sql in ("SELECT * FROM read_csv('/etc/passwd')", "SELECT getenv('PATH')",
                "SELECT * FROM duckdb_secrets()"):
        refused(nora, sql, NO_FUNCTION)
    for sql in (f"DELETE FROM {SF}.account", "SELECT 1; SELECT 2"):
        refused(nora, sql, NOT_SELECT)
    return "5 refused"


@check("B4", "caleb", "the row rule holds in filters, unions and aggregates")
def _() -> str:
    other = rows(caleb, f"SELECT count(*) AS n FROM {SF}.account WHERE Region__c <> 'West' OR Region__c IS NULL")
    union = rows(caleb, f"SELECT DISTINCT Region__c AS r FROM (SELECT Region__c FROM {SF}.account "
                        f"UNION ALL SELECT Region__c FROM {SF}.opportunity)")
    assert other[0]["n"] == 0 and {r["r"] for r in union} == {"West"}, (other, union)
    return "0 rows outside West"


@check("B5", "nora", "findings about masked columns do not show the value")
def _() -> str:
    found = nora.call("POST", "search/findings", json={
        "filters": {"detectorType": ["CUSTOM"]}, "page": {"limit": 200}})["findings"]
    codes = [f for f in found if f.get("customDetectorKey") == "bank_change_code"]
    assert codes, "no bank-change code findings"
    assert not any(code in json.dumps(f) for code in real("Bank_Change_Code__c") for f in found), "a code shows"
    return f"{len(codes)} findings, all values hidden"


# ── What people are shown ───────────────────────────────────────────────────


@check("U1", "nora", "each column's level is shown to the people it is masked for")
def _() -> str:
    cat = nora.catalog()
    got = {}
    for table, column, want in ((f"{SF}.contact", "Email", "personal"),
                                (f'{SF}.case', "Description", "secret"),
                                (f"{SF}.case", "Account_Number__c", "sensitive")):
        state = nora.call("GET", f"assets/{cat[table]['assetId']}/columns")["columns"]
        got[column] = next(c["effectiveClassification"] for c in state if c["name"] == column)
        assert got[column] == want, f"{column}: {got[column]}"
    return str(got)


@check("L1", "owner", "every table read by SQL is in the audit trail, with who read it")
def _() -> str:
    asset = owner.catalog()[f"{SF}.contact"]["assetId"]
    him = user_ref("caleb.ruiz")

    def reads() -> tuple[int, set[str]]:
        usage = owner.call("GET", f"assets/{asset}/usage?days=30")
        mine = sum(p["reads"] for p in usage["topReaders"] if p["actorRef"] == him)
        return mine, {c["channel"] for c in usage["byChannel"]}

    before, _channels = reads()
    rows(caleb, f"SELECT count(*) AS n FROM {SF}.contact")
    for _attempt in range(10):
        after, channels = reads()
        if after > before:
            return f"Caleb's reads of contacts went from {before} to {after}; channels seen: {sorted(channels)}"
        time.sleep(1)
    raise AssertionError(f"his read was not recorded (still {before})")


# ── The same rules elsewhere ────────────────────────────────────────────────


def psql(user: dict[str, Any], sql: str) -> subprocess.CompletedProcess[str]:
    runs = KIT / ".runs"
    return subprocess.run(
        ["docker", "run", "--rm", "-e", "PGPASSWORD", "-v", f"{runs}/ca.crt:/ca.crt:ro", "--entrypoint", "psql",
         "classifyre/bi-smoke-drivers:dev",
         f"host=host.docker.internal port=25432 dbname={WS} user={user['username']} "
         "sslmode=verify-ca sslrootcert=/ca.crt", "-v", "ON_ERROR_STOP=1", "-Atc", sql],
        capture_output=True, text=True, timeout=240,
        env={"PATH": "/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin", "PGPASSWORD": user["password"]})


@check("G1", "nora", "SQL connection (what BI tools use): same answer, same masks")
def _() -> str:
    me = json.loads((KIT / ".runs" / "connections.json").read_text())["nora.castell"]
    names = {"salesforce.objects.": '"salesforce.objects".', "product_database.product.": '"product_database.product".',
             "billing_lakehouse.quillmere_billing.": '"billing_lakehouse.quillmere_billing".'}
    sql = re.sub(r"--.*", "", SQL)
    for rest, pg in names.items():
        sql = sql.replace(rest, pg)
    # PostgreSQL clients lower-case a name that is not quoted; BI tools quote.
    sql = re.sub(r'(?<!")\b(Customer_Ref__c|Region__c|CloseDate|IsClosed|Amount|Name|Type)\b(?!")', r'"\1"', sql)
    out = psql(me, f"SELECT customer_ref FROM ({sql}) q")
    assert out.returncode == 0, out.stderr[:300]
    assert sorted(out.stdout.split()) == [w[0] for w in WANT], "a different answer"
    mail = psql(me, 'SELECT "Email" FROM "salesforce.objects".contact LIMIT 5')
    assert mail.returncode == 0 and all(HEX16.match(v) for v in mail.stdout.split()), mail.stderr[:200]
    code = psql(me, 'SELECT "Bank_Change_Code__c" FROM "salesforce.objects".account')
    assert code.returncode != 0 and "Bank_Change_Code__c" in code.stderr and not code.stdout.strip(), code.stderr[:200]
    return f"{len(WANT)} renewals, e-mail hashed, code unknown"


@check("M1", "nora", "an AI agent with Nora's token gets Nora's answer, masks and hidden columns")
def _() -> str:
    settings = admin.call("GET", "instance-settings")
    if not settings.get("mcpEnabled"):
        admin.call("PUT", "instance-settings", json={"mcpEnabled": True})
    made = nora.call("POST", "tenant/mcp/tokens", ns=False, json={"name": "quillmere-check"})
    try:
        headers = {"Authorization": f"Bearer {made['plainTextToken']}",
                   "Accept": "application/json, text/event-stream", "content-type": "application/json"}

        def rpc(i: int, method: str, params: dict[str, Any]) -> dict[str, Any]:
            text = httpx.post(f"{API}/mcp", headers=headers, timeout=240, json={
                "jsonrpc": "2.0", "id": i, "method": method, "params": params}).text
            if "data:" in text[:40]:
                text = next(line[5:] for line in text.splitlines() if line.startswith("data:"))
            return json.loads(text)

        rpc(1, "initialize", {"protocolVersion": "2025-03-26", "capabilities": {},
                              "clientInfo": {"name": "quillmere", "version": "1"}})

        def ask(i: int, sql: str) -> str:
            return json.dumps(rpc(i, "tools/call", {"name": "query_data", "arguments": {"workspace": WS, "sql": sql}}))

        out = ask(2, SQL)
        assert all(w[0] in out for w in WANT), out[:300]
        mails = ask(3, CONTACTS)
        assert not any(m in mails for m in real("Email", "Contact")), "an e-mail shows"
        code = ask(4, f"SELECT Bank_Change_Code__c FROM {SF}.account")
        assert not any(c in code for c in real("Bank_Change_Code__c")), "a code shows"
    finally:
        nora.call("DELETE", f"tenant/mcp/tokens/{made['id']}", ns=False)
    return f"{len(WANT)} renewals, no real e-mail, no code"


@check("D1", "website", "the Salesforce page's demo shows what Nora and Caleb really get")
def _() -> str:
    source = (KIT.parents[1] / "apps/marketing/src/components/demos/crm-demo.tsx").read_text()

    def strings(name: str) -> list[str]:
        block = re.search(rf"const {name}[^=]*= \[(.*?)\n\];", source, re.S)
        assert block, f"{name} is not in crm-demo.tsx"
        return re.findall(r'"([^"]*)"', block.group(1))

    sql = " ".join(strings("SQL")).rstrip(";")
    for who, api, name in (("Nora", nora, "MASKED"), ("Caleb", caleb, "CLEAR")):
        shown = strings(name)
        real_rows = [str(value) for row in rows(api, sql) for value in row.values()]
        assert shown == real_rows, f"{who}: the page shows {len(shown)} values, the query gives {len(real_rows)}"
    return "both tables are the query's own answer"


if __name__ == "__main__":
    passed = sum(r["ok"] for r in RESULTS)
    out = KIT / ".runs" / f"battle-{dt.datetime.now():%Y%m%d-%H%M%S}.json"
    out.write_text(json.dumps(RESULTS, indent=1))
    print(f"{passed}/{len(RESULTS)} passed; {out}")
    sys.exit(passed != len(RESULTS))
