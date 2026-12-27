"""The Metrics tab in a real browser, as the people of the lab.

    uv run --with playwright --with httpx python development/metrics-lab/ui_check.py [step …]

Screenshots go to development/metrics-lab/.runs/. Every step says what it saw, and
a missing element fails it.
"""

from __future__ import annotations

import os
import subprocess
import re
import sys
from collections.abc import Callable
from pathlib import Path

import httpx
from playwright.sync_api import BrowserContext, Page, expect, sync_playwright

WEB = os.environ.get("LAB_WEB", "http://mac.local:3000")
WS = "metrics-lab"
PASSWORD = os.environ.get("LAB_PASSWORD", "Metrics-Lab-2026")
RUNS = Path(__file__).resolve().parent / ".runs"
RUNS.mkdir(exist_ok=True)
TILO, PETRA, COLM, NOOR = "tilo.brackmann", "petra.iversen", "colm.hadley", "noor.beekman"

# The newest browser Playwright has here, so that a run downloads nothing.
FOUND = sorted((Path.home() / "Library/Caches/ms-playwright").glob("chromium_headless_shell-*/*/chrome-headless-shell"))
BROWSER = str(FOUND[-1]) if FOUND else None

expect.set_options(timeout=15_000)
problems: list[str] = []


def sign_in(page: Page, user: str) -> None:
    page.goto(f"{WEB}/{WS}/data-products")
    # The account button is there while the page loads; the initials come with a session.
    button = page.get_by_test_id("sign-in")
    account = page.get_by_test_id("account-menu").filter(has_text=re.compile(r"\w"))
    page.locator("#username").or_(button).or_(account).first.wait_for(timeout=30_000)
    if account.count():
        return  # the stored session still holds
    if button.count():
        button.first.click()
    page.wait_for_selector("#username", timeout=30_000)
    page.fill("#username", user)
    if page.locator("#password").count() == 0:
        page.click("#kc-login")
        page.wait_for_selector("#password", timeout=30_000)
    page.fill("#password", PASSWORD)
    page.click("#kc-login")
    page.wait_for_url(f"{WEB}/**", timeout=25_000)


def shot(page: Page, name: str, full: bool = False) -> None:
    page.screenshot(path=str(RUNS / f"{name}.png"), full_page=full)
    print(f"   shot {name}.png")


def open_product(page: Page, name: str, query: str = "tab=metrics") -> None:
    page.goto(f"{WEB}/{WS}/data-products")
    page.get_by_text(name, exact=True).first.click()
    page.wait_for_url("**/data-products/*-*-*")
    page.goto(page.url.split("?")[0] + "?" + query)
    page.get_by_test_id("data-product-detail").wait_for()


def look(page: Page) -> None:
    """What each person sees on the tab, and their first number."""
    open_product(page, "Shop numbers")
    page.get_by_test_id("metrics-tab").wait_for()
    page.wait_for_timeout(800)
    print("  ", [b.inner_text() for b in page.locator("[data-testid^=metric-readiness-]:visible").all()])
    shot(page, "list")
    page.get_by_test_id("metrics-view-try").click()
    page.get_by_test_id("metric-calculate").click()
    page.locator("[data-testid=metric-answer], [data-testid=metric-try-error]").first.wait_for()
    page.wait_for_timeout(1200)
    print("  ", [n.inner_text() for n in page.get_by_test_id("metric-note").all()])


def masked(page: Page) -> None:
    """A masked amount: no number, and the reason, never a wrong one."""
    open_product(page, "File numbers")
    page.get_by_test_id("metrics-tab").wait_for()
    page.wait_for_timeout(800)
    print("  ", [b.inner_text() for b in page.locator("[data-testid^=metric-readiness-]:visible").all()])
    page.get_by_test_id("metric-open-net_revenue").click()
    expect(page.get_by_test_id("metric-reason")).to_be_visible()
    print("  ", page.get_by_test_id("metric-reason").inner_text())
    page.wait_for_timeout(600)


def rows(page: Page) -> None:
    """One region only: the note says whose rows the number is about."""
    open_product(page, "Shop numbers", "tab=metrics&view=try")
    page.get_by_test_id("metric-try-add-group").click()
    page.get_by_test_id("pick-customers.region").click()
    page.get_by_role("button", name="Remove order_date").click()
    page.get_by_test_id("metric-calculate").click()
    page.get_by_test_id("metric-answer").wait_for()
    print("  ", [n.inner_text() for n in page.get_by_test_id("metric-note").all()])
    page.wait_for_timeout(1200)


def pick(page: Page, testid: str, option: str) -> None:
    page.get_by_test_id(testid).last.click()
    page.get_by_role("option", name=option, exact=True).click()


def edit(page: Page) -> None:
    """The owner adds a metric, sees the check, and what waits to be published."""
    open_product(page, "Shop numbers")
    page.get_by_test_id("metrics-add").click()
    page.wait_for_url("**/metrics/new")
    page.get_by_test_id("metric-label").fill("Largest order line")
    expect(page.get_by_test_id("metric-name")).to_have_value("largest_order_line")
    page.get_by_test_id("metric-meaning").fill("The biggest net amount of one line.")
    pick(page, "metric-table", "Order lines")
    pick(page, "metric-aggregation", "Largest value")
    pick(page, "metric-column", "net_amount")
    page.get_by_test_id("metric-unit").fill("EUR")
    pick(page, "metric-format", "Currency")
    page.get_by_test_id("metric-where-add").click()
    pick(page, "metric-where-column", "status")
    page.get_by_test_id("metric-where-value").fill("paid")
    page.get_by_test_id("metric-check-run").click()
    page.locator("[data-testid=metric-check-value], [data-testid^=metric-problem-]").first.wait_for(timeout=60_000)
    print("  ", page.get_by_test_id("metric-check").inner_text().replace("\n", " | "))
    # Once saved, loading the page again opens this metric, not another new one.
    page.wait_for_url("**/metrics/*/edit")
    shot(page, "edit-checked", full=True)
    page.get_by_test_id("metric-save").click()
    page.get_by_test_id("dp-unpublished-metrics").wait_for()
    print("  ", page.get_by_test_id("dp-unpublished-metrics").inner_text().replace("\n", " | "))
    publish(page)
    expect(page.get_by_test_id("metric-row-largest_order_line")).to_be_visible()


def publish(page: Page, choice: str | None = None) -> None:
    page.get_by_test_id("metrics-publish").click()
    check = page.get_by_test_id("metric-publish-check")
    confirm = page.get_by_test_id("metric-publish-confirm")
    check.or_(confirm).first.wait_for()
    if check.count():
        check.click()
    confirm.wait_for(timeout=60_000)
    if choice:
        page.get_by_test_id(f"dp-previous-{choice}").click()
    page.wait_for_timeout(400)
    print("  ", page.get_by_test_id("metric-publish-changes").inner_text().replace("\n", " | "))
    shot(page, f"publish-{choice or 'plain'}")
    confirm.click()
    page.get_by_test_id("dp-unpublished-metrics").wait_for(state="detached")


def read_new(page: Page) -> None:
    """A reader finds the new metric and calculates it from its row."""
    open_product(page, "Shop numbers", "tab=metrics&metric=largest_order_line")
    page.get_by_test_id("metric-details").wait_for()
    shot(page, "row-open")
    page.get_by_test_id("metric-try-largest_order_line").click()
    # Trying it calculates at once; another question takes the answer away.
    page.get_by_test_id("metric-answer").wait_for(timeout=60_000)
    page.get_by_role("button", name="Remove order_date").click()
    expect(page.get_by_test_id("metric-answer")).to_have_count(0)
    page.keyboard.press("Control+Enter")
    if page.get_by_test_id("metric-answer").count() == 0:
        page.get_by_test_id("metric-calculate").click()
    print("  ", page.get_by_test_id("metric-value-largest_order_line").inner_text())
    page.get_by_test_id("metric-copy-call").click()
    page.wait_for_timeout(500)


def remove(page: Page) -> None:
    """Removing a metric is a major version: readers move only when told to."""
    open_product(page, "Shop numbers")
    page.get_by_test_id("metric-more-largest_order_line").click()
    page.get_by_test_id("metric-remove").click()
    page.get_by_test_id("metric-remove-confirm").click()
    page.get_by_test_id("dp-unpublished-metrics").wait_for()
    publish(page, "retire")
    expect(page.get_by_test_id("metric-row-largest_order_line")).to_have_count(0)


def tables(page: Page) -> None:
    open_product(page, "Shop numbers", "tab=metrics&view=tables")
    page.locator(".react-flow__node").first.wait_for()
    page.wait_for_timeout(1200)
    page.get_by_test_id("metric-canvas-customers").click()
    page.wait_for_timeout(400)


def ways_out(page: Page) -> None:
    """From the answer into Query, to a program, and back by the metric's name."""
    page.goto(f"{WEB}/{WS}/data-products")
    page.get_by_placeholder("Search by name").or_(page.locator("main input").first).first.fill("return rate")
    page.get_by_text("Shop numbers", exact=True).first.wait_for()
    page.wait_for_timeout(1200)
    shot(page, "storefront-search")
    open_product(page, "Shop numbers", "tab=overview")
    page.get_by_test_id("dp-metrics-card").scroll_into_view_if_needed()
    shot(page, "overview", full=True)
    open_product(page, "Shop numbers", "tab=metrics&metric=return_rate")
    page.get_by_test_id("metric-try-return_rate").click()
    page.get_by_test_id("metric-answer").wait_for(timeout=60_000)
    link = page.url
    page.reload()
    page.get_by_test_id("metrics-question").wait_for()
    if page.url != link or page.get_by_test_id("metric-answer").count():
        problems.append("a link to a question did not open the question alone")
    page.get_by_test_id("metric-calculate").click()
    page.get_by_test_id("metric-answer").wait_for(timeout=60_000)
    page.get_by_test_id("metric-as-table").click()
    shot(page, "try-table")
    page.get_by_test_id("metric-as-sql").click()
    page.get_by_test_id("metric-copy-call").click()
    call = page.locator("pre, code").filter(has_text="curl -X POST").first.inner_text()
    token = httpx.post(
        "http://localhost:8280/iam/realms/classifyre/protocol/openid-connect/token",
        data={"client_id": "lab-cli", "username": PETRA, "password": PASSWORD,
              "grant_type": "password", "scope": "openid organization:fennmark"},
    ).json()["access_token"]
    done = subprocess.run(["sh", "-c", call],
                          env={**os.environ, "TOKEN": token}, capture_output=True, text=True, check=False)
    print("   call:", done.stdout[:200])
    if '"sql"' not in done.stdout:
        problems.append(f"the copied call did not start a run: {done.stdout[:200]} {done.stderr[-200:]}")
    page.keyboard.press("Escape")
    page.get_by_test_id("metric-open-query").click()
    page.get_by_test_id("run-query").wait_for()
    page.wait_for_timeout(1500)
    page.get_by_test_id("run-query").click()
    page.get_by_test_id("query-row-count").wait_for(timeout=60_000)
    print("   query:", page.get_by_test_id("query-row-count").inner_text())


def phone(page: Page) -> None:
    """The table scrolls in its frame, forms instead of the drawing, in the dark."""
    page.set_viewport_size({"width": 390, "height": 844})
    page.emulate_media(color_scheme="dark")
    open_product(page, "Shop numbers")
    page.evaluate("document.documentElement.classList.add('dark')")
    page.get_by_test_id("metrics-add").wait_for()
    shot(page, "phone-table", full=True)
    page.get_by_test_id("metrics-view-try").click()
    page.get_by_test_id("metric-calculate").click()
    page.get_by_test_id("metric-answer").wait_for(timeout=60_000)
    page.wait_for_timeout(1000)
    wide = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    if wide > 0:
        problems.append(f"phone: the page is {wide}px too wide")
    shot(page, "phone-list", full=True)
    page.get_by_test_id("metrics-add").click()
    page.wait_for_timeout(700)
    page.get_by_test_id("metric-editor").wait_for()
    shot(page, "phone-editor", full=True)
    open_product(page, "Shop numbers")
    page.get_by_test_id("metrics-more").click()
    page.get_by_test_id("metrics-tables").click()
    page.get_by_test_id("metric-tables-view").wait_for()
    page.wait_for_timeout(500)


def german(page: Page) -> None:
    """The longest words of the seven languages, on a desktop and a phone."""
    page.context.add_cookies([{"name": "classifyre-language", "value": "GERMAN", "url": WEB}])
    open_product(page, "Shop numbers")
    page.get_by_text("Kennzahl hinzufügen").wait_for()
    page.wait_for_timeout(800)
    shot(page, "german-list", full=True)
    page.get_by_test_id("metrics-add").click()
    page.get_by_test_id("metric-editor").wait_for()
    page.wait_for_timeout(600)
    shot(page, "german-editor", full=True)


def dark(page: Page) -> None:
    open_product(page, "Shop numbers", "tab=metrics&view=try")
    page.evaluate("document.documentElement.classList.add('dark')")
    page.get_by_test_id("metric-calculate").click()
    page.get_by_test_id("metric-answer").wait_for()
    page.wait_for_timeout(1000)


STEPS: dict[str, tuple[str, Callable[[Page], None]]] = {
    "owner": (TILO, look),
    "masked": (PETRA, masked),
    "edit": (TILO, edit),
    "read-new": (PETRA, read_new),
    "remove": (TILO, remove),
    "tables": (TILO, tables),
    "ways-out": (PETRA, ways_out),
    "phone": (TILO, phone),
    "dark": (TILO, dark),
    "german": (TILO, german),
    "clear": (COLM, look),
    "rows": (NOOR, rows),
}


def session(context: BrowserContext, user: str) -> Page:
    page = context.new_page()
    page.set_default_timeout(20_000)
    page.on("pageerror", lambda error: problems.append(f"{user}: {error}"))
    page.on(
        "response",
        lambda r: problems.append(f"{user}: {r.status} {r.request.method} {r.url}")
        # Readers may not read the instance settings; every page asks (as before).
        if r.status >= 400 and "/api/" in r.url and "instance-settings" not in r.url
        else None,
    )
    page.on(
        "console",
        lambda m: problems.append(f"{user}: {m.text[:300]}") if m.type == "error" and "Failed to load resource" not in m.text else None,
    )
    before = len(problems)
    sign_in(page, user)
    del problems[before:]  # an expired session answers 401 until it is renewed
    return page


def main() -> int:
    wanted = sys.argv[1:] or list(STEPS)
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=BROWSER)
        for step in wanted:
            user, work = STEPS[step]
            state = RUNS / f"{user}.json"
            context = browser.new_context(
                viewport={"width": 1440, "height": 1000},
                storage_state=str(state) if state.exists() else None,
            )
            print(f"[{step}] {user}")
            page = session(context, user)
            try:
                work(page)
            except Exception as error:  # noqa: BLE001 - the picture says why
                problems.append(f"{step}: {str(error)[:400]}")
            shot(page, step, full=True)
            context.clear_cookies(name="classifyre-language")
            context.storage_state(path=str(state))
            context.close()
        browser.close()
    for problem in problems:
        print("  !", problem)
    print("all ok" if not problems else f"{len(problems)} problems")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
