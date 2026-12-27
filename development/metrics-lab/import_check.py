"""Ossie files in, as drafts: metrics into shop_numbers, business objects into a glossary.

    ./run.sh import_check.py [metrics] [glossary] [hostile]

The metrics go into the draft of `shop_numbers` and are discarded again. The
example ontology of the PRD goes into a workspace of its own, which is made on
the first run; everything the file brought there before is deleted first.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

import yaml
from api_check import Product, failed, ok
from lab import PETRA, SIGNE, SLUG, TILO, sc
from sc import Api, ApiError

ROOT = Path(__file__).resolve().parents[2]
# A local clone of github.com/apache/ossie; without one its validator is fetched.
CHECKOUT = [os.environ["OSSIE_CHECKOUT"]] if "OSSIE_CHECKOUT" in os.environ else []
EXAMPLES = ROOT / "docs/prd/semantic_layer/examples"
FRESH = "metrics-lab-import"
IRI = "https://example.com/voc#"


def by_name(document: dict[str, Any], part: str) -> dict[str, Any]:
    return {**document, part: sorted(document[part], key=lambda one: str(one["name"]))}


def refusal(call: Any) -> dict[str, Any]:
    try:
        return {"accepted": call()}
    except ApiError as error:
        body = json.loads(error.text) if error.text.startswith("{") else {"message": error.text}
        return {"status": error.status, **body}


# ── metrics ─────────────────────────────────────────────────────────────────


class Imports:
    def __init__(self, who: str = TILO) -> None:
        self.product = Product("shop_numbers")
        self.api = Api(who, SLUG)

    def send(self, *texts: str, **more: Any) -> dict[str, Any]:
        return dict(self.api.post(f"data-products/{self.product.id}/semantics/import", {
            "draftVersion": self.product.draft()["draftVersion"],
            "files": [{"name": f"{at}.yaml", "content": text} for at, text in enumerate(texts)], **more}))

    def files(self, query: str = "") -> list[str]:
        return [f["yaml"] for f in self.product.owner.get(f"data-products/{self.product.id}/ossie{query}")["files"]]

    def discard(self) -> None:
        draft = self.product.draft()
        if draft["hasDraft"]:
            self.product.owner.call(
                "DELETE", f"data-products/{self.product.id}/semantics/draft?draftVersion={draft['draftVersion']}")


def actions(report: dict[str, Any]) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for item in report["items"]:
        out.setdefault(item["action"], []).append(f"{item['what']} {item['name']}")
    return out


def model_with(sql: str, **more: Any) -> str:
    return yaml.safe_dump({
        "version": "0.3.0.dev0", "name": "other", "datasets": [{
            "name": "fct_orders", "source": "warehouse.public.fct_orders", "primary_key": ["order_line_id"],
            "metrics": [{"name": "TotalNet", "expression": {"sql": sql}}]}], **more})


def metrics() -> None:
    lab = Imports()
    lab.discard()
    before = lab.product.draft()
    files = lab.files()
    report = lab.send(*files, existing="replace")
    ok("its own files say nothing new", set(actions(report)) == {"equal"}, actions(report))
    old = lab.send(*lab.files("?format=0.1"), existing="replace")
    changed = {name for action, names in actions(old).items() if action != "equal" for name in names}
    ok("nor does the 0.1.1 file, but for the metric it writes out", changed <= {"metric Return rate"}, actions(old))
    ok("looking wrote nothing", lab.product.draft() == before)

    lab.product.save({"tables": {}, "links": [], "metrics": []})
    try:
        report = lab.send(*files, apply=True)
        ok("into an empty draft, everything is new", set(actions(report)) == {"new"}, actions(report))
        published = before["semantics"]
        got = report["draft"]["semantics"]
        for part, key in (("metrics", "name"), ("links", "from")):
            plain = [{one[key]: {k: v for k, v in one.items() if k not in ("id", "sql", "uses", "hashSafe")}
                      for one in semantics[part]} for semantics in (published, got)]
            ok(f"the same {part} as before", plain[0] == plain[1], plain)
        checked = lab.product.check()
        ok("the check passes", checked["check"]["status"] == "passed", checked["check"])

        sql = "SUM(net_amount) / COUNT(DISTINCT order_id)"
        report = lab.send(model_with(sql))
        ok("a table nobody knows is asked for", report["tables"][0]["matchedBy"] is None, report)
        port = {"fct_orders": lab.product.port["order_lines"]}
        report = lab.send(model_with(sql), tables=port, apply=True)
        ok("and taken where somebody says", actions(report).get("new") == ["metric TotalNet"], actions(report))
        other = model_with("x")
        other = other.replace("sql: x", "nonportable_dialects: [{dialect: SNOWFLAKE, expression: ZEROIFNULL(SUM(x))}]")
        report = lab.send(other, tables=port, existing="replace", apply=True)
        ok("a formula of another system waits to be written", "rewrite" in actions(report), actions(report))
        codes = {p["code"] for p in report["draft"]["problems"]}
        ok("and keeps it from being published", "formula_missing" in codes, codes)
        report = lab.send(model_with("(SELECT COUNT(*) FROM read_csv('/etc/passwd'))"), tables=port, existing="replace",
                          apply=True)
        checked = lab.product.check()
        ok("a forbidden function comes no further than the check", checked["check"]["status"] == "failed", checked["check"])
        ok("which does not run it", "root:" not in str(checked), checked["check"])
        ok("publishing is refused", refusal(lab.product.publish).get("status") in (400, 409))
    finally:
        lab.discard()
    ok("the draft is gone, readers never saw it", lab.product.draft()["semantics"] == before["semantics"])


def hostile() -> None:
    lab = Imports()
    def why(text: str) -> tuple[Any, Any]:
        started = time.time()
        answer = refusal(lambda: lab.send(text))
        ok(f"  within five seconds ({time.time() - started:.1f})", time.time() - started < 5)
        return answer.get("status"), answer.get("code")

    ok("a YAML bomb", why("a: &a [x]\nb: &b [*a, *a]\nc: [*b, *b]") == (400, "not_yaml"))
    ok("a custom tag", why("a: !!python/object/apply:os.system [id]") == (400, "not_yaml"))
    ok("endless nesting", why("[" * 200_000) == (400, "not_yaml"))
    many = "".join(f"- {{name: m{at}, expression: {{sql: COUNT(*)}}}}\n" for at in range(100_000))
    head = "version: 0.3.0.dev0\nname: x\ndatasets: [{name: a, source: a.b.c}]\nmetrics:\n"
    ok("100,000 metrics", why(head + many) == (400, "too_large"))
    ok("more than 5 MB", why("#" * (5 * 1024 * 1024 + 1)) == (400, "too_large"))
    ok("an old version", why("version: 0.1.1\nsemantic_model: [{name: x, datasets: []}]") == (400, "old_version"))
    ok("another file", why("apiVersion: v3") == (400, "not_ossie"))
    reader = Imports(PETRA)
    seen = refusal(lambda: reader.send(head + "- {name: a, expression: {sql: COUNT(*)}}"))
    ok("a reader may not import", seen.get("status") == 403, seen)


# ── business objects ────────────────────────────────────────────────────────


def fresh() -> Api:
    root = Api(SIGNE, None)
    if not any(one["slug"] == FRESH for one in root.get("namespaces")):
        root.post("namespaces", {"name": "Fennmark Supply · Import", "slug": FRESH,
                                 "description": "A glossary that starts from a file.",
                                 "ownerGroupId": sc.groups()["/data-platform"]})
    api = Api(SIGNE, FRESH)
    for _ in range(60):
        if api.raw("GET", "glossary/schemes").status_code == 200:
            break
        time.sleep(2)
    return api


def terms(api: Api) -> list[dict[str, Any]]:
    model = api.get("glossary/model")
    return [*model["objects"], *model["valueTypes"]]


def clear(api: Api) -> None:
    for one in api.get("glossary/model")["objects"]:
        api.raw("POST", f"glossary/{one['id']}/unapprove", json={})
        for own in one["properties"]:
            api.raw("DELETE", f"glossary/terms/{one['key']}/properties/{own['id']}")
    for one in terms(api):
        api.raw("DELETE", f"glossary/{one['id']}")
    ok("the glossary starts empty", terms(api) == [], terms(api))


def approve(api: Api) -> None:
    for one in terms(api):
        if not one.get("properties") and one["status"] == "DRAFT":
            api.post(f"glossary/{one['id']}/approve", {})
    objects = [one for one in terms(api) if one.get("properties")]
    for one in objects:
        api.post(f"glossary/{one['id']}/approve", {})
    # Approving an object approves what identifies it, and nothing else.
    for one in api.get("glossary/model")["objects"]:
        for own in one["properties"]:
            if own["status"] == "DRAFT":
                api.post("glossary/proposals/decide", {"kind": "PROPERTY", "id": f"draft:{own['id']}", "decision": "accept"})


def glossary() -> None:
    api = fresh()
    clear(api)
    text = (EXAMPLES / "commerce.ontology.yaml").read_text()

    def send(content: str, dry: bool, **more: Any) -> dict[str, Any]:
        return dict(api.post("glossary/import", {"format": "ossie", "content": content, "dryRun": dry, **more}))

    dry = send(text, True)
    ok("a check counts six terms and five properties",
       (dry["counts"]["create"], dry["counts"]["propertiesCreated"]) == (6, 5), dry)
    ok("and writes nothing", terms(api) == [], terms(api))
    done = send(text, False)
    ok("the import does the same", done["counts"] == {**dry["counts"], "relationsCreated": 0}, done["counts"])
    found = terms(api)
    ok("everything is a draft", len(found) == 6 and {one["status"] for one in found} == {"DRAFT"}, found)
    again = send(text, True)
    ok("a second time there is nothing to do", (again["counts"]["create"], again["counts"]["propertiesCreated"]) == (0, 0), again)
    approve(api)
    out = yaml.safe_load(api.raw("GET", "glossary/export?format=ossie&schemeId=commerce").text)
    ok("approved and exported, it is the same file", by_name(out, "concepts") == by_name(yaml.safe_load(text), "concepts"), out)

    foreign = yaml.safe_dump({"version": "0.3.0.dev0", "name": "Air traffic", "prefixes": {"ex": IRI}, "concepts": [
        {"name": "Latitude", "type": "ValueType", "extends": ["Decimal"], "requires": ["Latitude <= 90"]},
        {"name": "Airport", "type": "EntityType", "iri": "ex:Airport", "identify_by": ["code"], "relationships": [
            {"name": "code", "roles": [{"concept": "String"}], "multiplicity": "OneToOne", "verbalizes": ["{Airport} has {String}"]},
            {"name": "latitude", "roles": [{"concept": "Latitude"}], "multiplicity": "ManyToOne", "derived_by": ["x == 1"],
             "verbalizes": ["{Airport} is at {Latitude}"]},
            {"name": "is_closed", "verbalizes": ["{Airport} is closed"]}]},
        {"name": "Customer", "type": "ValueType", "extends": ["String"], "iri": "../../etc/passwd"}]})
    dry = send(foreign, True)
    conflict = [one for one in dry["items"] if one["action"] == "conflict"]
    ok("an object is not turned into a value type", [one["term"] for one in conflict] == ["Customer"], dry["items"])
    send(foreign, False)
    airport = api.get("glossary/terms/airport/properties")
    latitude = next(own for own in airport["properties"] if own["name"] == "latitude")
    ok("rules are kept to be read", latitude["rules"] == ["x == 1"] and airport["rules"] == ["{Airport} is closed"], airport)
    ok("and not run by anybody", latitude["readsAs"] == "Airport is at Latitude", latitude)
    approve(api)
    out = yaml.safe_load(api.raw("GET", "glossary/export?format=ossie&schemeId=air-traffic").text)
    written = next(one for one in out["concepts"] if one["name"] == "Airport")
    ok("the export has them again", "derived_by" in str(written) and written["iri"] == f"{IRI}Airport", out)
    with tempfile.TemporaryDirectory() as folder:
        for one in ("commerce", "air-traffic"):
            text = api.raw("GET", f"glossary/export?format=ossie&schemeId={one}").text
            (Path(folder) / f"{one}.ontology.yaml").write_text(text)
        said = subprocess.run(["bash", str(ROOT / "scripts/check-ossie-exports.sh"), *CHECKOUT], text=True,
                              capture_output=True, env={**os.environ, "OSSIE_FILES": folder}, check=False)
        ok("upstream's validator accepts both", said.returncode == 0, said.stdout + said.stderr)
    answer = refusal(lambda: send((EXAMPLES / "orders.semantic_model.yaml").read_text(), True))
    ok("a file with metrics belongs elsewhere", answer.get("code") == "other_kind", answer)
    clear(api)


if __name__ == "__main__":
    steps = {"metrics": metrics, "glossary": glossary, "hostile": hostile}
    for name in sys.argv[1:] or steps:
        steps[name]()
    print(f"\n{len(failed)} failed" if failed else "\nall ok")
    sys.exit(bool(failed))
