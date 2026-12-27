# Architecture overview

As of 2026-12-24, version 1.0.4-SNAPSHOT. The drawings are views of the [model](README.md#the-model).

## In one paragraph

The **API** decides, the **CLI** touches data, **PostgreSQL** remembers. The API (TypeScript) knows who may do what and starts a CLI process (Python) for every scan, query or piece of user code. The CLI process connects to the customer's systems, does the work, posts the result back over REST and ends. All durable state is in PostgreSQL, and files are in object storage. Web signs people in and passes requests on.

## What runs

| Container | Image | Role | Kubernetes default | Can run several times |
| --- | --- | --- | --- | --- |
| Web | web | Pages, session, proxy | 2 to 10 pods | yes |
| API | api | REST, MCP, WebSockets, orchestration | 2 to 10 pods | yes, except live updates ([G-02](gaps.md#g-02)) |
| Background worker | api | Queues, schedules, embeddings, webhooks, email | 1 pod | yes, scaling is off |
| SQL gateway | api | PostgreSQL protocol for BI tools | 1 pod, with a catalogue sidecar | yes, scaling is off |
| Query worker | cli | Governed reads, one process per query | 1 to 5 pods | yes |
| CLI job | cli | Scans, tests, notebooks, workflows, overflow queries | a Job per run | yes |
| Identity server | Keycloak | People, tenants, groups | 1 pod | possible, not the default |
| PostgreSQL | external, CloudNativePG or embedded | All state | depends on the choice | depends on the choice |

API, worker and SQL gateway are one image with a different `SERVICE_ROLE` ([ADR 0002](../adr/0002-one-api-image-with-process-roles.md)).

## The two deployments

| | Kubernetes | All-in-one container |
| --- | --- | --- |
| For | production | trials, small single-host installations |
| API, worker, SQL gateway | three Deployments | one process, `SERVICE_ROLE=all` |
| CLI work | Kubernetes Jobs | subprocesses of the API |
| Entry | Ingresses for `/`, `/api`, `/mcp`, `/socket.io`; TCP for SQL | Caddy on one port, SQL on another |
| PostgreSQL | external, CloudNativePG or embedded | bundled, or external by `DATABASE_URL` |
| Files | S3-compatible storage | a folder on the volume, or S3 |
| Separation of user code | own pod, no platform key for notebooks, queries and workflows | own process, same system user ([WF §7](../prd/WF-workflows.md)) |
| Failure | pods restart and move | the container is the unit of failure |

Both use the same images and are tested by the same smoke test ([ADR 0009](../adr/0009-two-deployments-from-the-same-images.md)).

## How a scan works

1. Somebody runs a source, or its schedule is due. The API or the worker checks the limit for scans at the same time; above it, the run waits.
2. The source's settings are decrypted and handed to a new CLI process.
3. The CLI lists assets, samples content, turns files into text, and runs detectors over it.
4. It posts assets, findings and lineage in batches, and retries for minutes if the API is busy or restarting. Ingest repeats safely because assets have fixed ids.
5. The process that started the run follows its status and log. Runs whose Job has disappeared are marked as lost and free their place.
6. Afterwards the worker computes embeddings, finds duplicates, matches inquiries, refreshes counts and sends events.

## How a governed read works

The app, exports, MCP and BI tools share one path ([ADR 0007](../adr/0007-governed-reads-run-in-duckdb-with-a-warm-worker.md)):

1. The API works out which tables the person may read, with which masks and row filters, and checks the SQL.
2. The query worker checks the SQL again, attaches the sources to an isolated DuckDB, and exposes only views with masks and filters built in.
3. The result goes back with a token that is valid for this run only, and the read is recorded with person, tables and channel.

What a finding *found* follows the same rule: people without the right to see it, or to read that table in clear, see it hidden.

## Where state lives

| State | Where | Separated by |
| --- | --- | --- |
| Tenants, workspaces, grants, people | control database | one per installation |
| Assets, findings, vectors, cases, governance, audit trail | tenant database | database and login per tenant, schema per workspace |
| Queues | tenant database | one pg-boss schema per workspace |
| Source credentials | tenant database, AES-256-GCM | one key per installation, outside the database |
| Accounts, passwords, sessions of the identity server | identity database | one per installation, organizations per tenant |
| Uploads, scan logs, workflow tables | object storage | prefix per kind and workspace |
| Packages and models | cache volume | shared, can be lost |
| Live logs and WebSocket rooms | memory of one process | lost on restart |

## Who trusts whom

| From | To | Proof |
| --- | --- | --- |
| Browser | web | session cookie, issued after sign-in at the identity server |
| Web, or a client | API | access token, checked on every request; each route declares a capability |
| AI agent | API (MCP) | token of a person; tools are limited by that person's rights |
| BI tool | SQL gateway | SCRAM with a SQL connection that belongs to a person |
| Scan, test and evaluation jobs | API | internal key |
| Query and workflow jobs, query worker | API | token of the one run |
| API | query worker | bearer token |
| API | Kubernetes | service account that may manage Jobs in its namespace |
| Webhook receiver | worker | signature over the event |
| Worker | mail server | TLS, and the account of the mail server. No other process has it |

## What leaves the installation

Nothing by design, except what an operator or admin configures: the sources themselves, an AI provider, webhook receivers, a mail server, a Spark server, a telemetry collector and product analytics in the browser (off unless a project token is set). Installing connector packages and downloading models needs PyPI and Hugging Face, or mirrors of them.

## Limits to plan with

- A query uses the memory of one process, plus disk. There is no distributed engine, except Spark for workflows.
- Queries on ODBC and custom sources start a Job and take seconds.
- Workflow jobs at once: 2 per installation unless set, and as many tests, 4 GB each ([WF §5d](../prd/WF-workflows.md)).
- One workflow table: 5 GB. One input to Spark: 1 GB.
- Four queue handlers run at once per installation by default, however many workspaces there are.
- Connections: pool size, times active workspaces, times API and worker pods, plus five for each active workspace's queues, must fit PostgreSQL's limit.
- Every upgrade migrates every workspace schema ([G-08](gaps.md#g-08)).

## Where the next solution plugs in

| Need | Extend | Not |
| --- | --- | --- |
| Another data source | a connector in `apps/cli/src/sources`, and one in `query/connectors` for SQL | an integration inside the API |
| Another way to read data | a channel on the data query module | a new path to rows |
| React to something that happened | a consumer of domain events, or a webhook | polling tables of another module |
| Regular background work | a pg-boss queue in the worker | a timer in the API |
| Customer code | a workflow or notebook, as a CLI job | code loaded into the API |
| Another AI provider | `apps/api/src/ai/providers` | a second client |
| Access from outside | REST or MCP with a declared capability | a direct database login |
