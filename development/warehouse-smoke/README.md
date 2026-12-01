# Warehouse smoke tests

Checks governed SQL on databases read through live connectors
(`docs/prd/QC-query-connectors.md`, QC5). Every record and credential here is
invented and local.

## SQL Server, on the dev stack

Needs the dev stack (`scripts/dev/start.sh`), the lab's shop PostgreSQL
(`lakehouse-lab/compose.search-graph.yaml`) and a CLI image with the pinned
DuckDB extensions (`scripts/dev/build-cli-dev-image.sh`). Restart the query
worker after changing `apps/cli/src/query`.

```bash
development/warehouse-smoke/skaffold.sh          # set up, scan and check
development/warehouse-smoke/skaffold.sh --check  # check only
```

- It works only in its own tenant and workspace, `qc5-lab`, with two people:
  `qc5.admin`, and `qc5.reader`, who has a masked column and a row rule.
- SQL Server runs from `lakehouse-lab/compose.warehouses.yaml`, capped at 3 GB
  and on `127.0.0.1:14333`. Classifyre signs in as `lab_reader`, which can only
  read. The source trusts the server's self-signed certificate; a real one
  should not.
- It checks REST, the SQL gateway and MCP: exact decimals, date filters that
  run at the source, dates past 2262, a join with PostgreSQL, masks, row rules
  on a case-insensitive database, and refused writes and functions. What SQL
  Server was asked is read from its own log (Extended Events), not from
  Classifyre's statistics.

Skaffold picks other local ports when its own are taken (`kubectl` shows them:
`pgrep -fl port-forward`). Then set `API_URL`, `KC_URL` or `SQL_PORT`, for
example `SQL_PORT=25433`.

To stop: `docker compose -f development/lakehouse-lab/compose.warehouses.yaml stop`.

## Your own Snowflake, BigQuery or Redshift

These are previews: off until you turn them on, and not tested on a real
account until you run this. Use a **test** account and only the invented data.
`smoke.py` never has the warehouse's credentials: they stay in the Classifyre
source. It only starts queries in Classifyre, and changes nothing there or in
the warehouse.

1. **Make the data.** Run `seeds/<warehouse>.sql` in the test account, and make
   the read-only login it describes. It makes a small table, `qc5_orders`. Set
   a spending limit first: a resource monitor (in the Snowflake script), a low
   maximum bytes billed (BigQuery), or a usage limit (Redshift Serverless).
2. **Turn on that one type** in the instance you test, for example in a Helm
   values file, then deploy it:

   ```yaml
   api:
     cliJobs:
       query:
         previewSources: [SNOWFLAKE]   # or BIGQUERY, or REDSHIFT
   ```

   The CLI image must be built from this branch: it has the clients.
3. **Add the source** in Classifyre with the read-only login, limit it to this
   data, and scan it.
4. **On the table `qc5_orders`, as its owner:**
   - give a second person Data reader (masked) on the table;
   - mask `email` (redact);
   - turn on row filtering: that person's group sees `region` in `EU`, and your
     own group sees every row.
5. **Get a token for each person**, in the way your instance signs people in,
   and keep them out of your shell history:

   ```bash
   export API_URL=https://classifyre.example.com/api   # what comes before /<workspace>/
   export WORKSPACE=my-workspace
   read -rs ADMIN_TOKEN && export ADMIN_TOKEN     # the table's owner; may see the audit log
   read -rs READER_TOKEN && export READER_TOKEN   # the second person
   ```

   Tokens expire after some minutes: a run that ends in `HTTP 401` needs new ones.
6. **Run it:**

   ```bash
   cd development/warehouse-smoke
   uv run --no-project --with httpx --with pyarrow python smoke.py --source snowflake
   # shows the cost and stops; add --yes to accept it and run
   ```

   Pass a PostgreSQL column that holds 1 to 4 once each as well, to check a
   join: `--join shop.public.ids.id`. It may be left out of a first try, but
   joining a warehouse with PostgreSQL has to pass before its preview ends.
7. **Do the MANUAL checks it lists.** The most important one is the warehouse's
   own query history: the query for it is at the end of `seeds/<warehouse>.sql`.

`PASS` and `FAIL` are what the script checked itself. `MANUAL` means nobody has
checked it yet, and `SKIPPED` that it was not run; neither counts as passed.
The report in `.reports/` (not
committed) holds results only: no data, no tokens. A warehouse stays a preview
until every check, the manual ones included, has passed on a real account.

**Afterwards**, drop the table, login and (for Snowflake) warehouse and resource
monitor that `seeds/<warehouse>.sql` made. The script never removes anything.

`--source mssql` runs the same checks on the lab's SQL Server, to test the
script itself.
