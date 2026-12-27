"""The Ossie files of a Data Product and of the glossary, as each kind of reader.

    ./run.sh ossie_check.py [ossie-checkout]

Hides the column `net_amount` from readers for a moment, compares what the
owner and a reader get, and runs upstream's validator over every file. Without
a local clone of github.com/apache/ossie the validator is fetched.
"""

from __future__ import annotations

import io
import os
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path
from typing import Any

from api_check import Product, failed, ok
from lab import EDDA, PETRA, SIGNE, SLUG, TILO
from sc import Api, ApiError

ROOT = Path(__file__).resolve().parents[2]
HIDDEN = "net_amount"
product = Product("shop_numbers")
admin = Api(SIGNE, SLUG)
folder = Path(tempfile.mkdtemp(prefix="ossie-"))


def files(who: str, **query: str) -> dict[str, Any]:
    asked = "&".join(f"{key}={value}" for key, value in query.items())
    return dict(Api(who, SLUG).get(f"data-products/{product.id}/ossie?{asked}"))


def bundle(who: str) -> dict[str, str]:
    response = Api(who, SLUG).raw("GET", f"data-products/{product.id}/bundle")
    response.raise_for_status()
    packed = zipfile.ZipFile(io.BytesIO(response.content))
    unpacked = {name: packed.read(name).decode() for name in packed.namelist()}
    for name, text in unpacked.items():
        target = folder / who / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text)
    return unpacked


def hide(access: str | None) -> None:
    ports = product.owner.get(f"data-products/{product.id}")["outputPorts"]
    asset = next(p["backingAssetId"] for p in ports if p["portName"] == "order_lines")
    admin.call("PUT", f"assets/{asset}/columns/{HIDDEN}", {"access": access})


def main(checkout: list[str]) -> None:
    before = files(PETRA)
    ok("a reader who sees every column misses nothing", not any(before["leftOut"].values()), before["leftOut"])
    ok("three files", [f["kind"] for f in before["files"]] == ["semantic_model", "ontology", "mapping"], before["files"])
    hide("hide")
    try:
        owner, reader = files(TILO), files(PETRA)
        ok("the owner still has the column", HIDDEN in owner["files"][0]["yaml"] and not owner["leftOut"]["columns"], owner)
        ok("a reader's files do not name it", HIDDEN not in str(reader), reader)
        left = reader["leftOut"]
        ok("they count it, and the four metrics that need it", (left["columns"], left["metrics"]) == (1, 4), left)
        ok("the other metrics stay", "line_count" in reader["files"][0]["yaml"], reader)
        packed = bundle(PETRA)
        ok("nor does anything in the ZIP", HIDDEN not in str(packed), [n for n, t in packed.items() if HIDDEN in t])
        ok("the ZIP has the Ossie files", {f["path"] for f in reader["files"]} <= set(packed), list(packed))
        ok("and the ODPS file points at the model", "semantics/shop_numbers.semantic_model.yaml" in packed["product.odps.yaml"],
           packed["product.odps.yaml"])
        ok("the owner's ZIP has it all", HIDDEN in str(bundle(TILO)))
        try:
            files(EDDA)
            ok("without access to the workspace there is no file", False)
        except ApiError as error:
            ok("without access to the workspace there is no file", error.status in (403, 404), error)
    finally:
        hide(None)
    ok("shown again, it is back", files(PETRA)["files"] == before["files"])

    old = files(TILO, format="0.1")
    ok("0.1.1 has the model alone", [f["kind"] for f in old["files"]] == ["semantic_model"]
       and old["files"][0]["yaml"].startswith("version: 0.1.1\n"), old)
    ok("with other tables' metrics written out", "AGG(" not in old["files"][0]["yaml"], old["files"][0]["yaml"])
    try:
        files(TILO, version="1.0.0")
        ok("a retired version gives no file", False)
    except ApiError as error:
        ok("a retired version gives no file", error.status == 409, error)

    glossary = admin.raw("GET", "glossary/export?format=ossie")
    ok("the glossary as Ossie", glossary.status_code == 200 and "- name: OrderLine\n" in glossary.text, glossary.text)
    (folder / "glossary.ontology.yaml").write_text(glossary.text)
    said = subprocess.run(["bash", str(ROOT / "scripts/check-ossie-exports.sh"), *checkout], text=True, capture_output=True,
                          env={**os.environ, "OSSIE_FILES": str(folder)}, check=False)
    ok("upstream's validator accepts every file", said.returncode == 0, said.stdout + said.stderr)
    print("    ", said.stdout.strip())


main(sys.argv[1:])
sys.exit(1 if failed else 0)
