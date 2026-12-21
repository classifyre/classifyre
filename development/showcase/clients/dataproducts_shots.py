"""Screenshots of the Data Products workspace for its classifyre.com case page,
as the people they are about (1440×900, like the other case screens).

    cd development/showcase && uv run -q --with playwright --with pillow --with httpx --with pyarrow \
        python clients/dataproducts_shots.py [name…]

Writes apps/marketing/static/blog/assets/showcase/screens/data-products-<name>.webp,
and out/shots/<name>.png to look at first.
"""

from __future__ import annotations

import io
import os
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import Page, sync_playwright

KIT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KIT / "setup"))
sys.path.insert(0, str(KIT / "clients"))
from sc import ADMIN, PASSWORD, Api  # noqa: E402

WEB = os.environ.get("WEB_URL", "http://mac.local:3000")
WS = "data-products"
SCREENS = KIT.parents[1] / "apps" / "marketing" / "static" / "blog" / "assets" / "showcase" / "screens"
LOOK = KIT / "out" / "shots"
LOOK.mkdir(parents=True, exist_ok=True)
api = Api(ADMIN, WS)


def product_id(slug: str) -> str:
    return str(api.get(f"data-products/{slug}")["id"])


# name → (person, path, text that must be on the page)
SHOTS = {
    "storefront": (ADMIN, "data-products", "Customer 360"),
    "versions": ("clara.hofer", "data-products/{customer_360}?tab=versions", "2.0.0"),
    "health": ("tobias.hagen", "data-products/{inventory_health}", "Degraded"),
    "metabase": ("metabase", "", "Orders per month"),  # clients/metabase_setup.py, port-forward on 3032
}
METABASE = "http://127.0.0.1:3032"


def metabase(page: Page) -> None:
    """Ana's dashboard in Metabase, signed in with the session the setup script uses."""
    import httpx

    from metabase_setup import EMAIL, PASSWORD as MB_PASSWORD
    session = httpx.post(f"{METABASE}/api/session", json={"username": EMAIL, "password": MB_PASSWORD}).json()["id"]
    page.context.add_cookies([{"name": "metabase.SESSION", "value": session, "url": METABASE}])
    board = next(d for d in httpx.get(f"{METABASE}/api/dashboard", headers={"X-Metabase-Session": session}).json()
                 if d["name"] == "Bergfeld — Data Products")
    page.goto(f"{METABASE}/dashboard/{board['id']}")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(6000)


def sign_in(page: Page, user: str) -> None:
    page.context.clear_cookies()
    page.goto(f"{WEB}/{WS}")
    page.wait_for_load_state("networkidle")
    if page.locator("#username").count() == 0:
        page.get_by_text("Sign in", exact=True).first.click()
        page.wait_for_selector("#username", timeout=30000)
    page.fill("#username", user)
    if page.locator("#password").count() == 0:
        page.click("#kc-login")
        page.wait_for_selector("#password", timeout=30000)
    page.fill("#password", PASSWORD)
    page.click("#kc-login")
    page.wait_for_url(f"{WEB}/**", timeout=60000)
    page.wait_for_load_state("networkidle")


def main() -> None:
    wanted = sys.argv[1:] or list(SHOTS)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        signed_in = None
        for name in wanted:
            who, path, expect = SHOTS[name]
            if who == "metabase":
                metabase(page)
            elif who != signed_in:
                sign_in(page, who)
                signed_in = who
            if who != "metabase":
                for slug in ("customer_360", "inventory_health", "daily_revenue_mart"):
                    path = path.replace("{" + slug + "}", product_id(slug)) if "{" + slug + "}" in path else path
                page.goto(f"{WEB}/en/{WS}/{path}")
                page.wait_for_load_state("networkidle")
                page.add_style_tag(content="nextjs-portal{display:none!important}")  # the dev server's badge
                page.wait_for_timeout(2500)
            shown = expect.lower() in page.inner_text("body").lower()
            png = page.screenshot()
            (LOOK / f"{name}.png").write_bytes(png)
            Image.open(io.BytesIO(png)).save(SCREENS / f"data-products-{name}.webp", "WEBP", quality=86, method=6)
            print(f"{'ok  ' if shown else 'MISS'} {name}: {who} {page.url} ({expect!r} {'shown' if shown else 'not shown'})")
        browser.close()


if __name__ == "__main__":
    main()
