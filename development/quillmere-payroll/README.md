# Quillmere Payroll: which renewals are at risk?

A demo of governed **live Salesforce** data, joined with PostgreSQL and Iceberg.
Quillmere Payroll sells payroll software in the US and UK. One query finds the
renewals at risk, and each person gets only what they need. The story, demo steps
and video notes are in [`SCENARIO.md`](SCENARIO.md). Findings are in
[`docs/reviews/2026-11-30-salesforce-showcase.md`](../../docs/reviews/2026-11-30-salesforce-showcase.md).

| Source | What is in it |
| --- | --- |
| **Salesforce** (live, read-only login) | 60 accounts, 120 contacts, 80 leads, 90 opportunities, 218 cases |
| **PostgreSQL** `quillmere_product` | Product use per customer and month |
| **Iceberg** `quillmere_billing` (Polaris) | Invoices, days overdue, bank details |

## People

Workspace `quillmere-renewals`. Everyone's password is `Quillmere-Demo-2026`
(local dev stack only).

| Person | Group | What they see |
| --- | --- | --- |
| Nora Castell, `nora.castell` | `/revops` | Every region. Names `****`, email hashed, phone last four, case text and deal notes `****`. No bank-change codes or discount floors |
| Caleb Ruiz, `caleb.ruiz` | `/sales/sales-west` | West accounts, contacts and deals, in clear. No bank-change codes, cases, use or invoices |
| Yuki Tanabe, `yuki.tanabe` | `/finance` | Invoices only, bank details last four |
| Lena Hartog, `lena.hartog` | `/privacy-office` (steward) | Original values; sets levels and masks |
| Idris Bello, `idris.bello` | `/data-platform` (owner) | Original values; runs the workspace |
| Mara Voss, `mara.voss` | `/admins` (tenant admin) | No rows where row rules are on |

## Salesforce logins

Put both in `.env` (gitignored; `chmod 600`). **They are never swapped.**

```bash
SF_INSTANCE_URL=https://<my-domain>.my.salesforce.com
SF_WRITER_CLIENT_ID=…      # seed, schema and teardown scripts only
SF_WRITER_CLIENT_SECRET=…
SF_READER_CLIENT_ID=…      # the only login stored in Classifyre
SF_READER_CLIENT_SECRET=…
```

The reader app must run as its **own user** with the `Minimum Access - Salesforce`
profile. `schema.py --assign` gives that user the read-only permission set. The old
profile of the current reader user is in `.runs/reader-profile-before.json`.

## Rebuild

Needs the skaffold dev stack and the lakehouse lab with `shop-pg`
(`development/lakehouse-lab/README.md`). Run from the repository root.

```bash
PY="uv run -q --with httpx python"; SEED=development/quillmere-payroll/seed
# 1. Check the org. Each login gets a token, then only reads.
$PY $SEED/preflight.py
# 2. Fields and permission sets: validate, deploy, assign.
$PY $SEED/schema.py && $PY $SEED/schema.py --apply && $PY $SEED/schema.py --assign
$PY $SEED/preflight.py      # the reader must show "can write to: none"
# 3. Data. Safe to rerun: records are matched by Classifyre_Demo_Id__c.
$PY $SEED/load_salesforce.py --apply
(cd development/lakehouse-lab && docker compose --profile tools run --rm -T \
  -v "$PWD/../quillmere-payroll/seed:/qm:ro" tools python -B /qm/load_lab.py)
# 4. People, workspace, detectors, sources, scans.
development/quillmere-payroll/setup/iam.sh
development/quillmere-payroll/run.sh workspace.py --scan
# 5. Owners, levels, masks, grants, row rules, saved query, SQL connection.
development/quillmere-payroll/run.sh govern.py
development/quillmere-payroll/run.sh connections.py
# 6. Checks: people, bypasses, SQL connection, AI agent, website demo.
development/quillmere-payroll/run.sh battle.py
uv run --with playwright --with httpx --with pyarrow \
  python development/quillmere-payroll/clients/ui_tour.py   # KF_CHROME=<browser> if needed
```

Wait about 30 seconds after step 5 before the checks: levels are cached briefly.
Evidence, screenshots and passwords go to `.runs/` (gitignored).

## Remove it from Salesforce

```bash
$PY $SEED/teardown.py                      # lists what would go; changes nothing
$PY $SEED/teardown.py --records            # deletes the kit's records
$PY $SEED/teardown.py --records --schema   # also its fields and permission sets
```

Only records whose demo ID starts with `QMP-`, and only fields and permission sets in
`schema.MANIFEST`, can be removed. **Only the preview has been run.** Teardown does not
restore the reader's old profile or touch the workspace or the lab tables.

## Good to know

- **The dates are fixed at 30 November 2026** (`company.TODAY` and
  `renewals_at_risk.sql`), so the answer stays the same. Change both together.
- **Keep the website in step.** The Salesforce page's demo shows this workspace's real
  results. Check `D1` fails if they differ. A new workspace makes new email hashes, so
  after a rebuild elsewhere, update `apps/marketing/src/components/demos/crm-demo.tsx`.
- **Over a SQL connection, quote mixed-case columns** (`"Customer_Ref__c"`).
- **The org's duplicate rules stay on**, so every lead needs its own name and company.
- **The first scan downloads the GLiNER model.** The detector reads only opportunities.
- **After a Prisma schema change**, restart the API and worker (`scripts/dev/README.md`).
- **If the Salesforce secrets change**, update `.env` and rerun `workspace.py`.
