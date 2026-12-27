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

Agents over MCP as five people, and the chat on the Metrics tab with a scripted
stand-in for the model. `agent_ask.py` asks a real agent and needs a signed-in
`claude`:

```bash
./run.sh agent_check.py
uv run -q --with playwright --with httpx --with pyarrow python chat_check.py
./run.sh agent_ask.py
```

Business objects: writing, proposing and approving them, and the tables that
hold them:

```bash
./run.sh objects_check.py
```

The same in the browser: the model view, the Properties tab and "This table holds":

```bash
uv run -q --with playwright --with httpx --with pyarrow python model_check.py
```

Metrics and business objects as Ossie files, with a column hidden for a moment,
and upstream's validator over every file:

```bash
./run.sh ossie_check.py
uv run -q --with playwright --with httpx --with pyarrow python model_check.py files files-glossary
```

Ossie files in, as drafts, with hostile files among them. The business objects go
into a workspace of their own, `metrics-lab-import`, whose glossary is emptied
before and after:

```bash
./run.sh import_check.py
uv run -q --with playwright --with httpx --with pyarrow python model_check.py import import-glossary
```

The read-only Ossie API, called by a client generated from upstream's
`rest/openapi.yaml`, and business objects over MCP:

```bash
./run.sh rest_check.py
./run.sh agent_check.py objects
```
