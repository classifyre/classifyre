"""The showcase builder: sign in as one of the people, and set up a workspace
from a plain description of it. Every step may be run again.

    development/showcase/run.sh <workspace>.py [step…]
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
import uuid
import zlib
from functools import cache
from pathlib import Path
from typing import Any
from urllib.parse import unquote

import httpx
import pyarrow as pa
import pyarrow.ipc

API = os.environ.get("API_URL", "http://127.0.0.1:8811")
KC = os.environ.get("KC_URL", "http://localhost:8280/iam")
ORG = os.environ.get("ORG_ALIAS", "default")
PASSWORD = os.environ.get("SHOWCASE_PASSWORD", "Showcase-Local-2026")
KIT = Path(__file__).resolve().parent.parent
LOOPS = KIT.parents[1] / "apps/marketing/static/blog/assets/showcase/covers"

# Who creates and administers the workspaces: Helena, or the tenant admin you name (dev stack: admin / admin).
ADMIN = os.environ.get("SHOWCASE_ADMIN", "helena.brandt")
ADMIN_PASSWORD = os.environ.get("SHOWCASE_ADMIN_PASSWORD", PASSWORD)
PLATFORM, STEWARD, SECURITY = "jakob.lindner", "miriam.adler", "stefan.reiter"
PEOPLE = (ADMIN, PLATFORM, STEWARD, SECURITY, "clara.hofer", "nina.vogel", "oliver.grant", "markus.ebner",
          "paul.steiner", "katharina.lang", "emily.hart", "sofia.marino", "david.okafor", "lena.brunner",
          "thomas.gruber", "ana.petrovic", "isabel.moreno", "erik.solberg", "ruth.keller", "yusuf.demir")



def pii(*patterns: str) -> list[dict[str, Any]]:
    """The personal-data and secrets detectors, for the identifiers a company here
    really has: every national pattern at once would take account numbers for
    Italian tax codes."""
    return [{"type": "PII", "enabled": True, "config": {"enabled_patterns": ["EMAIL_ADDRESS", "PHONE_NUMBER", "PERSON",
                                                                            *patterns]}},
            {"type": "SECRETS", "enabled": True}]


EUROPE = pii("IBAN_CODE", "CREDIT_CARD", "AT_SVNR", "DE_TAX_ID")
DONE = ("COMPLETED", "ERROR", "WARNING", "STOPPED")

# Column settings used all over (PUT assets/:id/columns/:name).
INTERNAL = {"classification": "internal"}
PUBLIC = {"classification": "public"}
PERSONAL = {"classification": "personal"}
HASH = {"classification": "personal", "access": "mask", "maskKind": "hash"}
LAST_FOUR = {"classification": "sensitive", "access": "mask", "maskKind": "partial"}
REDACT = {"classification": "personal", "access": "mask", "maskKind": "redact"}
SCRUB = {"classification": "personal", "access": "mask", "maskKind": "scrub"}
RESTRICT = {"classification": "sensitive", "access": "restrict"}
HIDE = {"access": "hide"}


# ── signing in and calling ──────────────────────────────────────────────────
_TOKENS: dict[str, tuple[str, float]] = {}


def token(username: str) -> str:
    cached = _TOKENS.get(username)
    if cached and cached[1] > time.time() + 30:
        return cached[0]
    response = httpx.post(
        f"{KC}/realms/classifyre/protocol/openid-connect/token", timeout=60,
        data={"client_id": "lab-cli", "username": username, "password": ADMIN_PASSWORD if username == ADMIN else PASSWORD, "grant_type": "password",
              "scope": f"openid organization:{ORG}"})
    response.raise_for_status()
    body = response.json()
    _TOKENS[username] = (body["access_token"], time.time() + body.get("expires_in", 300))
    return str(body["access_token"])


class ApiError(RuntimeError):
    def __init__(self, status: int, text: str, where: str) -> None:
        super().__init__(f"{where} -> {status} {text[:700]}")
        self.status, self.text = status, text


class Api:
    """The API as one person, in one workspace (or across the tenant)."""

    def __init__(self, username: str, workspace: str | None) -> None:
        self.username, self.workspace = username, workspace

    def raw(self, method: str, path: str, **kwargs: Any) -> httpx.Response:
        base = f"{API}/{self.workspace}" if self.workspace else API
        headers = {"Authorization": f"Bearer {token(self.username)}", **kwargs.pop("headers", {})}
        for attempt in range(8):
            try:
                response = httpx.request(method, f"{base}/{path.lstrip('/')}", headers=headers, timeout=180, **kwargs)
                # P2037: the database had no free connection, so nothing was written and any call may be repeated.
                again = response.status_code >= 500 and (method == "GET" or "P2037" in response.text)
                if not again or attempt == 7:
                    return response
            except httpx.TransportError:  # the dev API restarts when its source changes
                if attempt == 7:
                    raise
            time.sleep(4)
        raise AssertionError

    def call(self, method: str, path: str, body: Any = None, **kwargs: Any) -> Any:
        if body is not None:
            kwargs["json"] = body
        response = self.raw(method, path, **kwargs)
        if response.status_code >= 400:
            raise ApiError(response.status_code, response.text, f"{self.username} {method} {path}")
        return response.json() if response.content else None

    def get(self, path: str) -> Any:
        return self.call("GET", path)

    def post(self, path: str, body: Any = None) -> Any:
        return self.call("POST", path, {} if body is None else body)

    def tables(self) -> dict[str, dict[str, Any]]:
        return {t["sqlName"]: t for s in self.get("data-query/catalog")["sources"] for t in s["tables"]}

    def run(self, sql: str, timeout: float = 240) -> dict[str, Any]:
        run = self.post("query-runs", {"sql": sql})
        deadline = time.monotonic() + timeout
        while (state := self.get(f"query-runs/{run['id']}")).get("status") in ("PENDING", "RUNNING"):
            if time.monotonic() > deadline:
                raise TimeoutError(f"query did not finish: {sql[:80]}")
            time.sleep(0.4)
        return state

    def query(self, sql: str, timeout: float = 240) -> list[dict[str, Any]]:
        state = self.run(sql, timeout)
        if state.get("status") != "SUCCESS":
            raise ApiError(0, f"{state.get('status')}: {state.get('error') or state.get('errorMessage')}",
                           f"{self.username} query")
        raw = self.raw("GET", f"query-runs/{state['id']}/result")
        raw.raise_for_status()
        return pa.ipc.open_stream(raw.content).read_all().to_pylist()


class Assistant:
    """What an MCP client does: calls tools with one person's own token, so with that person's rights."""

    def __init__(self, username: str, name: str, workspace: str) -> None:
        self.person, self.workspace, self.n = Api(username, None), workspace, 0
        for old in self.person.get("tenant/mcp/tokens") or []:
            if old["name"] == name:
                self.person.call("DELETE", f"tenant/mcp/tokens/{old['id']}")
        ids = [n["id"] for n in self.person.get("namespaces") if n["slug"] == workspace]
        made = self.person.post("tenant/mcp/tokens", {"name": name, "workspaceIds": ids})
        # The token itself is never written down: nobody can use it once this script ends.
        self.id, self._token = made["id"], made["plainTextToken"]

    def _send(self, method: str, params: dict[str, Any]) -> dict[str, Any]:
        self.n += 1
        text = httpx.post(f"{API}/mcp", timeout=240, headers={
            "Authorization": f"Bearer {self._token}", "Accept": "application/json, text/event-stream"},
            json={"jsonrpc": "2.0", "id": self.n, "method": method, "params": params}).text
        if text.startswith(("event:", "data:")):
            text = "".join(line[5:] for line in text.splitlines() if line.startswith("data:"))
        return dict(json.loads(text))

    def tools(self) -> list[str]:
        return [t["name"] for t in self._send("tools/list", {})["result"]["tools"]]

    def try_(self, tool: str, **arguments: Any) -> tuple[bool, Any]:
        """(refused or failed, answer)"""
        body = self._send("tools/call", {"name": tool, "arguments": {"workspace": self.workspace, **arguments}})
        if "error" in body:
            return True, body["error"].get("message")
        text = "".join(c.get("text", "") for c in body["result"].get("content", []))
        try:
            answer = json.loads(text)
        except ValueError:
            answer = text
        failed = bool(body["result"].get("isError")) or (isinstance(answer, dict) and answer.get("status") == "ERROR" and "error" in answer)
        return failed, answer

    def do(self, tool: str, **arguments: Any) -> Any:
        failed, answer = self.try_(tool, **arguments)
        if failed:
            raise ApiError(0, str(answer), f"{self.person.username} MCP {tool}")
        return answer

    def forget(self) -> None:
        self.person.call("DELETE", f"tenant/mcp/tokens/{self.id}")


# ── tenant-wide facts ───────────────────────────────────────────────────────
@cache
def groups() -> dict[str, str]:
    """Directory path → group id."""
    return {g["path"]: g["id"] for g in Api(ADMIN, None).get("namespaces/owning-groups")}


def group_ref(path: str) -> str:
    return f"group:{groups()[path]}"


@cache
def user_ref(username: str) -> str:
    import base64
    payload = token(username).split(".")[1]
    return "user:" + json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))["sub"]


CATEGORIES = {
    "CRM & Revenue": "Join CRM, billing and support data while customer and deal data stay protected.",
    "AI & Automation": "Fewer access tickets, and company data that is safe for AI assistants.",
    "Reporting & Sharing": "One report across companies, and live data for partners without copies.",
    "Risk & Compliance": "Find personal data and secrets in files and databases, and follow up on them.",
    "DACH & EU Compliance": "Works council, DSGVO, NIS2 and Mittelstand reporting.",
    "Lakehouses & Sources": "The table formats, catalogs and databases that work side by side.",
    "Data Products": "Products with an owner, versions and a contract: one SQL address for BI tools and AI agents.",
}


def categories() -> dict[str, str]:
    admin = Api(ADMIN, None)
    have = {c["title"]: c["id"] for c in admin.get("namespaces/categories")}
    for title, text in CATEGORIES.items():
        if title not in have:
            have[title] = admin.post("namespaces/categories", {"title": title, "description": text})["id"]
    return have


# ── the side namespace's sources ────────────────────────────────────────────
SIDE = os.environ.get("SOURCES_NAMESPACE", "showcase-sources")


@cache
def secrets() -> dict[str, str]:
    """The sources' read-only logins, from the chart's Secret."""
    import base64
    import subprocess
    out = subprocess.run(["kubectl", "-n", SIDE, "get", "secret", "showcase-sources", "-o", "json"],
                         check=True, capture_output=True, text=True).stdout
    return {k: base64.b64decode(v).decode() for k, v in json.loads(out)["data"].items()}


def source(name: str, kind: str, required: dict[str, Any], masked: dict[str, Any], optional: dict[str, Any],
           detectors: list[dict[str, Any]] | None = None, **config: Any) -> dict[str, Any]:
    return {"type": kind, "name": name, "config": {
        "type": kind, "required": required, "masked": masked, "optional": optional,
        "sampling": config.pop("sampling", {"strategy": "ALL", "rows_per_page": 100}),
        "detectors": EUROPE if detectors is None else detectors, **config}}


def postgres(name: str, database: str, **more: Any) -> dict[str, Any]:
    return source(name, "POSTGRESQL", {"host": f"postgres.{SIDE}.svc", "port": 5432},
                  {"username": "classifyre_reader", "password": secrets()["postgresReader"]},
                  {"scope": {"database": database, **more.pop("scope", {})}}, **more)


def s3(name: str, folder: str, **more: Any) -> dict[str, Any]:
    """A folder of the Backblaze B2 bucket, read with the read-only key. SQL names its tables
    ``<source>.<folder>.<file>``: the folder is the first part of every key."""
    key = secrets()
    return source(name, "S3_COMPATIBLE_STORAGE", {"bucket": key["b2Bucket"]},
                  {"aws_access_key_id": key["b2ReadKeyId"], "aws_secret_access_key": key["b2ReadKey"]},
                  {"connection": {"endpoint_url": key["b2Endpoint"], "region_name": key["b2Region"]},
                   "scope": {"prefix": f"{folder}/", "include_content_preview": True, **more.pop("scope", {})}}, **more)


def files(name: str = "Files") -> dict[str, Any]:
    """The S3 server of the side namespace: keeps uploaded files and results of workflows. The
    only source with keys that may write; after making it, `keep_files` opens it for workflows."""
    key = secrets()
    return source(name, "S3_COMPATIBLE_STORAGE", {"bucket": key["filesBucket"]},
                  {"aws_access_key_id": key["filesKeyId"], "aws_secret_access_key": key["filesKey"]},
                  {"connection": {"endpoint_url": f"http://files.{SIDE}.svc:9000", "region_name": "us-east-1"}},
                  detectors=[])


def keep_files(api: Api, source_id: str, container: str | None = None) -> str:
    """Lets workflows keep results in it, and tests its bucket or database. Returns the place to name
    (`storagePlaceId`) in a workflow or an upload source."""
    api.call("PUT", f"sources/{source_id}/workflow-storage", {"enabled": True})
    place = api.post("storage/places", {"sourceId": source_id, "container": container or secrets()["filesBucket"]})
    while (state := api.get(f"storage/places/{place['id']}")["test"])["status"] == "RUNNING":
        time.sleep(1)
    if state["status"] != "SUCCESS":
        raise ApiError(0, str(state.get("message")), "storage test")
    return str(place["id"])


def iceberg(name: str, namespace: str, **more: Any) -> dict[str, Any]:
    """The catalog runs in the namespace; its tables' files are in the B2 bucket."""
    key = secrets()
    return source(name, "ICEBERG_REST",
                  {"catalog_uri": f"http://iceberg.{SIDE}.svc:8181/catalog", "auth_mode": "none"},
                  {"storage_access_key_id": key["b2ReadKeyId"], "storage_secret_access_key": key["b2ReadKey"]},
                  {"connection": {"warehouse": "lakehouse", "access_delegation": "none",
                                  "storage_s3_endpoint": key["b2Endpoint"], "storage_s3_region": key["b2Region"]},
                   "scope": {"include_namespaces": [namespace]}}, **more)


def connector(name: str, cells: list[tuple[str, str]], variables: dict[str, str], **more: Any) -> dict[str, Any]:
    """A custom connector: a Python notebook, cell by cell."""
    return source(name, "CUSTOM", {"notebook": {"revision": 1, "cells": [
        {"id": cell, "type": "markdown" if cell == "intro" else "code", "source": text.strip() + "\n"}
        for cell, text in cells]}}, {}, {"variables": variables}, **more)


# ── one workspace ───────────────────────────────────────────────────────────
class Workspace:
    """Set up as Helena (admin); sources by Jakob; columns by Miriam."""

    def __init__(self, slug: str, name: str, description: str, categories: list[str],
                 links: list[tuple[str, str]]) -> None:
        assert len(name) <= 34 and len(description) <= 138, (len(name), len(description))
        self.slug, self.name, self.description, self.categories, self.links = slug, name, description, categories, links
        self.admin, self.platform, self.steward = (Api(who, slug) for who in (ADMIN, PLATFORM, STEWARD))

    def as_(self, username: str) -> Api:
        return Api(username, self.slug)

    # -- the card -------------------------------------------------------------
    def create(self) -> None:
        root = Api(ADMIN, None)
        ids = categories()
        body: dict[str, Any] = {
            "name": self.name, "description": self.description,
            "categoryIds": [ids[c] for c in self.categories],
            "externalLinks": [{"title": label, "url": url} for label, url in self.links]}
        # The animated cover of the case page; a workspace without one gets the drawn still.
        covers = (LOOPS / f"{self.slug}-en-loop.webp", *(KIT / "covers" / f"{self.slug}{end}" for end in (".webp", ".png")))
        cover = next((c for c in covers if c.exists()), None)
        if cover:
            import base64
            image = base64.b64encode(cover.read_bytes()).decode()
            body["thumbnail"] = f"data:image/{cover.suffix[1:]};base64,{image}"
        found = next((n for n in root.get("namespaces") if n["slug"] == self.slug), None)
        if found:
            root.call("PATCH", f"namespaces/{found['id']}", body)
        else:
            root.post("namespaces", {**body, "slug": self.slug, "ownerGroupId": groups()["/data-governance"]})
            for _ in range(60):
                try:
                    self.admin.get("sources")
                    break
                except ApiError:
                    time.sleep(3)
            print(f"created {self.slug}")
        self.grants([("/data-governance", "workspace-admin"), ("/data-platform", "workspace-admin"),
                     ("/privacy-office", "curator"), ("/privacy-office", "investigator")])

    def publish(self, public: bool = True) -> None:
        root = Api(ADMIN, None)
        found = next(n for n in root.get("namespaces") if n["slug"] == self.slug)
        print("public:", root.call("PATCH", f"namespaces/{found['id']}", {"public": public}).get("public"))

    # -- detectors and sources --------------------------------------------------
    def detectors(self, bodies: list[dict[str, Any]], levels: dict[str, str] | None = None) -> dict[str, str]:
        have = {d["key"]: d for d in self.admin.get("custom-detectors?includeInactive=true")}
        ids = {}
        for body in bodies:
            found = have.get(body["key"])
            saved = (self.admin.call("PATCH", f"custom-detectors/{found['id']}", body) if found
                     else self.admin.post("custom-detectors", body))
            ids[body["key"]] = saved["id"]
            if levels and body["key"] in levels:
                self.admin.call("PATCH", f"custom-detectors/{saved['id']}", {"columnClassification": levels[body["key"]]})
            print(f"detector {body['key']}")
        return ids

    def sources(self, bodies: list[dict[str, Any]], scan: bool = True, only: str | None = None) -> None:
        have = {s["name"]: s["id"] for s in self.platform.get("sources")}
        # MISSING=1 scans only what has no complete scan yet, to go on after an interruption.
        scanned = {r["sourceId"] for r in self.platform.get("runners")["runners"]
                   if r["status"] in ("COMPLETED", "WARNING")} if "MISSING" in os.environ else set()
        for body in bodies:
            name = body["name"]
            # Once a week, spread over Sunday night: the showcase shares a small server.
            slot = zlib.crc32(f"{self.slug}/{name}".encode()) % 300
            if body["type"] != "SPARK_CONNECT":  # runs workflows: there is nothing to scan
                body = {**body, "scheduleEnabled": True, "scheduleCron": f"{slot % 60} {slot // 60} * * 0",
                        "scheduleTimezone": "Europe/Vienna"}
            if only and only.lower() not in name.lower():
                continue
            if name in have:
                self.platform.call("PUT", f"sources/{have[name]}", body)
            else:
                have[name] = self.platform.post("sources", body)["id"]
            if scan and "NOSCAN" not in os.environ and have[name] not in scanned:  # NOSCAN=1 only saves the settings
                test = self.platform.post(f"sources/{have[name]}/test")
                if test.get("status") != "SUCCESS":
                    sys.exit(f"{name}: {test}")
                self.scan(name, have[name])

    def scan(self, name: str, source_id: str) -> str:
        started = time.monotonic()
        self.__dict__.pop("_assets", None)  # there may be new tables
        run = self.platform.post(f"sources/{source_id}/run", {"forceFullRescan": True})
        while (state := self.platform.get(f"runners/{run['id']}"))["status"] not in DONE:
            time.sleep(4)
        print(f"scan {name}: {state['status']} in {time.monotonic() - started:.0f}s, findings={state.get('totalFindings')}"
              + (f" — {state['errorMessage']}" if state.get("errorMessage") else ""))
        return str(state["status"])

    # -- governance -------------------------------------------------------------
    def asset(self, sql_name: str) -> str:
        if not hasattr(self, "_assets"):
            self._assets = {n: t["assetId"] for n, t in self.admin.tables().items()}
        if sql_name not in self._assets:
            sys.exit(f"no table {sql_name}; there are:\n  " + "\n  ".join(sorted(self._assets)))
        return str(self._assets[sql_name])

    def roles(self, wanted: list[tuple[str, str, str]]) -> None:
        """(source's SQL name, OWNER|STEWARD|CUSTODIAN, username or /group)"""
        # Sources without SQL tables (wikis, configs) are not in the catalog: fall back to the name.
        ids = {re.sub(r"[^a-z0-9]+", "_", s["name"].lower()).strip("_"): s["id"] for s in self._items(self.admin.get("sources"))}
        ids |= {s["sqlName"]: s["id"] for s in self.admin.get("data-query/catalog")["sources"]}
        for name, role, who in wanted:
            ref = group_ref(who) if who.startswith("/") else user_ref(who)
            current = self.admin.get(f"sources/{ids[name]}/governance").get("roles", [])
            if (role, ref) not in {(r["role"], r["principal"]["ref"]) for r in current}:
                self.admin.post(f"sources/{ids[name]}/governance/roles", {"role": role, "principalRef": ref})

    def describe(self, texts: dict[str, dict[str, Any]]) -> None:
        for table, body in texts.items():
            self.admin.call("PUT", f"assets/{self.asset(table)}/governance", body)

    def columns(self, tables: dict[str, dict[str, dict[str, Any]]]) -> None:
        refused = []
        for table, settings in tables.items():
            for column, body in settings.items():
                try:
                    self.steward.call("PUT", f"assets/{self.asset(table)}/columns/{column}",
                                      {**body, "reviewClassification": True})
                except ApiError as error:
                    refused.append(f"{table}.{column}: {error}")
        if refused:
            sys.exit("refused:\n  " + "\n  ".join(refused))
        print(f"columns: {sum(map(len, tables.values()))} in {len(tables)} tables")

    def grants(self, wanted: list[tuple[str, ...]]) -> None:
        """(group, role) for the workspace, or (group, role, 'source'|'asset', SQL name)"""
        sources = ({s["sqlName"]: s["id"] for s in self.admin.get("data-query/catalog")["sources"]}
                   if any(len(w) > 2 for w in wanted) else {})
        for group, role, *where in wanted:
            body: dict[str, Any] = {"subjectType": "group", "subjectId": groups()[group], "roleKey": role}
            if where:
                body |= {"scopeType": where[0],
                         "resourceId": sources[where[1]] if where[0] == "source" else self.asset(where[1])}
            try:
                self.admin.post("access/grants", body)
            except ApiError as error:
                if error.status != 409:  # already there
                    raise

    def rows(self, tables: dict[str, list[tuple[str, list[tuple[str, str, list[Any]]]]]], who: str = STEWARD) -> None:
        """Set by somebody who sees every row: the owner, a steward. table → [(group, [(column, op, values)])]; no condition gives every row"""
        for table, rules in tables.items():
            self.as_(who).call("PUT", f"assets/{self.asset(table)}/rows", {"enabled": True, "rules": [
                {"principalRef": group_ref(group),
                 "conditions": [{"column": c, "op": op, "values": v} for c, op, v in conditions]}
                for group, conditions in rules]})
        print(f"row filters: {len(tables)} tables")

    def wrong(self, reason: str, pick: Any) -> None:
        """The steward marks findings as false positives, with a reason."""
        ids = [f["id"] for f in self.all_findings() if f.get("status") == "OPEN" and pick(f)]
        for start in range(0, len(ids), 100):
            self.steward.post("findings/bulk-update", {"ids": ids[start:start + 100], "status": "FALSE_POSITIVE",
                                                       "comment": reason})
        print(f"false positives: {len(ids)}")

    # -- meaning ------------------------------------------------------------------
    def glossary(self, scheme: str, terms: dict[str, str]) -> None:
        key = re.sub(r"[^a-z0-9]+", "-", scheme.lower().translate(str.maketrans({"ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss", "&": "and"}))).strip("-")
        schemes = {s["name"]: s for s in self._items(self.admin.get("glossary/schemes"))}
        if scheme not in schemes:
            self.admin.post("glossary/schemes", {"name": scheme, "key": key})
            schemes = {s["name"]: s for s in self._items(self.admin.get("glossary/schemes"))}
        for term, definition in terms.items():
            self.admin.post("glossary", {"term": term, "kind": "CONCEPT", "entityType": "TERM", "definition": definition,
                                         "schemeId": schemes[scheme]["id"], "status": "APPROVED",
                                         "steward": user_ref(ADMIN)})
        print(f"glossary: {len(terms)} terms")

    @staticmethod
    def _items(answer: Any) -> list[Any]:
        if isinstance(answer, list):
            return answer
        return next((v for v in answer.values() if isinstance(v, list)), [])

    # -- datasets, quality ----------------------------------------------------------
    def dataset(self, who: str, name: str, domain: str, description: str, sql: str, owner: str,
                audience: list[tuple[str, str]], certify: bool = True) -> str:
        api = self.as_(who)
        found = next((d for d in self._items(self.admin.get("shared-datasets")) if d.get("name") == name), None)
        if not found:
            found = api.post("shared-datasets", {
                "name": name, "domain": domain, "description": description, "sql": sql.strip(),
                "owningGroupId": groups()[owner],
                "audience": [{"groupId": groups()[g], "roleKey": role} for g, role in audience]})
            print(f"dataset {domain}.{name}")
        elif "REDO" in os.environ:  # a new version: traces the columns again
            api.call("PATCH", f"shared-datasets/{found.get('assetId') or found['id']}", {"sql": sql.strip(), "description": description})
            print(f"dataset {domain}.{name}: new version")
        asset = str(found.get("assetId") or found["id"])
        self.__dict__.pop("_assets", None)
        if certify:
            try:
                self.admin.post(f"assets/{asset}/governance/roles", {"role": "OWNER", "principalRef": user_ref(who)})
            except ApiError as error:
                if error.status not in (400, 409):
                    raise
            self.admin.call("PUT", f"assets/{asset}/governance", {"status": "ACTIVE"})
        return asset

    def quality(self, table: str, rules: list[dict[str, Any]], timer: bool = True) -> None:
        """Rules on a table or dataset, evaluated once now and then weekly (``timer=False``: only now)."""
        asset = table if len(table) == 36 and table.count("-") == 4 else self.asset(table)
        have = {r["name"]: r for r in self._items(self.admin.get(f"assets/{asset}/quality"))}
        for rule in rules:
            rule = {**rule, "schedule": "weekly" if timer else None}
            if rule["name"] in have:
                self.admin.call("PUT", f"quality-rules/{have[rule['name']]['id']}", rule)
            else:
                self.admin.post(f"assets/{asset}/quality/rules", rule)
        self.admin.post(f"assets/{asset}/quality/run")
        print(f"quality {table}: {len(rules)} rules")

    def certify(self, *tables: str) -> None:
        for table in tables:
            self.admin.call("PUT", f"assets/{self.asset(table)}/governance", {"status": "ACTIVE"})
        print(f"certified: {len(tables)} tables")

    # -- data requests ------------------------------------------------------------------
    def canvas(self, tables: dict[str, tuple[str, list[str], int, int]], joins: list[tuple[str, str, str]],
               groups_: list[tuple[str, int, int, int, int]] = []) -> dict[str, Any]:  # noqa: B006
        """tables: alias → (SQL name, columns to keep, column of the grid, row of the grid);
        joins: ("a.col", "b.col", "INNER"|"LEFT")"""
        def end(text: str) -> dict[str, str]:
            alias, _, column = text.partition(".")
            return {"tableId": alias, "column": column}
        return {
            "tables": [{"id": alias, "alias": alias, "sqlName": name, "assetId": self.asset(name), "keep": keep,
                        "filters": [], "x": 60 + col * 420, "y": 60 + row * 380}
                       for alias, (name, keep, col, row) in tables.items()],
            "joins": [{"id": f"j{n}", "left": end(a), "right": end(b), "type": kind} for n, (a, b, kind) in enumerate(joins)],
            "groups": [{"id": f"g{n}", "label": label, "x": x, "y": y, "w": w, "h": h}
                       for n, (label, x, y, w, h) in enumerate(groups_)],
            "pins": []}

    def request(self, who: str, title: str, description: str, route: str, audience: str, canvas: dict[str, Any],
                priority: str = "MEDIUM") -> tuple[str, bool]:
        """A submitted data request; (id, whether it is new)."""
        for found in self._items(self.admin.get("cases")):
            if found["title"] == title:
                return str(found["id"]), False
        api = self.as_(who)
        made = api.post("data-requests", {
            "title": title, "description": description, "priority": priority, "routeGroupId": groups()[route],
            "audienceGroupId": groups()[audience], "spec": canvas})
        api.post(f"data-requests/{made['id']}/submit")
        print(f"request: {title}")
        return str(made["id"]), True

    def deliver(self, who: str, request: str, dataset: str, note: str) -> None:
        api = self.as_(who)
        api.post(f"data-requests/{request}/claim")
        api.post(f"data-requests/{request}/deliver", {"datasetAssetId": dataset, "note": note})

    # -- findings and cases ------------------------------------------------------------
    def findings(self, limit: int = 200, **filters: Any) -> list[dict[str, Any]]:
        return list(self.admin.post("search/findings", {"filters": filters, "page": {"limit": limit}})["findings"])

    def all_findings(self) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        while True:
            page = self.admin.post("search/findings", {"filters": {}, "page": {"limit": 200, "skip": len(out)}})["findings"]
            out += page
            if len(page) < 200:
                return out

    def assets(self, search: str | None = None) -> list[dict[str, Any]]:
        out, skip = [], 0
        while True:
            page = self.admin.post("search/assets", {"assets": {"search": search} if search else {},
                                                     "page": {"limit": 100, "skip": skip}})
            rows = self._items(page)
            out += [row["asset"] for row in rows]
            if len(rows) < 100:
                return out
            skip += 100

    def files(self) -> dict[str, str]:
        """Full path (or table name) → asset id. Copies of one file share a name, so the name alone will not do."""
        return {unquote(a.get("externalUrl") or "") + " " + a["name"]: a["id"] for a in self.assets()}

    def case(self, who: Api, title: str, severity: str, status: str, text: str, findings: list[dict[str, Any]],
             evidence: list[tuple[str, str]], events: list[tuple[str, str, str]],
             theories: list[tuple[str, str, str]]) -> None:
        """A case with evidence (asset id, note), dated events (day, what, text) and
        hypotheses (status, statement, why)."""
        for old in self._items(self.admin.get("cases")):
            if old["title"] == title:
                if "REDO" not in os.environ:  # REDO=1 writes the cases again
                    return
                self.admin.call("DELETE", f"cases/{old['id']}")
        case = who.post("cases", {"title": title, "severity": severity, "status": status, "description": text,
                                  "assignee": who.username.replace(".", " ").title()})
        path = f"cases/{case['id']}"
        for start in range(0, len(findings), 100):
            who.post(f"{path}/findings", {"findingIds": [f["id"] for f in findings[start:start + 100]]})
        have = {e.get("entityId") for e in who.get(path).get("evidence", [])}
        for asset, note in evidence:
            if asset not in have:
                who.post(f"{path}/evidence", {"entityType": "asset", "entityId": asset, "note": note})
        for day, what, detail in events:
            who.post(f"{path}/events", {"occurredAt": f"{day}T09:00:00Z", "precision": "DAY", "title": what,
                                        "description": detail})
        for state, statement, why in theories:
            who.post(f"{path}/threads", {"kind": "HYPOTHESIS", "title": statement, "statement": why, "status": state})
        print(f"case: {title} ({len(findings)} findings)")


def steps(module: dict[str, Any], order: list[str]) -> None:
    for step in sys.argv[1:] or order:
        print(f"── {step}")
        module[step]()


def new_id() -> str:
    return str(uuid.uuid4())
