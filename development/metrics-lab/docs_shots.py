"""The pictures of the guides under apps/documentation/docs/semantic-layer.

    uv run --with playwright --with httpx --with pyarrow python development/metrics-lab/docs_shots.py [name …]

Publishes the lab's metrics with descriptions people would write, then takes
every picture in one size, so that they can be taken again when a page changes.
Needs `cwebp`. `ask-ai` asks a real model: DEEPINFRA_KEY and MODEL in .env.
"""

from __future__ import annotations

import subprocess
import sys
from collections.abc import Callable
from pathlib import Path

import ui_check as ui
from api_check import Product, model
from lab import COLM, PETRA, SIGNE, SLUG, TILO
from playwright.sync_api import Page, sync_playwright
from sc import Api

ROOT = Path(__file__).resolve().parents[2]
IMAGES = ROOT / "apps/documentation/docs/semantic-layer/images"
SAYS = {
    "net_revenue": "Net amount of all order lines, before returns.",
    "paid_revenue": "Net amount of paid order lines only, before returns.",
    "line_count": "How many order lines there are, whatever their status.",
    "basket": "Net amount per order, averaged over all orders.",
    "returned": "Amount paid back for returned goods.",
    "visits": "Visits to the shop, also those without an order.",
    "return_rate": "Share of the net revenue that is paid back.",
}


def publish(slug: str) -> None:
    product = Product(slug)
    held = product.draft()["semantics"]["tables"]
    wanted = model(product.port)
    for key, table in wanted["tables"].items():
        if held.get(key, {}).get("holds"):
            table["holds"] = held[key]["holds"]
    for metric in wanted["metrics"]:
        metric["description"] = SAYS[metric["name"]]
        if metric.get("unit") == "EUR":
            metric.update(format="currency", decimals=2, betterWhen="lower" if metric["name"] == "returned" else "higher")
    product.save(wanted)
    draft = product.check()
    assert draft["check"]["status"] == "passed", draft["check"]
    if draft["next"] and draft["next"]["changes"]:
        product.publish()


def take(page: Page, name: str, height: int | None = None) -> None:
    """One picture of the window, without the badge of the development server."""
    page.add_style_tag(content="nextjs-portal{display:none!important}")
    if height:
        page.set_viewport_size({"width": 1440, "height": height})
    page.wait_for_timeout(1200)
    png = ui.RUNS / f"docs-{name}.png"
    page.screenshot(path=str(png))
    subprocess.run(["cwebp", "-quiet", "-q", "84", str(png), "-o", str(IMAGES / f"{name}.webp")], check=True)
    print("  ", name)


def lists(page: Page) -> None:
    ui.open_product(page, "Shop numbers")
    page.get_by_test_id("metric-row-net_revenue").wait_for()
    take(page, "metrics-list", 860)


def refused(page: Page) -> None:
    ui.open_product(page, "File numbers")
    page.get_by_test_id("metric-readiness-refused").first.wait_for()
    page.wait_for_timeout(800)
    page.get_by_test_id("metric-open-net_revenue").click()
    page.get_by_test_id("metric-reason").wait_for()
    take(page, "metric-masked", 860)


def editor(page: Page) -> None:
    ui.open_product(page, "Shop numbers")
    page.get_by_test_id("metric-row-paid_revenue").wait_for()
    page.get_by_test_id("metric-more-paid_revenue").click()
    page.get_by_test_id("metric-edit").click()
    page.get_by_test_id("metric-editor").wait_for()
    take(page, "metric-editor", 1000)
    page.get_by_test_id("metric-check-run").click()
    page.wait_for_timeout(500)  # the value of an earlier check goes first
    page.locator("[data-testid=metric-check-run]:enabled").wait_for(timeout=60_000)
    page.get_by_test_id("metric-check-value").wait_for()
    page.set_viewport_size({"width": 1440, "height": 720})
    page.get_by_test_id("metric-check").scroll_into_view_if_needed()
    page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
    take(page, "metric-check")


def ask(page: Page) -> None:
    ui.open_product(page, "Shop numbers")
    page.get_by_test_id("metric-try-paid_revenue").click()
    page.get_by_test_id("metric-answer").wait_for(timeout=60_000)
    take(page, "try-it", 980)


def tables(page: Page) -> None:
    ui.open_product(page, "Shop numbers", "tab=metrics&view=tables")
    page.get_by_test_id("metric-tables-canvas").wait_for()
    page.set_viewport_size({"width": 1440, "height": 1180})
    page.reload()
    page.get_by_test_id("metric-tables-canvas").wait_for()
    take(page, "tables-and-keys")
    page.get_by_test_id("metric-tables-canvas").get_by_text("Customers", exact=True).first.click()
    page.get_by_test_id("metric-holds-customers").wait_for()
    take(page, "table-holds")


def files(page: Page) -> None:
    ui.open_product(page, "Shop numbers")
    page.get_by_test_id("dp-export-odps-btn").click()
    page.get_by_test_id("dp-odps-export-dialog").get_by_role("tab").nth(1).click()
    take(page, "standard-files", 900)


def objects(page: Page) -> None:
    page.goto(f"{ui.WEB}/{ui.WS}/glossary?tab=map&layout=model")
    page.get_by_test_id("model-object-customer").click()
    take(page, "model-view", 860)


def properties(page: Page) -> None:
    page.goto(f"{ui.WEB}/{ui.WS}/glossary?tab=map&layout=model")
    page.get_by_test_id("model-object-customer").click()
    page.get_by_test_id("model-rail").get_by_text("Open term").click()
    page.get_by_role("tab", name="Properties").click()
    take(page, "term-properties", 860)


def ai_env() -> dict[str, str]:
    lines = (ROOT / ".env").read_text().splitlines()
    return {k.strip(): v.strip().strip('"') for k, _, v in (line.partition("=") for line in lines)}


def ask_ai(page: Page) -> None:
    """Ask AI with a real model. The provider is removed from the lab again."""
    env, admin = ai_env(), Api(SIGNE, SLUG)
    before = admin.get("instance-settings").get("aiProviderConfigId")
    made = admin.post("ai-provider-configs", {
        "name": "DeepInfra", "provider": "OPENAI_COMPATIBLE", "model": env["MODEL"], "apiKey": env["DEEPINFRA_KEY"],
        "baseUrl": "https://api.deepinfra.com/v1/openai"})
    try:
        admin.call("PUT", "instance-settings", {"aiProviderConfigId": made["id"]})
        ui.open_product(page, "Shop numbers")
        page.get_by_test_id("embedded-assistant-launcher").click()
        page.get_by_test_id("assistant-input").fill(
            "Add a metric: how many different customers ordered something, counting paid order lines only.")
        page.get_by_test_id("assistant-input").press("Enter")
        page.get_by_test_id("assistant-proposal").wait_for(timeout=120_000)
        print("  ", page.get_by_test_id("assistant-message").last.inner_text().replace("\n", " | ")[:700])
        take(page, "ask-ai", 900)
    finally:
        admin.call("PUT", "instance-settings", {"aiProviderConfigId": before})
        admin.call("DELETE", f"ai-provider-configs/{made['id']}")


SHOTS: dict[str, tuple[str, Callable[[Page], None]]] = {
    "metrics-list": (COLM, lists), "metric-masked": (PETRA, refused), "metric-editor": (TILO, editor),
    "try-it": (COLM, ask), "tables-and-keys": (TILO, tables), "standard-files": (TILO, files),
    "model-view": (SIGNE, objects), "term-properties": (SIGNE, properties),
    "ask-ai": (TILO, ask_ai),
}


def main() -> None:
    wanted = sys.argv[1:] or list(SHOTS)
    IMAGES.mkdir(parents=True, exist_ok=True)
    for slug in ("shop_numbers", "file_numbers"):
        publish(slug)
    failed = 0
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=ui.BROWSER)
        for name in wanted:
            user, work = SHOTS[name]
            state = ui.RUNS / f"{user}.json"
            context = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2,
                                          storage_state=str(state) if state.exists() else None)
            context.add_init_script("localStorage.setItem('theme', 'light')")
            try:
                work(ui.session(context, user))
            except Exception as error:  # noqa: BLE001 - the others are still wanted
                failed += 1
                print("  !", name, str(error)[:300])
            context.close()
        browser.close()
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
