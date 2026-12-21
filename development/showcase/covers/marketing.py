"""Draws a workspace's cover for its classifyre.com case page, in English and German
(16:9, the look of the other case covers: dotted paper, inked boxes).

    cd development/showcase/covers && uv run -q --with playwright --with pillow python marketing.py [slug…]

Writes apps/marketing/static/blog/assets/showcase/covers/<slug>-en.webp and -de.webp.
"""

from __future__ import annotations

import io
import sys
from html import escape
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

OUT = Path(__file__).resolve().parents[3] / "apps" / "marketing" / "static" / "blog" / "assets" / "showcase" / "covers"
# slug → locale → (exhibit, headline, inputs, rule, outcome)
COVERS: dict[str, dict[str, tuple[str, str, list[str], str, str]]] = {
    "data-products": {
        "en": ("Data products", "Data products with an owner, a version and a contract",
               ["Shop & dbt marts", "Payments", "Web events"], "Owners approve, masks stay", "BI, SQL & AI agents"),
        "de": ("Datenprodukte", "Datenprodukte mit Eigentümer, Version und Vertrag",
               ["Shop & dbt-Marts", "Zahlungen", "Web-Events"], "Eigentümer stimmen zu, Masken bleiben",
               "BI, SQL & KI-Agenten"),
    },
}
TAG = {"en": "Live showcase", "de": "Live-Showcase"}
CSS = """
@import url('https://fonts.googleapis.com/css2?family=League+Gothic&family=IBM+Plex+Mono:wght@700&display=block');
*{box-sizing:border-box;margin:0}
body{width:1280px;height:720px;padding:56px 60px;display:flex;flex-direction:column;color:#0a0a0a;
  font-family:'IBM Plex Mono',monospace;font-weight:700;
  background:#f5f5f5 radial-gradient(#d4d4d4 1.2px,transparent 1.2px) 0 0/24px 24px}
.top{display:flex;justify-content:space-between;align-items:flex-start}
.mark{background:#b7ff00;border:3px solid #0a0a0a;box-shadow:5px 5px 0 #0a0a0a;padding:8px 18px;font-size:22px;
  letter-spacing:.2em;text-transform:uppercase}
.tag{background:#fff;border:3px solid #0a0a0a;padding:8px 14px;font-size:19px;letter-spacing:.14em;text-transform:uppercase;margin-top:6px}
h1{font:400 92px/1 'League Gothic',sans-serif;text-transform:uppercase;margin:34px 0 0;max-width:900px;text-wrap:balance}
.row{margin-top:auto;display:grid;grid-template-columns:388px 44px 352px 44px 1fr;align-items:stretch}
.in{display:flex;flex-direction:column;gap:12px}
.in b,.box{border:4px solid #0a0a0a;border-radius:3px;background:#fff;box-shadow:5px 5px 0 #0a0a0a;font-size:23px;line-height:1.2}
.in b{padding:12px 16px}
.box{display:flex;align-items:center;justify-content:center;text-align:center;padding:12px 22px}
.rule{background:#0a0a0a;color:#f5f5f5;box-shadow:5px 5px 0 #b7ff00}
.ok{background:#b7ff00}
.arrow{display:flex;align-items:center}.arrow:before{content:'';width:100%;height:4px;background:#0a0a0a}
"""


def page(slug: str, locale: str) -> str:
    exhibit, headline, inputs, rule, outcome = COVERS[slug][locale]
    boxes = "".join(f"<b>{escape(i)}</b>" for i in inputs)
    return (f"<!doctype html><meta charset=utf-8><style>{CSS}</style>"
            f"<div class=top><div class=mark>{escape(exhibit)}</div><div class=tag>{escape(TAG[locale])}</div></div>"
            f"<h1>{escape(headline)}</h1>"
            f"<div class=row><div class=in>{boxes}</div><div class=arrow></div><div class='box rule'>{escape(rule)}</div>"
            f"<div class=arrow></div><div class='box ok'>{escape(outcome)}</div></div>")


with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome")
    tab = browser.new_page(viewport={"width": 1280, "height": 720})
    for slug in sys.argv[1:] or COVERS:
        for locale in COVERS[slug]:
            tab.set_content(page(slug, locale), wait_until="networkidle")
            tab.evaluate("document.fonts.ready")
            if tab.evaluate("document.body.scrollHeight > 720 || document.body.scrollWidth > 1280"):
                print("does not fit:", slug, locale)
            target = OUT / f"{slug}-{locale}.webp"
            Image.open(io.BytesIO(tab.screenshot())).save(target, "WEBP", quality=88, method=6)
            print("wrote", target)
    browser.close()
