# Showcase

Thirteen workspaces that show what Classifyre does. Their databases, the Iceberg
catalog, Azure blob and a small API run in a side namespace (`showcase-sources`,
about 400 MB of memory); files and table data are in one Backblaze B2 bucket, a
folder per data set. People, companies and identifiers are generated
(`seed/common.py` says how) and cannot belong to anyone; Salesforce and Databricks
are real services with test data.

| Workspace | Script | What it shows |
| --- | --- | --- |
| Salesforce CRM Governance | `crm.py` | Salesforce, billing and usage in one report; masks, rows per region |
| Data Access Requests | `exception.py` | requests with a reason and an end date; agents sort them, people decide |
| Group Revenue Reporting | `entities.py` | five systems, three countries, one report; each controller their own rows |
| Data Sharing with Partners | `sharing.py` | live rows for a partner and an auditor instead of files |
| Data Governance for AI Assistants | `assistants.py` | what AI may read: identifiers removed, salaries closed |
| MCP Access for Every Team | `teams.py` | three people, three assistants, one MCP server |
| Personal Data & Secrets Discovery | `leaks.py` | personal data and keys in files, followed up in cases |
| HR Data Governance (DSGVO) | `workscouncil.py` | HR reports without names or salaries |
| Supplier Risk & NIS2 | `suppliers.py` | payments, contracts and register notices in one list |
| Lakehouse & Database Governance | `lakehouse.py` | one catalog over table formats, databases and cloud |
| Personal Data in Every File Type | `formats.py` | one file share in over forty formats, findings and SQL |
| Data Products | `dataproducts.py` | a retailer's Data Products, simple to complex: consent, dbt, versions, health, BI and AI agents ([DATA-PRODUCTS.md](DATA-PRODUCTS.md)) |
| Data Product Examples | `examples.py` | 48 Data Products from a simple SELECT to Spark, each one explained: SQL, dbt, table formats, Python workflows, metrics ([EXAMPLES.md](EXAMPLES.md)) |

## Made to grow

Each workspace is two files: `seed/<name>.py` makes its data, `setup/<name>.py`
configures the workspace. Both can be rerun, so a workspace grows by editing them:

- **A file or a format** (File Formats): one function in `seed/formats.py` and one
  line in its `FILES`. Audio, video and old Word files come from `seed/tools/media.py`
  (a Mac: `say`, `afconvert`, `textutil`) and are kept in `seed/fixtures/formats`.
  Columns are masked by their name (`MASKS` in `setup/formats.py`), so new tables
  get masks without a change there.
- **A system** (Lakehouse): one entry in `_bodies()` of `setup/lakehouse.py`, its data
  in `seed/lakehouse.py`.
- **A table in a database**: a list of rows under `postgres` in the seed's `build()`.
- **A Data Product** (Data Products): a step in `setup/dataproducts.py` and its assertions in
  `check`; see [DATA-PRODUCTS.md](DATA-PRODUCTS.md). Its dbt project is `seed/dbt/bergfeld`.
- Then `./seed.sh <name>` and `./run.sh <name>.py sources govern`.

An S3 source reads one folder of the bucket (`scope.prefix`). SQL names a file's
table after its folders: `open-lakehouse/csv/newsletter_optins.csv` in the source
`object_storage_s3` is `object_storage_s3.open_lakehouse_csv.newsletter_optins`.

## Build it on the dev stack

```bash
# once: the sources (the B2 keys come from .env, see below)
./install.sh -f chart/values-dev.yaml
./seed.sh                      # every data set, or the ones you name: ./seed.sh formats
setup/iam.sh                   # groups and people in the `default` organization

# per workspace: all steps, or the ones you name
./run.sh teams.py
./run.sh teams.py govern meaning
./run.sh teams.py publish      # public, read-only

cd setup && uv run --with playwright,httpx,pyarrow,pillow python boards.py   # arranges the case boards
```

Steps can be repeated. `MISSING=1` scans only sources without a complete scan,
`NOSCAN=1` saves settings only, `REDO=1` writes cases and datasets again.

- **Salesforce** reads its login from `../quillmere-payroll/.env` (not in git). The
  reader login is the only one Classifyre gets; the writer login is for seeding.
- **Databricks** needs `DATABRICKS_TOKEN`, `DATABRICKS_URL`, `DATABRICKS_WAREHOUSE`.
- **Agents** stay paused until `SHOWCASE_AI_KEY=… SHOWCASE_AI_URL=… SHOWCASE_AI_MODEL=… ./run.sh exception.py agents_on`.
  Run `create sources govern agents`, then `agents_on`, then the other steps: the agents answer the requests themselves.
- **Backblaze B2.** `.env` (not in git) holds `B2_READ_KEY_ID`, `B2_READ_KEY`,
  `B2_MAINTAIN_KEY_ID` and `B2_MAINTAIN_KEY`, two application keys limited to the
  bucket `classifyre-showcase`. Classifyre only gets the read key (list and read);
  the maintain key (also write and delete) is for `seed.sh`. `install.sh` passes
  them to the chart's Secret through stdin. The local cluster and the showcase use
  the same bucket, so seeding either rewrites the files of both. Their Iceberg and
  DuckLake catalogs keep their data apart: the showcase sets
  `objectStorage.catalogPrefix: showcase-`.
- **Files Classifyre keeps itself** (uploads, results of workflows) go to a small S3
  server in the namespace, SeaweedFS, not to B2: those keys can only read. `files()` in
  `setup/sc.py` is its source, `keep_files()` opens it for workflows and tests it. Its
  keys are `credentials.filesKeyId` and `filesKey`, yours to make up. One copy on one
  volume, no backup.
- **No SQL Server or Trino.** Their images take 1.3 to 1.7 GB of disk and their
  servers over 900 MB of memory each. The Austrian ERP is a PostgreSQL database,
  and the warehouse's stock and deliveries are Iceberg tables.

`setup/iam.sh` refuses usernames that exist outside its organization: usernames are
shared by the whole realm, and setting a password would take the account over.

## Database connections

Each awake workspace holds about five queue connections in the worker, plus a query
pool. Ten more workspaces can use up `max_connections` (errors with code `P2037`).
Pause the ones you are not working on; a paused workspace stays readable and public:

```bash
./run.sh pause.py pause crm-revenue-governance zero-copy-data-sharing
```

## Moving to the showcase

1. **Room first.** Check `SHOW max_connections` and `pg_stat_activity` there. On
   2026-12-14 it was 46 of 100 with nine workspaces. Move the new ones paused.
2. **Sources.** `./install.sh -f <your values>` with your own passwords (`values.yaml`
   lists them), then `NS=showcase-sources CLI_IMAGE=… ./seed.sh`. Names are the same,
   so source settings need no change except the passwords. The bucket is already
   filled: seed only what changed.
3. **People.** `SHOWCASE_PASSWORD=… NS=classifyre setup/iam.sh`. Never reuse the local one.
4. **Workspaces.** Run the scripts against the showcase (`API_URL`, `KC_URL`,
   `SHOWCASE_PASSWORD`). This is simpler than copying the schemas: source logins are
   encrypted per instance and groups have other ids there.
5. **Boards, publish, pause.** `boards.py`, then `publish`, then `pause.py pause`.
   Delete the `seed` pod.

The scripts sign in with the password grant of the client `lab-cli`, which only the dev
realm has. The showcase needs such a client for the time of the move; remove it after.
