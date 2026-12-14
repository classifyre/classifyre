# Showcase

Ten workspaces that show what Classifyre does, with their sources in a small side
namespace (`showcase-sources`). People, companies and identifiers are generated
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

## Build it on the dev stack

```bash
# once: the sources
helm upgrade --install showcase-sources chart -n showcase-sources --create-namespace -f chart/values-dev.yaml
./seed.sh                      # every data set; SQL Server only with --mssql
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
- **SQL Server and Trino** are off unless a scan or a query needs them; each takes about
  900 MB of memory: `--set onDemand.mssql.running=true --set onDemand.trino.running=true`.

The other services need about 250 MB of memory together and a few MB of data.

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
2. **Sources.** Install the same chart with your own passwords (`values.yaml` lists them),
   then `NS=showcase-sources CLI_IMAGE=… ./seed.sh`. Names are the same, so source
   settings need no change except the passwords.
3. **People.** `SHOWCASE_PASSWORD=… NS=classifyre setup/iam.sh`. Never reuse the local one.
4. **Workspaces.** Run the scripts against the showcase (`API_URL`, `KC_URL`,
   `SHOWCASE_PASSWORD`). This is simpler than copying the schemas: source logins are
   encrypted per instance and groups have other ids there.
5. **Boards, publish, pause.** `boards.py`, then `publish`, then `pause.py pause`.
   Scale SQL Server and Trino to zero and delete the `seed` pod.

The scripts sign in with the password grant of the client `lab-cli`, which only the dev
realm has. The showcase needs such a client for the time of the move; remove it after.
