"""What each person sees in the web app, checked and photographed.

    uv run --with playwright --with httpx --with pyarrow \
        python development/quillmere-payroll/clients/ui_tour.py [step …]

Screenshots go to .runs/shots/. A screen that shows a value its reader must not
see fails the run, and no screenshot is kept of it.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "setup"))
from qm import KIT, OWNER, STEWARD, WS, Api  # noqa: E402

import company  # noqa: E402
from sf import env  # noqa: E402

WEB = os.environ.get("KF_WEB", "http://mac.local:3000")
PASSWORD = os.environ["KF_PASSWORD"]  # qm sets the demo default
SHOTS = KIT / ".runs" / "shots"
SHOTS.mkdir(parents=True, exist_ok=True)
CRM = company.everything()["salesforce"]
CODES = [a["Bank_Change_Code__c"] for a in CRM["Account"]]
EMAILS = [c["Email"] for c in CRM["Contact"]]
#: Never on any screen, whoever looks.
CREDENTIALS = [v for k, v in env().items() if k.endswith(("SECRET", "CLIENT_ID"))]
FAILED: list[str] = []
ASSET = {name: t["assetId"] for name, t in Api(OWNER).catalog().items()}
CONTACTS = ("SELECT Name, Email, Phone, Region__c\nFROM salesforce.objects.contact\n"
            "WHERE Customer_Ref__c IN ('QM-1001', 'QM-1002', 'QM-1003', 'QM-1004', 'QM-1005')\nORDER BY Customer_Ref__c")


def sign_in(page: Page, user: str) -> None:
    page.goto(f"{WEB}/{WS}")
    page.wait_for_load_state("networkidle")
    if page.locator("#username").count() == 0:
        page.get_by_text("Sign in", exact=True).first.click()
        page.wait_for_selector("#username", timeout=60000)
    page.fill("#username", user)
    if page.locator("#password").count() == 0:
        page.click("#kc-login")
        page.wait_for_selector("#password", timeout=30000)
    page.fill("#password", PASSWORD)
    page.click("#kc-login")
    page.wait_for_url(f"{WEB}/**", timeout=90000)
    page.wait_for_load_state("networkidle")


def expect(step: str, what: str, ok: bool) -> None:
    print(f"{'PASS' if ok else 'FAIL'} {step}: {what}", flush=True)
    if not ok:
        FAILED.append(f"{step}: {what}")


def shot(page: Page, name: str, hidden: list[str]) -> None:
    """Keep a screenshot only when nothing on the page must stay unseen."""
    text = page.inner_text("body")
    leaks = [v for v in [*hidden, *CREDENTIALS] if v and v in text]
    expect(name, "nothing on screen this person must not see", not leaks)
    if not leaks:
        page.screenshot(path=str(SHOTS / f"{name}.png"))


def run_sql(page: Page, sql: str) -> str:
    page.goto(f"{WEB}/{WS}/query")
    page.wait_for_selector(".monaco-editor", timeout=90000)
    page.locator(".monaco-editor").first.click()
    page.keyboard.press("ControlOrMeta+A")
    page.keyboard.press("Delete")
    page.keyboard.insert_text(sql)
    with page.expect_response(lambda r: r.url.endswith("/result") and r.status == 200, timeout=120000):
        page.get_by_role("button", name="Run").first.click()
    page.wait_for_timeout(2000)
    return page.inner_text("body")


def table_governance(page: Page, table: str, column: str) -> str:
    """A table's Governance tab, scrolled to one column; that column's row as text."""
    page.goto(f"{WEB}/{WS}/assets/{ASSET[table]}?tab=governance")
    row = page.get_by_role("row").filter(has=page.get_by_text(column, exact=True)).first
    row.wait_for(timeout=60000)
    row.scroll_into_view_if_needed()
    page.wait_for_timeout(1500)
    # Labels are shown in capitals by the style sheet.
    return row.inner_text().lower()


def analyst(page: Page) -> None:
    sign_in(page, "nora.castell")
    text = run_sql(page, CONTACTS)
    expect("analyst", "every region is there", all(r in text for r in company.REGIONS))
    expect("analyst", "the page says what is masked", "Masked for you" in text)
    shot(page, "01-analyst-contacts", EMAILS + CODES)
    text = run_sql(page, (KIT / "renewals_at_risk.sql").read_text())
    expect("analyst", "the renewals are shown", company.FOLLOWED in text)
    shot(page, "02-analyst-renewals", EMAILS + CODES)
    for column, level, access in (("Description", "secret", "redacted"),
                                  ("ContactEmail", "personal data", "hashed"),
                                  ("Account_Number__c", "sensitive", "last four")):
        row = table_governance(page, "salesforce.objects.case", column)
        expect("analyst", f"{column}: shown as {level}, masked ({access})", level in row and access in row)
    shot(page, "03-analyst-case-columns", EMAILS + CODES)


def sales(page: Page) -> None:
    sign_in(page, "caleb.ruiz")
    text = run_sql(page, CONTACTS)
    west = [c["Email"] for c in CRM["Contact"] if c["Customer_Ref__c"] in ("QM-1001", "QM-1005")]
    other = [c["Email"] for c in CRM["Contact"] if c["Region__c"] != "West"]
    expect("sales", "his West contacts are in clear", any(mail in text for mail in west))
    shot(page, "04-sales-contacts", other + CODES)


def owner(page: Page) -> None:
    sign_in(page, OWNER)
    row = table_governance(page, "salesforce.objects.account", "Bank_Change_Code__c")
    expect("owner", "the code's column is Sensitive and Restricted", "sensitive" in row and "restricted" in row)
    shot(page, "05-owner-account-columns", CODES)
    ids = {d["key"]: d["id"] for d in Api(OWNER).call("GET", "custom-detectors")}
    page.goto(f"{WEB}/{WS}/detectors/{ids['bank_change_code']}")
    field = page.get_by_test_id("detector-column-sensitivity")
    field.wait_for(timeout=60000)
    expect("owner", "the detector shows its level", "Sensitive" in field.inner_text())
    field.get_by_role("combobox").click()
    options = {o.inner_text().strip(): o.get_attribute("aria-disabled") == "true" or
               o.get_attribute("data-disabled") is not None for o in page.get_by_role("option").all()}
    expect("owner", f"lower levels cannot be picked without data.unmask ({options})",
           all(off for name, off in options.items() if name not in ("Sensitive", "Secret"))
           and not options["Secret"])
    shot(page, "06-owner-detector-level", CODES)
    page.keyboard.press("Escape")


def steward(page: Page) -> None:
    sign_in(page, STEWARD)
    text = run_sql(page, "SELECT Customer_Ref__c, Bank_Change_Code__c FROM salesforce.objects.account "
                         "WHERE Customer_Ref__c = 'QM-1001'")
    expect("steward", "the steward sees the real code", CODES[0] in text)
    # Not photographed: it shows a code, rightly.


def activity(page: Page) -> None:
    sign_in(page, OWNER)
    page.goto(f"{WEB}/{WS}/assets/{ASSET['salesforce.objects.contact']}?tab=data")
    page.wait_for_load_state("networkidle")
    tab = page.get_by_role("tab", name="Data", exact=True)
    if tab.count():
        tab.first.click()
    page.wait_for_timeout(4000)
    log = page.get_by_text("Activity", exact=True)
    if log.count():
        log.last.scroll_into_view_if_needed()
        log.last.click()
        page.wait_for_timeout(2500)
    expect("activity", "the table's activity names who read it", "Caleb Ruiz" in page.inner_text("body"))
    shot(page, "07-owner-contact-activity", EMAILS + CODES)


STEPS = {"analyst": analyst, "sales": sales, "owner": owner, "steward": steward, "activity": activity}

if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("KF_CHROME") or None)
        for name in sys.argv[1:] or list(STEPS):
            context = browser.new_context(viewport={"width": 1440, "height": 900}, locale="en-GB")
            page = context.new_page()
            try:
                STEPS[name](page)
            except Exception as error:  # noqa: BLE001
                expect(name, f"ran to the end ({type(error).__name__}: {str(error)[:300]})", False)
            context.close()
        browser.close()
    print(f"{len(FAILED)} failed")
    sys.exit(bool(FAILED))
