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
