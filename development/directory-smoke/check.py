"""Live checks on the dev stack (skaffold dev), with real sign-ins and real TLS:

* access after someone is removed, disabled or deleted in their company
  directory: SQL, MCP and the app;
* scans and queries of a PostgreSQL whose certificate a private CA signed, as
  CloudNativePG's is.

    cd apps/cli && uv run --no-project --with httpx --with 'psycopg[binary]' \
      python ../../development/directory-smoke/check.py [tls|leavers]

The directory, its people and the database are removed at the end (`KEEP=1`
keeps them); the tenant and its workspace, both named trust-smoke, stay for the
next run. "After the limit" (30 days unless changed) is made by moving the recorded sign-in back.

After changing apps/cli/src/query, restart the query worker first:
kubectl -n classifyre-dev rollout restart deploy/classifyre-query-worker
"""

from __future__ import annotations

import contextlib
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

import httpx
import psycopg
from directory import GROUP, NAME, NS, OTHER, PASSWORD, PEOPLE, REALM, Admin, Browser, claims, down
from directory import kubectl, up

API = "http://127.0.0.1:8811"
DB = "trust-smoke-pg"
DB_PASSWORD = "trust-smoke-local"
HOST = f"{DB}.{NS}.svc"
OTHER_HOST = f"{DB}-other.{NS}.svc"  # the same server under a name not on its certificate
RESULTS: list[bool] = []


def check(name: str, ok: bool, detail: object = "") -> None:
    RESULTS.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f"  ({str(detail)[-260:]})" if detail else ""))


# ── The stack ────────────────────────────────────────────────────────────


def request(token: str, method: str, path: str, body: Any = None, ns: bool = True) -> httpx.Response:
    url = f"{API}/{NAME}/{path}" if ns else f"{API}/{path}"
    headers = {"Authorization": f"Bearer {token}"}
    for attempt in range(10):
        try:
            return httpx.request(method, url, headers=headers, json=body, timeout=120)
        except httpx.TransportError:  # the port-forward dropped
            if attempt == 9:
                raise
            time.sleep(3)
    raise AssertionError


def call(token: str, method: str, path: str, body: Any = None, ns: bool = True) -> Any:
    reply = request(token, method, path, body, ns)
    if reply.status_code >= 400:
        raise RuntimeError(f"{method} {path}: {reply.status_code} {reply.text[:500]}")
    return reply.json() if reply.content else None


def admin() -> str:
    tokens = Browser("trust.admin").token(
        grant_type="password",
        username="trust.admin",
        password=PASSWORD,
        scope=f"openid organization:{NAME}",
    )
    return str(tokens["access_token"])


def control(sql: str) -> str:
    command = 'psql -U "$POSTGRES_USER" -d classifyre_control -v ON_ERROR_STOP=1 -At'
    return kubectl("exec", "-i", "deploy/classifyre-postgres", "--", "sh", "-c", command, stdin=sql)


def workspace() -> None:
    found = call(admin(), "GET", "namespaces", ns=False)
    if not any(item["slug"] == NAME for item in found):
        groups = call(admin(), "GET", "namespaces/owning-groups", ns=False)
        owner = next(group["id"] for group in groups if group["path"] == "/admins")
        body = {"name": "Trust smoke", "slug": NAME, "ownerGroupId": owner}
        call(admin(), "POST", "namespaces", body, ns=False)
    for _ in range(60):
        if request(admin(), "GET", "sources").status_code == 200:
            return
        time.sleep(3)
    raise RuntimeError("the workspace did not start")


# ── PostgreSQL with a private CA ─────────────────────────────────────────


def certificates(folder: Path) -> tuple[str, str]:
    """The CA that signed the server's certificate, and an unrelated one."""

    def openssl(*args: str) -> None:
        subprocess.run(["openssl", *args], cwd=folder, check=True, capture_output=True)

    curve = ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes"]
    (folder / "ca.cnf").write_text(
        "[req]\ndistinguished_name=dn\n[dn]\n[ca]\n"
        "basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n"
    )
    for name in ("ca", "wrong"):
        openssl(
            *["req", "-x509", *curve, "-days", "2", "-subj", f"/CN=Trust smoke {name}"],
            *["-config", "ca.cnf", "-extensions", "ca"],
            *["-keyout", f"{name}.key", "-out", f"{name}.crt"],
        )
    openssl("req", "-new", *curve, "-subj", f"/CN={HOST}", "-config", "ca.cnf",
            "-keyout", "tls.key", "-out", "tls.csr")
    (folder / "san.cnf").write_text(f"subjectAltName=DNS:{HOST}\n")
    openssl("x509", "-req", "-in", "tls.csr", "-CA", "ca.crt", "-CAkey", "ca.key",
            "-CAcreateserial", "-days", "2", "-extfile", "san.cnf", "-out", "tls.crt")
    return (folder / "ca.crt").read_text(), (folder / "wrong.crt").read_text()


def database() -> tuple[str, str]:
    remove_database()
    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        ca, wrong = certificates(folder)
        tls = {name: (folder / name).read_text() for name in ("tls.crt", "tls.key")}
    labels = {"app": DB}
    seed = (
        "CREATE TABLE patients (id int PRIMARY KEY, email text);\n"
        "INSERT INTO patients SELECT n, 'person' || n || '@example.com' "
        "FROM generate_series(1, 50) n;\n"
    )
    args = ["-c", "ssl=on", "-c", "ssl_cert_file=/tls/tls.crt", "-c", "ssl_key_file=/tls/tls.key"]
    pod = {
        "securityContext": {"fsGroup": 999},
        "containers": [
            {
                "name": "postgres",
                "image": "pgvector/pgvector:0.8.7-pg18-bookworm",
                "args": args,
                "env": [{"name": "POSTGRES_PASSWORD", "value": DB_PASSWORD}],
                "resources": {"limits": {"memory": "256Mi"}},
                "readinessProbe": {
                    "exec": {"command": ["pg_isready", "-U", "postgres", "-h", "127.0.0.1"]},
                    "periodSeconds": 3,
                },
                "volumeMounts": [
                    {"name": "tls", "mountPath": "/tls"},
                    {"name": "seed", "mountPath": "/docker-entrypoint-initdb.d"},
                ],
            }
        ],
        "volumes": [
            {"name": "tls", "secret": {"secretName": DB, "defaultMode": 0o640}},
            {"name": "seed", "configMap": {"name": DB}},
        ],
    }
    meta: dict[str, Any] = {"name": DB, "labels": labels}
    items: list[dict[str, Any]] = [
        {"apiVersion": "v1", "kind": "Secret", "metadata": meta, "stringData": tls},
        {"apiVersion": "v1", "kind": "ConfigMap", "metadata": meta, "data": {"seed.sql": seed}},
        {
            "apiVersion": "apps/v1",
            "kind": "Deployment",
            "metadata": meta,
            "spec": {
                "selector": {"matchLabels": labels},
                "template": {"metadata": {"labels": labels}, "spec": pod},
            },
        },
    ]
    for name in (DB, f"{DB}-other"):
        spec = {"selector": labels, "ports": [{"port": 5432}]}
        items.append(
            {"apiVersion": "v1", "kind": "Service", "metadata": meta | {"name": name}, "spec": spec}
        )
    kubectl("apply", "-f", "-", stdin=json.dumps({"apiVersion": "v1", "kind": "List", "items": items}))
    kubectl("rollout", "status", f"deploy/{DB}", "--timeout=120s")
    return ca, wrong


def remove_database() -> None:
    kubectl("delete", "deploy,svc,secret,configmap", "-l", f"app={DB}", "--ignore-not-found")


def source(mode: str, ca: str | None, host: str = HOST) -> str:
    """The one source, set up this way (a query reads it as it is now)."""
    body = {
        "type": "POSTGRESQL",
        "name": "Research",
        "config": {
            "type": "POSTGRESQL",
            "required": {"host": host, "port": 5432},
            "masked": {
                "username": "postgres",
                "password": DB_PASSWORD,
                "ssl_ca": ca or "",  # left out, an update would keep the stored one
            },
            "optional": {
                "connection": {"ssl_mode": mode},
                "scope": {"database": "postgres", "include_schemas": ["public"]},
            },
            "sampling": {"strategy": "ALL", "rows_per_page": 50},
            "detectors": [{"type": "PII", "enabled": True}],
        },
    }
    found = {item["name"]: item["id"] for item in call(admin(), "GET", "sources")}.get("Research")
    if found:
        call(admin(), "PUT", f"sources/{found}", body)
        return str(found)
    return str(call(admin(), "POST", "sources", body)["id"])


def scan(source_id: str) -> tuple[bool, str]:
    run = call(admin(), "POST", f"sources/{source_id}/run", {"forceFullRescan": True})
    for _ in range(180):
        state = call(admin(), "GET", f"runners/{run['id']}")
        if state["status"] in ("COMPLETED", "ERROR", "WARNING", "STOPPED"):
            return state["status"] == "COMPLETED", state.get("errorMessage") or state["status"]
        time.sleep(5)
    raise RuntimeError("the scan did not finish in 15 minutes")


def table() -> dict[str, Any]:
    catalog = call(admin(), "GET", "data-query/catalog")
    found: dict[str, Any] = next(
        item for s in catalog["sources"] for item in s["tables"] if "patients" in item["sqlName"]
    )
    return found


def query(sql_name: str) -> tuple[bool, str]:
    run = call(admin(), "POST", "query-runs", {"sql": f"SELECT count(email) AS n FROM {sql_name}"})
    for _ in range(180):
        state = call(admin(), "GET", f"query-runs/{run['id']}")
        if state["status"] not in ("PENDING", "RUNNING"):
            error = state.get("error") or state.get("errorMessage") or ""
            return state["status"] == "SUCCESS", json.dumps(error) if error else state["status"]
        time.sleep(1)
    raise RuntimeError("the query did not finish in 3 minutes")


def tls_checks(ca: str, wrong: str) -> None:
    ok, detail = scan(source("verify-full", ca))
    check("verify-full + the private CA: scan", ok, detail)
    sql_name = table()["sqlName"]
    cases = [
        ("verify-full + the private CA", "verify-full", ca, HOST, True, ""),
        ("verify-ca + the private CA", "verify-ca", ca, HOST, True, ""),
        ("verify-ca ignores the host name", "verify-ca", ca, OTHER_HOST, True, ""),
        ("verify-full, wrong host name", "verify-full", ca, OTHER_HOST, False, "host name"),
        ("verify-full, wrong CA", "verify-full", wrong, HOST, False, "certificate verify"),
        ("verify-ca, wrong CA", "verify-ca", wrong, HOST, False, "certificate verify"),
        ("require, wrong CA", "require", wrong, HOST, False, "certificate verify"),
        ("verify-full, no CA (public roots)", "verify-full", None, HOST, False, "certificate verify"),
        ("verify-ca, no CA", "verify-ca", None, HOST, False, "needs the server's CA certificate"),
    ]
    for name, mode, pem, host, expected, message in cases:
        source_id = source(mode, pem, host)
        for what, (ok, detail) in (("scan", scan(source_id)), ("query", query(sql_name))):
            clear = message in detail and "root.crt" not in detail
            check(f"{name}: {what} {'works' if expected else 'is refused'}",
                  ok == expected and (expected or clear), "" if ok and expected else detail)
    source("verify-full", ca)


# ── People who leave ─────────────────────────────────────────────────────


class Person:
    """Signed in through the directory, with a SQL connection and an MCP token."""

    def __init__(self, name: str, ca_file: Path) -> None:
        self.name, self.browser = name, Browser(name)
        self.access = self.sign_in()
        self.sub = claims(self.access)["sub"]
        self.ca_file = ca_file

    def sign_in(self, provider: str = NAME) -> str:
        self.tokens = self.browser.sign_in(kc_idp_hint=provider)
        self.access = str(self.tokens["access_token"])
        # The app loads after signing in; that request records the sign-in.
        request(self.access, "GET", "me")
        return self.access

    def connect(self, asset: str) -> None:
        body = {"name": "Trust smoke", "expiresInDays": 1, "scope": [f"asset:{asset}"]}
        made = call(self.access, "POST", "data-connections", body)
        self.dsn = {
            "host": "localhost",
            "port": 25432,
            "dbname": NAME,
            "user": made["connection"]["username"],
            "password": made["password"],
            "sslmode": "verify-full",
            "sslrootcert": str(self.ca_file),
            "connect_timeout": 60,
        }
        made = call(self.access, "POST", "instance-settings/mcp/tokens", {"name": "Trust smoke"})
        self.mcp = made["plainTextToken"]

    def use(self, sql_name: str) -> dict[str, str]:
        """What each way in answers now: "works", or why not."""
        name, _, short = sql_name.rpartition(".")
        for _ in range(10):
            try:
                with psycopg.connect(**self.dsn, autocommit=True) as conn:
                    conn.execute(f'SELECT count(*) FROM "{name}".{short}').fetchone()  # type: ignore
                sql = "works"
            except psycopg.Error as error:
                sql = str(error).strip().splitlines()[0]
            if "Connection refused" not in sql:
                break
            time.sleep(3)  # the port-forward dropped
        hello = {
            "protocolVersion": "2025-03-26",
            "capabilities": {},
            "clientInfo": {"name": NAME, "version": "1"},
        }
        mcp = httpx.post(
            f"{API}/{NAME}/mcp",
            headers={
                "Authorization": f"Bearer {self.mcp}",
                "Accept": "application/json, text/event-stream",
            },
            json={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": hello},
            timeout=60,
        )
        # As the web app does: a renewed token of the same session.
        with contextlib.suppress(httpx.HTTPError):
            refresh = self.tokens["refresh_token"]
            self.tokens = self.browser.token(grant_type="refresh_token", refresh_token=refresh)
            self.access = str(self.tokens["access_token"])
        app = request(self.access, "GET", "sources" if self.name == "trust.admin" else "me")
        return {
            "sql": sql,
            "mcp": "works" if mcp.status_code == 200 else mcp.json().get("code", mcp.text),
            "app": "works" if app.status_code == 200 else app.json().get("code", app.text),
        }

    def open_cursor(self, sql_name: str) -> psycopg.Connection[Any]:
        """A session whose cursor has its rows: FETCH runs no new query."""
        name, _, short = sql_name.rpartition(".")
        conn = psycopg.connect(**self.dsn)
        conn.execute(f'DECLARE c CURSOR FOR SELECT id FROM "{name}".{short}')  # type: ignore
        conn.execute("FETCH 1 FROM c").fetchone()
        return conn

    def days_later(self, days: int = 31) -> None:
        control(
            "UPDATE iam_directory_sign_ins "
            f"SET signed_in_at = now() - interval '{days} days' WHERE sub = '{self.sub}';"
        )

    def days_later_baseline(self) -> None:
        """Only the upgrade's baseline: a recorded link keeps its own date."""
        control(
            "UPDATE iam_directory_sign_ins SET signed_in_at = now() - interval '31 days' "
            f"WHERE sub = '{self.sub}' AND provider = '*';"
        )


def leaver_checks(ca_file: Path) -> None:
    found = table()
    asset, sql_name = found["assetId"], found["sqlName"]
    group = next(
        g["id"]
        for g in call(admin(), "GET", "namespaces/owning-groups", ns=False)
        if g["path"] == f"/{GROUP}"
    )
    for role in ({"roleKey": "viewer"}, {"roleKey": "data-reader"}):
        with contextlib.suppress(RuntimeError):  # already there on an earlier run
            call(admin(), "POST", "access/grants", {"subjectType": "group", "subjectId": group} | role)
    call(admin(), "PUT", f"assets/{asset}/data-connections/exposure", {"open": True})
    if not call(admin(), "GET", "instance-settings").get("mcpEnabled"):
        call(admin(), "PUT", "instance-settings", {"mcpEnabled": True})
    ca_file.write_text(call(admin(), "GET", "data-connections/endpoint").get("caCertificate") or "")

    people = {name: Person(name, ca_file) for name in PEOPLE}
    works = {"sql": "works", "mcp": "works", "app": "works"}
    for person in people.values():
        person.connect(asset)
        used = person.use(sql_name)
        check(f"{person.name}: first sign-in gives the mapped group's access", used == works, used)

    directory = Admin(NAME)
    ids = {n: (directory.find(f"/users?username={n}&exact=true", "username", n) or {})["id"]
           for n in PEOPLE}
    directory.call(
        "DELETE", f"/users/{ids['leaver.group']}/groups/{directory.ensure('/groups', 'name', GROUP)}"
    )
    directory.call("PUT", f"/users/{ids['leaver.disabled']}", {"enabled": False})
    directory.call("DELETE", f"/users/{ids['leaver.deleted']}")
    time.sleep(75)
    for name in PEOPLE[:3]:
        used = people[name].use(sql_name)
        check(f"{name}: nothing tells Classifyre before the limit", used["sql"] == "works", used)

    open_session = people["leaver.disabled"].open_cursor(sql_name)
    for person in people.values():
        person.days_later()
    time.sleep(40)  # the gateway checks open sessions every 30 s
    try:
        row = open_session.execute("FETCH 1 FROM c").fetchone()
        check("leaver.disabled: an open SQL session closes, cursor and all", False, row)
    except psycopg.Error as error:
        check("leaver.disabled: an open SQL session closes, cursor and all", True, error)
    for person in people.values():
        used = person.use(sql_name)
        ended = (
            "must sign in to Classifyre through their company directory" in used["sql"]
            and used["mcp"] == used["app"] == "DIRECTORY_SIGN_IN_REQUIRED"
        )
        check(f"{person.name}: after the limit SQL, MCP and the app all stop", ended, used)

    stays = people["stays.here"]
    iam = Admin(REALM)
    credential = {"type": "password", "value": PASSWORD, "temporary": False}
    iam.call("PUT", f"/users/{stays.sub}/reset-password", credential)
    stays.browser.sign_in(prompt="login")
    local = Browser("stays.here")
    stays.tokens = local.sign_in()
    stays.access, stays.browser = str(stays.tokens["access_token"]), local
    used = stays.use(sql_name)
    check("stays.here: a local password does not open it again", used["sql"] != "works", used)
    link = {"userId": ids["stays.here"], "userName": "stays.here"}
    iam.call("POST", f"/users/{stays.sub}/federated-identity/{OTHER}", link, ok=(409,))
    stays.browser = Browser("stays.here")
    provider = claims(stays.sign_in(OTHER)).get("identity_provider")
    used = stays.use(sql_name)
    check("stays.here: a directory that is not the tenant's does not either",
          provider == OTHER and "works" not in used.values(), used)
    stays.browser = Browser("stays.here")
    stays.sign_in()
    used = stays.use(sql_name)
    check("stays.here: signing in through the directory does, at once", used == works, used)

    # As right after the upgrade: nothing recorded but when they were last seen.
    control(
        f"DELETE FROM iam_directory_sign_ins WHERE sub = '{stays.sub}';"
        "INSERT INTO iam_directory_sign_ins (sub, provider, signed_in_at) "
        f"VALUES ('{stays.sub}', '*', now() - interval '2 days');"
    )
    stays.use(sql_name)  # their link is seen now
    for alias in (NAME, OTHER):
        iam.call("DELETE", f"/users/{stays.sub}/federated-identity/{alias}", ok=(404,))
    time.sleep(65)
    stays.days_later_baseline()
    used = stays.use(sql_name)
    check("stays.here: unlinking after the upgrade does not end the limit",
          "works" not in used.values(), used)

    for name in ("leaver.disabled", "leaver.deleted"):
        people[name].browser = Browser(name)
        try:
            people[name].sign_in()
            check(f"{name}: cannot sign in again", False)
        except (RuntimeError, httpx.HTTPError) as error:
            check(f"{name}: cannot sign in again", True, error)
        used = people[name].use(sql_name)
        check(f"{name}: still stopped", "works" not in used.values(), used)

    gone = people["leaver.group"]
    gone.browser = Browser("leaver.group")
    gone.sign_in()
    time.sleep(65)
    used = gone.use(sql_name)
    check("leaver.group: signs in without the group, so still no data",
          "works" not in (used["sql"], used["mcp"]), used)


def main() -> None:
    only = sys.argv[1] if len(sys.argv) > 1 else None
    up()
    with tempfile.TemporaryDirectory() as temp:
        try:
            workspace()
            ca, wrong = database()
            if only in (None, "tls"):
                tls_checks(ca, wrong)
            else:
                scan(source("verify-full", ca))
            if only in (None, "leavers"):
                leaver_checks(Path(temp) / "gateway-ca.crt")
        finally:
            if not os.environ.get("KEEP"):
                clean()
    print(f"\n{sum(RESULTS)} of {len(RESULTS)} checks passed")
    raise SystemExit(0 if all(RESULTS) else 1)


def clean() -> None:
    remove_database()
    down()


if __name__ == "__main__":
    main()
