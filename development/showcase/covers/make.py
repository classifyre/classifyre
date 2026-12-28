"""Draws the workspace covers (16:8.5), in the website's style.

    cd development/showcase/covers && uv run -q --with playwright python make.py [slug…]
"""

from __future__ import annotations

import sys
from html import escape
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).parent
# slug → (exhibit, headline, rows); a row is (inputs, rule, outcome, tone)
COVERS: dict[str, tuple[str, str, list[tuple[list[str], str, str, str]]]] = {
    "crm-revenue-governance": ("CRM governance", "Salesforce reports without exposing customer data", [
        (["Salesforce", "Billing", "Product usage"], "Customer data masked", "Renewal report", "ok")]),
    "approve-by-exception": ("Access governance", "Who may read which data, and for how long", [
        (["Masked data"], "Rules are met", "Access, with end date", "ok"), (["Clear data"], "Needs a reason", "A person decides", "stop")]),
    "multi-entity-reporting": ("Finance reporting", "One revenue report for three countries", [
        (["Austria · ERP", "Germany · Portal", "UK · old CRM"], "Data stays where it is", "One group report", "ok")]),
    "zero-copy-data-sharing": ("Data sharing", "Share live data with partners, not files", [
        (["Shipments", "Claims", "Members"], "Own rows only, names masked", "Partner & auditor", "ok")]),
    "ai-agent-data-access": ("AI governance", "Control what AI assistants may read", [
        (["Support tickets"], "E-mails & IBANs removed", "AI may read", "ok"), (["Salaries"], "Restricted", "AI may not read", "stop")]),
    "mcp-for-every-team": ("MCP governance", "Claude, ChatGPT and Copilot on one MCP server", [
        (["IT · Claude Code", "Sales · ChatGPT", "Owners · Copilot"], "Each person's own rights", "Only what they may see", "ok")]),
    "sensitive-data-leak-triage": ("Data discovery", "Find personal data and passwords in files", [
        (["Shared folders", "Wiki pages", "Databases"], "Scanned & classified", "Case with evidence", "stop")]),
    "dach-betriebsrat-dsgvo-bi": ("HR governance", "HR reports without names or salaries", [
        (["HR system", "Absences", "Excel lists"], "Salaries locked, IDs hashed", "Report per team", "ok")]),
    "dach-supplier-insolvency-nis2": ("Supplier risk", "See which suppliers are at risk", [
        (["Payments", "Contracts", "Company register"], "Joined live", "Supplier watchlist", "stop")]),
    "open-lakehouse-multi-source": ("Data catalog", "One set of access rules for every data source", [
        (["Delta", "Iceberg", "DuckLake", "Parquet", "Lance", "Paimon"], "One catalog, one set of masks", "SQL & findings", "ok"),
        (["PostgreSQL", "S3", "Azure", "Databricks", "Python API", "Avro"], "", "", "ok")]),
    "file-formats": ("File discovery", "Personal data and keys in every kind of file", [
        (["PDF", "Word", "Excel", "PowerPoint", "E-mail", "Scans", "Audio", "Video", "Parquet", "Delta", "Archives", "Maps"],
         "Read, transcribed, scanned", "Findings & SQL", "stop")]),
    "data-products": ("Data Products", "Company numbers with an owner, versions and a contract", [
        (["Shop & dbt marts", "Payments", "Web events"], "Owners approve, columns masked", "BI tools & AI agents", "ok")]),
    "data-product-examples": ("Data Products", "Learn Data Products from SELECT to Spark", [
        (["SQL", "dbt", "Iceberg", "Delta", "Python", "Spark", "Joins", "Views", "Forecasts", "ML", "Metrics", "APIs"],
         "Built and explained", "46 products to open", "ok")]),
}
GRID = ("open-lakehouse-multi-source", "file-formats", "data-product-examples")
CSS = """
@import url('https://fonts.googleapis.com/css2?family=League+Gothic&family=Archivo+Black&family=JetBrains+Mono:wght@700&display=block');
*{box-sizing:border-box;margin:0}
body{width:1280px;height:680px;background:#f5f5f5;color:#0a0a0a;padding:56px 60px;display:flex;flex-direction:column;font-family:'JetBrains Mono',monospace;font-weight:700}
.mark{align-self:flex-start;background:#b7ff00;padding:9px 18px;font-size:24px;letter-spacing:.2em;text-transform:uppercase}
h1{font:400 104px/.95 'League Gothic',sans-serif;text-transform:uppercase;margin:24px 0 0;max-width:1160px;text-wrap:balance}
.rows{margin-top:auto;display:flex;flex-direction:column;gap:20px}
.row{display:grid;grid-template-columns:400px 44px 1fr 44px 320px;align-items:stretch}
.in{display:flex;flex-direction:column;gap:10px;justify-content:center}
.in b,.box{border:4px solid #0a0a0a;border-radius:4px;background:#fff;font-size:27px;line-height:1.15;padding:11px 16px}
.box{display:flex;align-items:center;justify-content:center;text-align:center;min-height:78px}
.rule{background:#0a0a0a;color:#f5f5f5}
.ok{background:#b7ff00}.stop{background:#ff2b2b;color:#fff;border-color:#0a0a0a}
.arrow{display:flex;align-items:center;justify-content:center}
.arrow:before{content:'';width:100%;height:4px;background:#0a0a0a}
.grid{display:grid;grid-template-columns:repeat(6,1fr);gap:14px}.grid b{border:4px solid #0a0a0a;border-radius:4px;background:#fff;font-size:24px;padding:16px 4px;text-align:center}
.wide{margin-top:4px;display:grid;grid-template-columns:1fr 44px 400px}
"""


def page(slug: str) -> str:
    exhibit, headline, rows = COVERS[slug]
    if slug in GRID:
        cells = "".join(f"<b>{escape(name)}</b>" for inputs, *_ in rows for name in inputs)
        _, rule, outcome, tone = rows[0]
        body = (f"<div class=grid>{cells}</div><div class=wide><div class='box rule'>{escape(rule)}</div><div class=arrow></div>"
                f"<div class='box {tone}'>{escape(outcome)}</div></div>")
    else:
        body = "".join(
            f"<div class=row><div class=in>{''.join(f'<b>{escape(i)}</b>' for i in inputs)}</div><div class=arrow></div>"
            f"<div class='box rule'>{escape(rule)}</div><div class=arrow></div><div class='box {tone}'>{escape(outcome)}</div></div>"
            for inputs, rule, outcome, tone in rows)
    return (f"<!doctype html><meta charset=utf-8><style>{CSS}</style><div class=mark>{escape(exhibit)}</div>"
            f"<h1>{escape(headline)}</h1><div class=rows>{body}</div>")


with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome")
    tab = browser.new_page(viewport={"width": 1280, "height": 680})
    for slug in sys.argv[1:] or COVERS:
        tab.set_content(page(slug), wait_until="networkidle")
        tab.evaluate("document.fonts.ready")
        if tab.evaluate("document.body.scrollHeight > 680 || document.body.scrollWidth > 1280"):
            print("does not fit:", slug)
        tab.screenshot(path=str(HERE / f"{slug}.png"))
    browser.close()
