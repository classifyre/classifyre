"""Opens every case once as the admin, so its board is arranged, saved and drawn on the case card.

    WEB=http://localhost:3000 uv run --with playwright,httpx,pyarrow,pillow python boards.py [slug…]
"""

from __future__ import annotations

import os
import sys

from playwright.sync_api import Page, sync_playwright
from sc import ADMIN, PASSWORD, Api, Workspace

WEB = os.environ.get("WEB", "http://localhost:3000")
SLUGS = sys.argv[1:] or [n["slug"] for n in Api(ADMIN, None).get("namespaces") if n.get("public")]


def sign_in(page: Page) -> None:
    page.goto(f"{WEB}/auth/login/?returnTo=%2F", timeout=90_000)
    page.wait_for_selector("#username", timeout=60_000)
    page.fill("#username", ADMIN)
    if page.locator("#password").count() == 0:
        page.click("#kc-login")
        page.wait_for_selector("#password", timeout=30_000)
    page.fill("#password", PASSWORD)
    page.click("#kc-login")
    page.wait_for_url(f"{WEB}/**", timeout=60_000)


with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome")
    page = browser.new_page(viewport={"width": 1600, "height": 1000})
    sign_in(page)
    for slug in SLUGS:
        for case in Workspace._items(Api(ADMIN, slug).get("cases")):
            if case.get("kind") == "DATA_REQUEST":
                continue
            saved: list[int] = []
            page.on("response", lambda r, s=saved: s.append(r.status) if "/board/thumbnail" in r.url else None)
            page.goto(f"{WEB}/{slug}/cases/{case['id']}", timeout=120_000)
            for _ in range(60):
                page.wait_for_timeout(1000)
                if saved:
                    break
            print(slug, "·", case["title"], "· thumbnail", saved or "not saved")
            if shots := os.environ.get("SHOTS"):
                page.screenshot(path=f"{shots}/board-{slug}-{case['id'][:4]}.png")
    browser.close()
