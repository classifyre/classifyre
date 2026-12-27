# Metrics lab

A workspace of the dev stack where metrics and business objects
([PRD OSI](../../docs/prd/semantic_layer/README.md)) are tried on real sources:
Fennmark Supply, a trading company with a shop database in PostgreSQL and the
same tables as Parquet files on S3. Everything in it is invented.

| Person | Group | Reads |
| --- | --- | --- |
| signe.aldous | admins | administrator of the workspace |
| tilo.brackmann | data-platform | owns the sources and the Data Products |
| petra.iversen | analysts | the products, with masks |
| colm.hadley | controlling | the products in clear |
| noor.beekman | sales-north | the rows of one region |
| edda.ruiter | partners | nothing |

Needs `scripts/dev/start.sh --s3` (the S3 server) and an up-to-date CLI image
(`PULL=missing scripts/dev/build-cli-dev-image.sh`).

```bash
./iam.sh                               # organization, groups, people
./seed.sh                              # tables in PostgreSQL and on S3
./run.sh lab.py create sources govern  # workspace, scan, owners, masks
./run.sh lab.py products               # three Data Products, grants, a row filter
```

`worker_check.py` asks the query code itself and compares every number with SQL
written by hand:

```bash
kubectl -n classifyre-dev exec -i deploy/classifyre-query-worker -- \
  sh -c 'cd /app/apps/cli && .venv/bin/python -' < worker_check.py
```

The API from draft to answer, as each kind of reader, and what makes a version:

```bash
./run.sh api_check.py
./run.sh version_check.py
```
