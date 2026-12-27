"""The read-only Ossie API, called by a client nobody wrote by hand.

    ./run.sh rest_check.py [ossie-checkout]

Makes a Python client from `rest/openapi.yaml` of github.com/apache/ossie
(fetched without a local clone), then lists, reads and validates models with it
as each kind of reader. Hides the column `net_amount` from readers for a moment.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from importlib import import_module
from pathlib import Path
from typing import Any

import httpx

from api_check import Product, failed, ok
from lab import COLM, EDDA, PETRA, SIGNE, SLUG, TILO
from sc import API, Api, token

ROOT = Path(__file__).resolve().parents[2]
HIDDEN = "net_amount"
MEDIA = "application/vnd.ossie+json"
MODEL = "shop_numbers"
folder = Path(tempfile.mkdtemp(prefix="ossie-rest-"))


def make_client(checkout: str | None) -> None:
    commit = next(line.split(": ")[1] for line in (ROOT / "apps/cli/src/query/semantic/_ossie/UPSTREAM").read_text().splitlines()
                  if line.startswith("commit: "))
    described = folder / "openapi.yaml"
    if checkout:
        described.write_text(subprocess.run(["git", "-C", checkout, "show", f"{commit}:rest/openapi.yaml"],
                                            check=True, capture_output=True, text=True).stdout)
    else:
        answer = httpx.get(f"https://raw.githubusercontent.com/apache/ossie/{commit}/rest/openapi.yaml")
        described.write_text(answer.raise_for_status().text)
    subprocess.run(["uvx", "-q", "openapi-python-client", "generate", "--path", str(described), "--meta", "none",
                    "--output-path", str(folder / "ossie_client")], check=True, capture_output=True)
    sys.path.insert(0, str(folder))


def client(who: str) -> Any:
    made = import_module("ossie_client").AuthenticatedClient
    return made(base_url=f"{API}/{SLUG}/ossie", token=token(who), raise_on_unexpected_status=True, timeout=60)


def call(name: str, who: str, *args: Any, **kwargs: Any) -> Any:
    return import_module(f"ossie_client.api.{name}").sync_detailed(*args, client=client(who), **kwargs)


def raw(method: str, path: str, who: str = COLM, **kwargs: Any) -> httpx.Response:
    return Api(who, SLUG).raw(method, f"ossie/{path}", **kwargs)


def is_problem(answer: httpx.Response, status: int) -> bool:
    return (answer.status_code == status and answer.headers["content-type"].startswith("application/problem+json")
            and answer.json()["status"] == status and bool(answer.json()["title"]))


def reading() -> None:
    config = call("discovery.get_config", COLM).parsed
    ok("the client learns what is supported", config.spec_versions == ["0.3.0.dev0"] and config.features == ["models", "validate"], config)
    listed = call("models.list_models", COLM).parsed
    names = [m.name for m in listed.models]
    ok("it lists the models", MODEL in names and names == sorted(names), names)
    paged, page = [], None
    while True:
        answer = call("models.list_models", COLM, page_size=1, **({"page_token": page} if page else {})).parsed
        paged += [m.name for m in answer.models]
        page = answer.next_page_token
        if not page:
            break
    ok("page by page they are the same", paged == names, paged)
    ok("and found by name", [m.name for m in call("models.list_models", COLM, name_contains="shop").parsed.models] == [MODEL])

    got = call("models.get_model", COLM, MODEL)
    document = got.parsed.to_dict()
    ok("it reads one", document["name"] == MODEL and document["version"] == "0.3.0.dev0", document)
    ok("with its headers", got.headers["content-type"] == f'{MEDIA}; version="0.3"'
       and got.headers["etag"] == f'"{got.headers["ossie-entity-version"]}"', dict(got.headers))
    summary = next(m for m in listed.models if m.name == MODEL)
    ok("whose version the list has as well", summary.entity_version == got.headers["ossie-entity-version"], summary)
    exported = Api(COLM, SLUG).get(f"data-products/{Product(MODEL).id}/ossie")["files"][0]["yaml"]
    import yaml
    ok("the model is the exported file", yaml.safe_load(exported) == document)
    same = call("models.get_model", COLM, MODEL, if_none_match=got.headers["etag"])
    ok("it is not sent twice", same.status_code == 304 and not same.content, same)
    head = call("models.head_model", COLM, MODEL)
    ok("HEAD has the headers alone", head.status_code == 200 and not head.content and head.headers["etag"] == got.headers["etag"], head)
    said = call("validation.validate_model", COLM,
                body=import_module("ossie_client.models").ValidateModelBody.from_dict(document)).parsed
    ok("validating it finds nothing wrong", said.valid and not said.errors and said.warnings, said)
    (folder / "files").mkdir()
    (folder / "files" / f"{MODEL}.semantic_model.yaml").write_text(json.dumps(document))


def refusing() -> None:
    ok("no such model", is_problem(raw("GET", "v1/models/nothing"), 404))
    ok("no such name", is_problem(raw("GET", "v1/models/a.b"), 400))
    ok("no page of nothing", is_problem(raw("GET", "v1/models?page_size=0"), 400))
    ok("another line of Ossie", is_problem(raw("GET", f"v1/models/{MODEL}", headers={"Accept": f'{MEDIA}; version="0.2"'}), 406))
    for method, path in (("POST", "v1/models"), ("PUT", f"v1/models/{MODEL}"), ("DELETE", f"v1/models/{MODEL}")):
        answer = raw(method, path, TILO, content="{}", headers={"Content-Type": MEDIA})
        ok(f"{method} writes nothing, not even for the owner", is_problem(answer, 405) and "GET" in answer.headers["allow"], answer.text)

    def sent(body: str, kind: str = MEDIA) -> httpx.Response:
        return raw("POST", "v1/validate", content=body, headers={"Content-Type": kind})
    broken = json.loads((folder / "files" / f"{MODEL}.semantic_model.yaml").read_text())
    broken["relationships"][0]["to"] = "elsewhere"
    answer = sent(json.dumps(broken)).json()
    ok("a link to nowhere is found", not answer["valid"] and answer["errors"][0]["path"] == "/relationships/0/to", answer)
    ok("without a version it is not valid", sent('{"name": "x"}').json()["valid"] is False)
    ok("a list is no document", is_problem(sent("[]"), 400))
    ok("an older Ossie is not read", is_problem(sent('{"version": "0.1.1"}'), 415))
    ok("nor is YAML", sent("version: 0.3.0.dev0", "application/yaml").status_code == 415)
    ok("nor something huge", is_problem(sent(json.dumps({"a": "x" * 6_000_000})), 413))


def people() -> None:
    nobody = httpx.get(f"{API}/{SLUG}/ossie/v1/models")
    ok("without a token there is nothing", nobody.status_code in (401, 403, 404), nobody.text)
    ok("nor for somebody without access", raw("GET", "v1/models", EDDA).status_code in (403, 404))
    before = raw("GET", f"v1/models/{MODEL}", PETRA)
    owner = Api(TILO, SLUG)
    ports = owner.get(f"data-products/{Product(MODEL).id}")["outputPorts"]
    asset = next(p["backingAssetId"] for p in ports if p["portName"] == "order_lines")
    admin = Api(SIGNE, SLUG)
    admin.call("PUT", f"assets/{asset}/columns/{HIDDEN}", {"access": "hide"})
    try:
        less, listed = raw("GET", f"v1/models/{MODEL}", PETRA), raw("GET", "v1/models", PETRA)
        ok("a hidden column is not named to a reader", HIDDEN not in less.text and HIDDEN not in listed.text, less.text)
        left = next(m for m in listed.json()["models"] if m["name"] == MODEL)["left_out"]
        ok("but counted", left["columns"] == 1 and left["metrics"] > 0, left)
        ok("and it is another version for them", less.headers["etag"] != before.headers["etag"])
        ok("the owner still has it", HIDDEN in raw("GET", f"v1/models/{MODEL}", TILO).text)
        (folder / "files" / "less.semantic_model.yaml").write_text(less.text)
    finally:
        admin.call("PUT", f"assets/{asset}/columns/{HIDDEN}", {"access": None})
    ok("shown again, it is as before", raw("GET", f"v1/models/{MODEL}", PETRA).headers["etag"] == before.headers["etag"])


def on_record(since: str) -> None:
    events = Api(SIGNE, SLUG).get(f"audit-events?entityType=ossie-model&since={since}&limit=100")["items"]
    reads = [e for e in events if e["operation"] == "ossie.read"]
    ok("every read is on record", len({e["actor"] for e in reads}) == 3 and {e["entityName"] for e in reads} == {MODEL}, events)
    # What came with 304, and HEAD, handed out nothing: one read of colm's in `reading`.
    ok("the lists as well", any(e["operation"] == "ossie.list" for e in events), events)


def main(checkout: str | None) -> None:
    since = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    make_client(checkout)
    reading()
    refusing()
    people()
    on_record(since)
    said = subprocess.run(["bash", str(ROOT / "scripts/check-ossie-exports.sh"), *([checkout] if checkout else [])], text=True,
                          capture_output=True, env={**os.environ, "OSSIE_FILES": str(folder / "files")}, check=False)
    ok("upstream's validator accepts what was served", said.returncode == 0, said.stdout + said.stderr)
    print("    ", said.stdout.strip())


main(sys.argv[1] if len(sys.argv) > 1 else None)
print(f"\n{len(failed)} failed" if failed else "\nall ok")
sys.exit(1 if failed else 0)
