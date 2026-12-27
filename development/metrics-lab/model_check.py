"""The model of the glossary in a real browser: drawing, list, properties.

    uv run --with playwright --with httpx --with pyarrow python development/metrics-lab/model_check.py [step …]

Needs the business objects of objects_check.py. Writes the object "Store" and
deletes it again. Screenshots go to development/metrics-lab/.runs/.
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "showcase/setup"))

import ui_check
from playwright.sync_api import Locator, Page, expect
from ui_check import TILO, WEB, WS, open_product, problems, shot

SIGNE = "signe.aldous"


def model(page: Page, more: str = "") -> None:
    page.goto(f"{WEB}/{WS}/glossary?tab=map&layout=model{more}")
    page.get_by_test_id("model-search").wait_for()


def drawing(page: Page) -> None:
    """Two objects, the line between them, and what is known about one."""
    model(page)
    page.get_by_test_id("model-object-order-line").wait_for()
    page.wait_for_timeout(1000)
    shot(page, "model-drawing")
    page.get_by_test_id("model-object-customer").click()
    rail = page.get_by_test_id("model-rail")
    expect(rail).to_contain_text("Shop numbers")
    print("  ", rail.inner_text().replace("\n", " | "))
    page.wait_for_timeout(500)
    shot(page, "model-rail")
    page.get_by_test_id("map-view-taxonomy").click()
    page.get_by_test_id("map-view-taxonomy").and_(page.locator("[aria-checked=true]")).wait_for()
    page.wait_for_timeout(1500)
    shot(page, "model-taxonomy")
    page.get_by_test_id("map-view-model").click()
    page.get_by_test_id("model-canvas").wait_for()
    page.reload()
    page.get_by_test_id("model-canvas").wait_for()


def store(page: Page) -> None:
    """A new object with its number, one more property, and both gone again."""
    from objects_check import drop

    drop("store")
    model(page)
    page.get_by_test_id("model-add").click()
    dialog = page.get_by_role("dialog")
    dialog.locator("#term-name").fill("Store")
    page.wait_for_timeout(400)
    dialog.get_by_test_id("term-identity").get_by_role("textbox").fill("Store number")
    dialog.get_by_test_id("property-value").click()
    page.wait_for_timeout(500)
    shot(page, "model-value-picker")
    page.get_by_role("option", name="Text", exact=True).click()
    shot(page, "model-editor")
    dialog.get_by_role("button", name="Save").click()
    dialog.wait_for(state="detached")
    page.get_by_test_id("model-object-store").wait_for()
    page.get_by_test_id("model-add-property").click()
    dialog.get_by_label("Property", exact=True).fill("Region")
    dialog.get_by_test_id("property-value").click()
    page.get_by_role("option", name="Sales region").click()
    dialog.get_by_label("Reads as").fill("stands in")
    page.wait_for_timeout(300)
    shot(page, "model-property")
    dialog.get_by_test_id("property-save").click()
    dialog.wait_for(state="detached")
    rail = page.get_by_test_id("model-rail")
    expect(rail).to_contain_text("Store stands in Sales region")
    page.wait_for_timeout(600)
    shot(page, "model-store")
    page.goto(f"{WEB}/{WS}/glossary/terms/store?tab=properties")
    row = page.get_by_test_id("property-region")
    row.wait_for()
    row.get_by_role("button", name="Delete: Region").click()
    page.get_by_role("alertdialog").get_by_role("button", name="Delete").click()
    row.wait_for(state="detached")
    drop("store")


def keyboard(page: Page) -> None:
    """Add a property and close the dialog without the mouse."""
    page.goto(f"{WEB}/{WS}/glossary/terms/customer?tab=properties")
    page.get_by_test_id("property-add").wait_for()
    page.wait_for_timeout(500)
    for _ in range(80):
        page.keyboard.press("Tab")
        if page.evaluate("document.activeElement?.dataset.testid") == "property-add":
            break
    else:
        raise AssertionError("Tab does not reach the button")
    page.keyboard.press("Enter")
    page.wait_for_timeout(400)
    page.keyboard.type("Nickname")
    page.keyboard.press("Tab")
    page.keyboard.press("Enter")
    page.wait_for_timeout(300)
    page.keyboard.type("whole")
    page.keyboard.press("Enter")
    expect(page.get_by_test_id("property-value")).to_have_text("Whole number")
    page.wait_for_timeout(500)  # the closing picker takes the first Escape
    page.keyboard.press("Escape")
    page.get_by_test_id("property-save").wait_for(state="detached")
    page.wait_for_timeout(400)
    back = page.evaluate("document.activeElement?.dataset.testid")
    if back != "property-add":
        problems.append(f"keyboard: the focus is on {back}, not on the button")


def tab(page: Page) -> None:
    page.goto(f"{WEB}/{WS}/glossary/terms/order-line?tab=properties")
    page.get_by_test_id("held-by").wait_for()
    print("  ", page.get_by_test_id("term-properties").inner_text().replace("\n", " | ")[:600])
    page.wait_for_timeout(500)


def value(page: Page) -> None:
    """A value type says who holds it; the list of concepts finds its kind."""
    page.goto(f"{WEB}/{WS}/glossary/terms/sales-region")
    page.get_by_test_id("term-used-by").wait_for()
    page.wait_for_timeout(400)
    shot(page, "model-value-type")
    page.goto(f"{WEB}/{WS}/glossary?tab=concepts")
    page.get_by_text("Net amount", exact=True).first.wait_for()
    page.wait_for_timeout(1500)
    page.get_by_test_id("terms-model-kind").click()
    page.get_by_role("option", name="Business object").click()
    expect(page.get_by_text("Net amount", exact=True)).to_have_count(0)
    page.wait_for_timeout(1000)


def holds(page: Page) -> None:
    """What the rows of a table are, chosen from the glossary."""
    open_product(page, "Shop numbers", "tab=metrics&view=tables")
    page.locator(".react-flow__node").first.wait_for()
    page.get_by_test_id("metric-canvas-customers").click()
    form = page.get_by_test_id("metric-holds-customers").first
    expect(form.get_by_test_id("metric-holds-pick-customers")).to_contain_text("Customer")
    expect(form.get_by_test_id("metric-holds-customers-region")).to_contain_text("region")
    form.scroll_into_view_if_needed()
    page.wait_for_timeout(500)
    print("  ", form.inner_text().replace("\n", " | "))


def phone(page: Page) -> None:
    """The list on a phone, in the dark, in German."""
    page.set_viewport_size({"width": 390, "height": 844})
    page.context.add_cookies([{"name": "classifyre-language", "value": "GERMAN", "url": WEB}])
    page.evaluate("localStorage.setItem('theme', 'dark')")
    model(page)
    page.get_by_test_id("model-row-customer").wait_for()
    wide = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    if wide > 0:
        problems.append(f"phone: the page is {wide}px too wide")
    page.wait_for_timeout(600)


def dark(page: Page) -> None:
    page.context.add_cookies([{"name": "classifyre-language", "value": "GERMAN", "url": WEB}])
    page.evaluate("localStorage.setItem('theme', 'dark')")
    model(page, "&concept=order-line")
    page.get_by_test_id("model-rail").wait_for()
    page.wait_for_timeout(1000)


def files(page: Page) -> None:
    """The standard files of a product and the business objects of the glossary."""
    open_product(page, "Shop numbers")
    page.get_by_test_id("dp-export-odps-btn").click()
    dialog = page.get_by_test_id("dp-odps-export-dialog")
    preview = dialog.get_by_test_id("file-preview")
    dialog.get_by_role("tab").nth(1).click()
    expect(preview).to_contain_text("0.3.0.dev0")
    page.wait_for_timeout(500)
    shot(page, "files-metrics")
    dialog.get_by_role("combobox").click()
    page.get_by_role("option").nth(1).click()
    expect(preview).to_contain_text("version: 0.1.1")
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_timeout(500)
    shot(page, "files-phone")
    if dialog.evaluate("box => box.scrollWidth > box.clientWidth"):
        problems.append("the files do not fit on a phone")
    page.set_viewport_size({"width": 1440, "height": 900})


def glossary_file(page: Page) -> None:
    page.goto(f"{WEB}/{WS}/glossary")
    page.get_by_role("button", name="Import / export").click()
    page.get_by_role("menuitem", name="Ossie").click()
    expect(page.get_by_test_id("file-preview")).to_contain_text("OrderLine")
    page.wait_for_timeout(500)
    shot(page, "files-glossary")


EXAMPLES = Path(__file__).resolve().parents[2] / "docs/prd/semantic_layer/examples"


def take_in(page: Page) -> None:
    """The example files of the PRD into the draft of a product, and thrown away again."""
    open_product(page, "Shop numbers")
    page.get_by_test_id("metrics-more").click()
    page.get_by_test_id("metrics-import-open").click()
    dialog = page.get_by_test_id("metrics-import")
    page.wait_for_timeout(400)
    shot(page, "import-empty")
    pick = dialog.get_by_test_id("metrics-import-file")
    pick.set_input_files([EXAMPLES / "commerce.ontology.yaml"])
    expect(dialog.get_by_test_id("file-import-problem")).to_be_visible()
    problems[:] = [one for one in problems if " 400 POST " not in one]  # refused, as it should be
    shot(page, "import-problem")
    pick.set_input_files(sorted(EXAMPLES.glob("*.yaml")))
    expect(dialog.get_by_test_id("file-import-report")).to_be_visible()
    page.wait_for_timeout(400)
    shot(page, "import-report")
    ways(page, dialog, "import-report")
    dialog.get_by_test_id("metrics-import-run").click()
    expect(dialog).to_have_count(0)
    page.wait_for_timeout(1000)
    shot(page, "import-draft")
    page.get_by_test_id("metrics-discard").click()
    page.get_by_role("alertdialog").or_(page.get_by_role("dialog")).get_by_role("button").last.click()
    page.wait_for_timeout(1000)


def ways(page: Page, dialog: Locator, name: str) -> None:
    """The same dialog on a phone and in the dark."""
    page.evaluate("document.documentElement.classList.add('dark')")
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_timeout(500)
    shot(page, f"{name}-phone-dark")
    if dialog.evaluate("box => box.scrollWidth > box.clientWidth"):
        problems.append(f"{name} does not fit on a phone")
    page.evaluate("document.documentElement.classList.remove('dark')")
    page.set_viewport_size({"width": 1440, "height": 900})


def glossary_in(page: Page) -> None:
    """What the example ontology would do to a glossary that has the same objects."""
    page.context.add_cookies([{"name": "classifyre-language", "value": "GERMAN", "url": WEB}])
    page.goto(f"{WEB}/{WS}/glossary")
    page.wait_for_timeout(2500)
    page.get_by_role("button", name="Import / Export").click()
    page.get_by_role("menuitem").last.click()
    dialog = page.get_by_test_id("glossary-import")
    dialog.get_by_test_id("glossary-import-file").set_input_files(EXAMPLES / "commerce.ontology.yaml")
    dialog.get_by_test_id("glossary-import-check").click()
    expect(dialog.get_by_test_id("file-import-report")).to_be_visible()
    page.wait_for_timeout(400)
    dialog.get_by_test_id("file-import-report").scroll_into_view_if_needed()
    shot(page, "import-glossary")
    ways(page, dialog, "import-glossary")


ui_check.STEPS = {
    "model": (SIGNE, drawing),
    "model-new": (SIGNE, store),
    "model-tab": (SIGNE, tab),
    "model-keyboard": (SIGNE, keyboard),
    "model-kinds": (SIGNE, value),
    "model-holds": (TILO, holds),
    "model-phone": (SIGNE, phone),
    "files": (TILO, files),
    "files-glossary": (SIGNE, glossary_file),
    "import": (TILO, take_in),
    "import-glossary": (SIGNE, glossary_in),
    "model-dark": (SIGNE, dark),
}

if __name__ == "__main__":
    sys.exit(ui_check.main())
