# Live Salesforce showcase: Quillmere Payroll (30 November 2026)

We built a workspace on the skaffold stack with a **real Salesforce org**, PostgreSQL
and Iceberg, fixed the problems we found, and wrote the Salesforce and CRM pages. The
kit is in `development/quillmere-payroll/`. Detailed evidence is in its local `.runs/`
folder, which is not committed.

## Result

| What | Result |
| --- | --- |
| Checks as each person, bypass attempts, SQL connection, AI agent and website demo (`battle.py`) | 29/29 |
| Web app as 4 people (`ui_tour.py`) | 19/19 |
| Salesforce login used by Classifyre | Could not create, edit or delete any of the 5 objects |
| Renewals at risk | 12, worth 659,000. Matches the answer calculated without SQL |
| Salesforce row counts | Match Salesforce for all 5 objects |
| Filters on masked columns | Never sent to Salesforce; safe ones are |
| Renewal query | 3 Salesforce requests |
| Loading the data again | 568 updated, 0 created |

## Problems found and fixed

### 1. Security: a value in several columns masked only one of them
A finding is stored once per value, whatever its column, so only one column was
recorded. If `Email` and `Billing_Email__c` held the same addresses, one stayed in
clear. **This affected PII and secrets too.** Findings now list every column, and later
pages and scans only add to the list until the finding is resolved. Finding identity is
unchanged, so earlier reviews are kept. **Existing tables need a full rescan.**

### 2. Company-specific detectors could not protect a column
Regex and GLiNER2 findings named no column, and custom detectors never set a level.
Now they name their columns, and regex, GLiNER2 and code detectors can have a **column
sensitivity** (off by default). Live, 60 readable codes became 60 × `****` without a
scan. Lowering or clearing the level, or deleting the detector, needs unmasked access
to the whole workspace, over both REST and MCP.

### 3. Salesforce reports and dashboards were missed
The connector used lists of *recently viewed* items, which are nearly empty for a
dedicated user. With the read-only login it found **1 of 73 reports and 0 of 9
dashboards**. It now finds all of them, up to 200 of each. We listed all 73 and
described 8; we did not scan them. The demo skips reports because this org has only
Salesforce's built-in samples.

### 4. GLiNER2 scans could run out of memory
The first Salesforce scan was killed at its 7 GiB limit. One worker reached 3.2 GB,
although sizing allowed 2 GB. Reading 2 chunks at a time instead of 8 lowered the peak
to **2.0 GB**, with the same 7 correct deal-note values. Sizing now allows 2.5 GB per
worker, so a 7 GiB scan starts 2 workers instead of 3 (unit-tested, not rescanned
since). **We did not rerun the original scan of every object.**

### 5. The Salesforce setup guide was not strict enough
It only suggested a dedicated user. Our first reader ran as an administrator, and the
second, with the *Standard User* profile, could still change records. The guide now
says how to create a read-only user and what to avoid.

### 6. The detector page named the wrong person (found while filming)
After someone changed a detector's sensitivity, **"Last changed by" kept the previous
name** until the page was reloaded. The audit log was right. The line now updates after
each change, checked in the running app. The bug was in this branch's new sensitivity
control, so it was never released.

## Limits to know about

- **Detection misses things.** It missed the *surname* column until a steward labelled
  it, and it did not label bank details reliably. It also labelled company names,
  websites and countries as personal.
- **GLiNER2 needs tuning on tables.** At first it took customer names, IDs and
  true/false values for vendors or discounts. Limiting it to opportunities and adding
  value rules left 8 findings on opportunities, all correct in this small dataset.
  **This is not an accuracy figure.** Check the results before setting a level.
- **Outdated findings can stay.** The cleanup for out-of-scope findings deliberately
  does not handle a metadata scope. We marked 22 wrong Account matches as false
  positives.
- **Resolving findings can still remove a level, as it already could for PII.** This
  includes marking findings as false positives, changing a detector's pattern, or
  removing it from a source. The new check covers only the level and deletion. Where a
  column must stay protected, have a steward set its access.
- **Audit detail.** Level changes record who made them, but not the old and new levels.
  Blocked attempts were not in the log.
- **`scrub` does not know company codes.** Redact or hide free text that may hold them.
- **Each column has one mask** for everyone who cannot read it in clear.
- **No custom object.** This Salesforce edition has no room for one, so bank-change
  requests are cases. The org is a production-type org, not a sandbox. Its duplicate
  rules stayed on.
- **Not tested here:** a Salesforce org with large data volumes, deleted or merged
  records, exceeding API limits, a login that fails during a query, and Power BI or
  Excel themselves (we used `psql` over the same SQL connection). Pages beyond 1,000
  rows have mock tests only. Teardown has only been previewed.
- **HubSpot, Dynamics 365 and Attio:** the owner reports testing them with real
  accounts. **We did not repeat those tests.**

## Marketing checklist

| From the marketing plan | Status |
| --- | --- |
| Connectors released, with docs and known limits | **Partly.** They are in v0.9.10. The current Salesforce sign-in and this work are **not released** |
| Each connector shown works with a real account | Salesforce: **yes**, tested here. Others: tested by the owner |
| Masking and row rules tested for each CRM shown | Salesforce: **yes**. Others: not tested here |
| `product.yaml`, `claims.yaml`, `gtm product check` | **To do after the release** |
| Developers checked the English and German text | **To do**, ideally with a native German speaker |
| Brand rules, no suggested partnership | No vendor logos on the new pages, and they say Classifyre is not affiliated. Read the trademark rules in full before publishing |

The pages are `/salesforce-data-governance`, `/crm-data-governance` and their German
versions, `/de/salesforce-daten-maskieren` and `/de/crm-datenzugriff-steuern`. **Do not
publish them before the release.** They link to new docs, so publish those first. They
name the Quillmere workspace but do not link to it. Once it is in the showcase, add the
link to the first point in `content/topics/{en,de}.ts`.

Older pages still have the wording that step 1 of the marketing plan says to fix, such
as "every read". We did not change it.

## Video and article

The video *What's in your support cases?* (4:08) and the article
`/blog/articles/what-is-in-your-salesforce-cases` (English and German) use this workspace.
**Publish them after the release, the docs and the pages.** They cite Google Threat
Intelligence and Cloudflare on the August 2025 theft. They say it was not a flaw in the
core Salesforce platform, and the article and YouTube description say that Classifyre
would not have stopped it. The article's search was run on the real org with the
read-only login: SOSL found both planted AWS keys, and SOQL cannot filter case
descriptions.

## Before release

1. Review and merge this work. The branch also contains PR 15.
2. Tell users to run a full rescan (fix 1).
3. Replace both Salesforce secrets, then update `.env` and the source.

## Final run

| Check | Result |
| --- | --- |
| `battle.py`, all checks | 29/29 |
| `ui_tour.py`, all checks | 0 failed |
| CLI tests for the changed areas | 198 passed, 69 skipped. The full CLI suite was not run, because it overloads the machine while the stack is up |
| API tests for the changed areas | 1,100 passed |
| Web unit tests | 628 passed. Component and end-to-end suites were not run |
| Type checks and lint | No errors in the API, the changed CLI modules or the site. Web: types pass, and the changed files have no lint errors |
| Site and docs builds | Both pass. The 4 new pages: no broken internal links, console errors or sideways scrolling, on desktop and phone. Headings are in order |
| Salesforce credentials in files that could be committed | None found |
