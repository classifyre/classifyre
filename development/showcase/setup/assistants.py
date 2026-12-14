"""5 · Safe Data Access for AI Agents: what an assistant may read, and what it
never sees, with the same rules for Claude, ChatGPT or Copilot over MCP.
"""

from __future__ import annotations

from sc import HASH, INTERNAL, LAST_FOUR, PERSONAL, RESTRICT, SCRUB, Workspace, postgres, s3, steps

ws = Workspace(
    "ai-agent-data-access", "Data Governance for AI Assistants",
    "Decide what AI may read. E-mails and account numbers are removed from support tickets, and salaries stay closed to assistants.",
    ["AI & Automation"],
    [("Article: Governed MCP Across Claude, ChatGPT & Copilot",
      "https://www.classifyre.com/blog/articles/governed-mcp-across-claude-chatgpt-copilot"),
     ("Article: Why Sample Values Are Not Safe Data Access",
      "https://www.classifyre.com/blog/articles/sample-values-are-not-data-access"),
     ("Talk about your own sources", "https://www.classifyre.com/support")])

HUB, REV = "customer_hub", "revenue_analytics.root"
TICKETS, EMPLOYEES, CONTRACTS = f"{HUB}.support.support_tickets", f"{HUB}.hr.employees", f"{HUB}.sales.client_contracts"


def create() -> None:
    ws.create()


def publish() -> None:
    ws.publish()


def sources() -> None:
    ws.sources([postgres("Customer hub", "customer_hub"), s3("Knowledge base", "knowledge-base"),
                s3("Revenue analytics", "revenue-analytics")])


def govern() -> None:
    ws.grants([(g, "viewer") for g in ("/customer-care", "/ai-enablement", "/bi-analysts", "/people-and-culture")])
    ws.grants([("/customer-care", "dataset-publisher"), ("/bi-analysts", "dataset-publisher"), ("/sales", "data-consumer")])
    ws.roles([(s, role, who) for s in (HUB, "knowledge_base", "revenue_analytics")
              for role, who in (("OWNER", "jakob.lindner"), ("STEWARD", "/privacy-office"))])
    ws.describe({
        TICKETS: {"description": "Support tickets with the customer's own words. An assistant may read and summarise them: "
                                 "e-mails, account numbers, card numbers and phone numbers are taken out of every row first.",
                  "legalBasis": "CONTRACT"},
        EMPLOYEES: {"description": "Staff master data. Not for assistants.", "legalBasis": "CONTRACT",
                    "limitations": "Salary and social insurance number are restricted: only the owner and the stewards read "
                                   "them, through any tool."},
        CONTRACTS: {"description": "Customer contracts. The margin floor is a trade secret and restricted."},
        f"{REV}.account_health": {"description": "Use and health of each account per month. Prefer the shared dataset "
                                                 "`ai_safe_account_health`, which explains the columns."},
    })
    ws.columns({
        TICKETS: {"body": SCRUB, "subject": INTERNAL},
        EMPLOYEES: {"full_name": PERSONAL, "email": HASH, "svnr": RESTRICT, "iban": LAST_FOUR, "salary_eur": RESTRICT},
        CONTRACTS: {"account_name": INTERNAL, "signatory_email": HASH,
                    "margin_floor_pct": {"classification": "confidential", "access": "restrict"}},
    })
    ws.wrong("This is the name of a company, not of a person.",
             lambda f: f["findingType"] == "PERSON" and f["matchedContent"].split()[-1] in ("Clinics", "Foods", "Logistics", "Hotels"))
    ws.grants([("/customer-care", "data-reader", "asset", TICKETS), ("/bi-analysts", "data-reader", "source", "revenue_analytics"),
               ("/bi-analysts", "data-reader", "source", HUB), ("/customer-care", "data-reader", "source", "revenue_analytics"),
               ("/people-and-culture", "data-reader-unmasked", "asset", EMPLOYEES),
               ("/privacy-office", "data-reader", "source", HUB), ("/ai-enablement", "data-reader", "source", "revenue_analytics")])
    ws.certify(
        "customer_hub.support.support_tickets",
        "customer_hub.sales.client_contracts",
        "revenue_analytics.root.account_health",
    )


THEMES = f"""
SELECT
  product,
  subject AS theme,
  date_trunc('month', opened_on) AS month,
  count(*) AS tickets,
  count(*) FILTER (WHERE escalated) AS escalated,
  count(*) FILTER (WHERE status <> 'solved') AS still_open
FROM {TICKETS}
GROUP BY 1, 2, 3
"""
HEALTH = f"""
SELECT
  h.account_id,
  h.month,
  h.active_users,
  h.logins_per_user,
  h.health,
  c.annual_value_eur,
  c.renews_on
FROM {REV}.account_health h
JOIN {CONTRACTS} c ON c.account_id = h.account_id
"""


def products() -> None:
    themes = ws.dataset("david.okafor", "ai_safe_support_themes", "assistants",
                        "What customers write about, counted by product, theme and month. No names, no text. Ask this one "
                        "when the question is how many or which product.", THEMES, "/customer-care",
                        [("/ai-enablement", "data-reader"), ("/sales", "data-reader")])
    health = ws.dataset("ana.petrovic", "ai_safe_account_health", "assistants",
                        "One row per account and month with active users, health, contract value and renewal date. The margin "
                        "floor is left out on purpose.", HEALTH, "/bi-analysts",
                        [("/ai-enablement", "data-reader"), ("/sales", "data-reader")])
    ws.quality(themes, [
        {"name": "Themes are from the agreed list", "dimension": "conformity", "type": "library", "metric": "invalidValues",
         "columnName": "theme", "arguments": {"validValues": [
             "Refund not received", "Charged twice", "Login fails after update", "Change of bank details", "Feature request",
             "Slow performance", "Wants to cancel"]},
         "operator": "mustBe", "threshold": 0, "schedule": "daily", "severity": "MEDIUM",
         "businessImpact": "An assistant would count the same complaint under two names."}])
    ws.quality(health, [
        {"name": "Health is red, yellow or green", "dimension": "conformity", "type": "library", "metric": "invalidValues",
         "columnName": "health", "arguments": {"validValues": ["red", "yellow", "green"]}, "operator": "mustBe",
         "threshold": 0, "schedule": "daily", "severity": "MEDIUM"},
        {"name": "Every account has a contract value", "dimension": "completeness", "type": "library", "metric": "nullValues",
         "columnName": "annual_value_eur", "operator": "mustBe", "threshold": 0, "schedule": "daily", "severity": "HIGH",
         "businessImpact": "An assistant would report too little revenue at risk."}])


def meaning() -> None:
    ws.glossary("Business terms for people and assistants", {
        "Active customer": "An account with at least one login per user in the last full month. Not the same as an account with "
                           "a contract.",
        "Annual contract value": "The yearly amount of the signed contract, without one-off fees. Column `annual_value_eur`.",
        "Escalated ticket": "A ticket a manager has taken over. Set by a person, not by the priority.",
        "Account health": "Red when an account opened more than eight tickets in ninety days, yellow below forty active users, "
                          "green otherwise.",
        "Support theme": "The subject of a ticket, from a list of seven.",
        "Weighted pipeline": "The value of open deals multiplied by the chance of their stage.",
        "Margin floor": "The lowest margin Sales may agree to. A trade secret: assistants and most people never see it.",
        "Identifiers removed": "A way to show text: e-mails, account, card and phone numbers and keys are replaced by a word such "
                               "as [email]. Names and the rest of the text stay.",
        "Acting person": "The signed-in person whose rights an assistant uses. Without one, an assistant reads no rows.",
    })


def audit() -> None:
    """The check before assistants got access, as a case."""
    keys = [f for f in ws.all_findings() if f["detectorType"] == "SECRETS"]
    ws.case(
        ws.steward, "Pre-launch audit: may assistants read support data?", "HIGH", "IN_PROGRESS",
        "Support wants to ask Claude and Copilot about tickets. Before the connection was switched on we checked what an "
        "assistant could reach.\n\n**Result.** Salary, social insurance number and margin floor are restricted. Ticket texts "
        "lose e-mails, account, card and phone numbers on every row. Three pages of the wiki held access keys: the keys were "
        "revoked, the pages still have to be cleaned.",
        keys,
        [(ws.asset(TICKETS), "Free text. Shown with identifiers removed."),
         (ws.asset(EMPLOYEES), "Salary and social insurance number restricted."),
         (ws.asset(CONTRACTS), "Margin floor restricted.")],
        [("2026-12-01", "Support asks for an assistant", "Yusuf Demir names two questions it should answer."),
         ("2026-12-03", "First scan of tickets, staff data and wiki", "Personal data in ticket texts, keys in the wiki."),
         ("2026-12-04", "Keys revoked", "The platform team replaced every key the scan found."),
         ("2026-12-09", "Two datasets certified for assistants", "Support themes and account health.")],
        [("SUPPORTED", "An assistant can summarise complaints without seeing who complained",
          "Identifiers are removed on every row, also on rows no scan sampled. Names in the text stay, so this is not "
          "anonymous data."),
         ("REFUTED", "Hiding the whole text is the only safe way", "It would also take away the reason for asking.")])


def activity() -> None:
    david, yusuf, lena, ana = (ws.as_(p) for p in ("david.okafor", "yusuf.demir", "lena.brunner", "ana.petrovic"))
    print(david.query(f"SELECT ticket_id, body FROM {TICKETS} WHERE subject = 'Refund not received' ORDER BY 1 LIMIT 2"))
    print(yusuf.query("SELECT product, sum(tickets) AS tickets FROM shared.assistants.ai_safe_support_themes GROUP BY 1 ORDER BY 2 DESC"))
    print(yusuf.query("SELECT health, count(*) AS accounts, sum(annual_value_eur) AS value FROM "
                      "shared.assistants.ai_safe_account_health WHERE month = DATE '2026-12-01' GROUP BY 1"))
    print(lena.run(f"SELECT full_name, salary_eur FROM {EMPLOYEES} LIMIT 2").get("status"))
    print(ana.query(f"SELECT team, count(*) AS people FROM {EMPLOYEES} GROUP BY 1"))


if __name__ == "__main__":
    steps(globals(), ["create", "sources", "govern", "products", "meaning", "audit", "activity"])
