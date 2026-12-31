# Classifyre – Data Governance & Data Products (All-in-One Docker Image)

Data governance and enforced Data Products in one container. Classifyre
finds personal data and secrets across the systems you already run, masks them
automatically inside the query, packages live cross-source SQL and externally
built tables (dbt, Databricks, Spark) into versioned **Bitol ODPS v1.1 / ODCS
v3.2 Data Products**, and lets people and AI agents (MCP) read everything with
SQL, Excel and Power BI — with every read logged. Everything is Apache-2.0,
including sign-in, roles, masking, and Data Products.

The container holds the whole product: the web UI, the API, the background
worker, the Python scan workers, and a PostgreSQL database. One `docker run`, no
dependencies to provision, nothing to connect.

This is the fastest way to try Classifyre on real data, and it is a reasonable
way to run it for one person or a small team. For a larger team, or for anything that has to
survive a machine dying, use the [Helm chart](https://github.com/classifyre/classifyre/tree/develop/helm/classifyre) instead — it
runs the same code as separate, independently scalable workloads.

A 7-minute walkthrough of this image: the install, a first scan, SQL from pgAdmin
and Metabase, and the one-command update.

[![Run Classifyre on Your Laptop: Docker All-in-One Quick Start](https://img.youtube.com/vi/rdN2UWs3a0o/maxresdefault.jpg)](https://www.youtube.com/watch?v=rdN2UWs3a0o)

Step by step, with every setting: [Data governance on your laptop](https://www.classifyre.com/blog/articles/data-governance-on-your-laptop-docker/).

---

## Quickstart

```bash
docker run -d --name classifyre \
  -p 3000:3000 \
  -p 5433:5433 \
  --shm-size=1g \
  -v classifyre-pgdata:/var/lib/postgresql/data \
  -v classifyre-data:/var/lib/classifyre \
  -v classifyre-uv-cache:/cache/uv \
  classifyre/all-in-one:latest
```

Then open **http://localhost:3000** and sign in as **`classifyre`**, temporary
password **`classifyre`** — no need to look up a bootstrap secret. On first sign-in
you will be asked to choose a new password. On another port or host, tell the
container its address with `-e CLASSIFYRE_URL=http://localhost:8080`: sign-in
only sends people back to that address.

The first boot initialises the database, applies the migrations, sets up
sign-in and creates a workspace called `default`. On a laptop that takes a
minute or two; opening **http://localhost:3000** while it prepares shows a
status screen that refreshes automatically as soon as everything is ready. You
can also watch progress with:

```bash
docker logs -f classifyre
```

Nothing leaves your machine: the accounts live in the identity server inside
the container, and there is no telemetry you have not opted into.

### What to do next

1. **Add a source** — a folder you mounted, an S3 bucket, Confluence, Jira, a
   Git repository, a database, or a lakehouse. Sources live under *Sources → New*.
2. **Turn on detectors** — these decide what counts as personal data or a
   secret, and so which columns get masked or hard-blocked as Restricted.
3. **Run a scan**, then open the **SQL** page: classified columns come back
   masked until someone is granted the unmasked role.
4. **Publish a Data Product** — package live cross-source SQL or an externally
   built table (dbt, Databricks, Spark) into a versioned, contract-enforced
   Data Product (`products.<slug>.<port>`) with owner sign-off and Bitol ODPS
   v1.1 / ODCS v3.2 export.
5. **Connect Power BI, Excel, DBeaver or an MCP AI agent** through a SQL
   connection ([below](#connecting-power-bi-excel-and-other-sql-clients)) or
   **Settings → MCP Server**, and check the activity log to see who read what.
6. If something does leak, work the findings into **cases**.

---

## Requirements

|  | |
|---|---|
| **Memory** | **2 GB minimum** (compact mode for laptops and small VPSes), **4 GB recommended**, 8 GB for heavier multi-source workloads. The container refuses to start below 2 GB rather than dying halfway through your first scan. |
| **CPU** | 2 cores minimum. Scans are CPU-bound. |
| **Disk** | ~7 GB for the image and the database, plus room for what you scan. |
| **Shared memory** | `--shm-size=1g` (or `--shm-size=512m` in 2 GB compact mode). See [troubleshooting](#dev-shm-is-too-small). |

On **macOS and Windows**, Docker Desktop often defaults to 2 GB, which now boots
in compact mode out of the box. Raising it to 4–8 GB in **Settings → Resources →
Memory** gives faster scans and more headroom for parallel queries.

On **Linux**, the container sees the host's memory unless you pass `--memory`.

The image runs on `linux/amd64` and `linux/arm64` (Apple Silicon included), with
no emulation on either.

---

## What is inside

| Process | Port | What it is |
|---|---|---|
| Caddy | **3000** | the app and its API; routes to the two servers below |
| SQL gateway | **5433** | SQL connections for Power BI, Excel, DBeaver, `psql` (PostgreSQL protocol; TLS optional, off by default) |
| Web UI | 3100 (internal) | Next.js, and the bundled documentation at `/docs` |
| API + worker | 8000 (internal) | REST, WebSockets, job queues, embeddings, and the parent of every scan |
| Query worker | 8090 (internal) | warm Python/DuckDB fork server for governed SQL queries |
| Identity server (Keycloak) | 8180 (internal) | sign-in, people, groups and tenants; reached through the web UI at `/iam` |
| PostgreSQL 18 + pgvector | 5432 (internal) | all data, the identity server's too |
| SQL catalog PostgreSQL | Unix socket (internal) | ephemeral metadata-only PostgreSQL catalog backing the SQL gateway |

They are supervised by [s6-overlay](https://github.com/just-containers/s6-overlay),
which restarts anything that dies and makes `docker stop` and `docker restart`
behave the way you expect.

Two ports are published: 3000 (the app) and 5433 (SQL connections). Postgres binds to loopback inside the container's
own network namespace and is not exposed, deliberately — which is also why the SQL gateway is on 5433, not 5432.

The Python scan workers are not a service: the API starts one process per scan
and it exits when the scan does — the same lifecycle the Helm chart gets from
Kubernetes Jobs.

---

## Connecting Power BI, Excel and other SQL clients

The API also runs a SQL gateway: BI tools, `psql`, JDBC and ODBC clients connect
with a **SQL connection** made in the app, and read governed tables and
versioned **Data Products** (`products.<slug>.<port>`) through the same masks
and grants as the SQL page. Every read lands in the activity log.

The gateway is on by default and listens on **5433** — not 5432, which the
bundled PostgreSQL holds inside the container (and a laptop often has its own).
Every command above publishes it:

```bash
-p 5433:5433
```

Make a connection in the app (**Settings → SQL connections**), then connect a
tool to `localhost:5433`. In the all-in-one image **TLS is disabled by default**
(`SQL_GATEWAY_TLS_ENABLED=false`), so no certificate is generated or needed in
BI tools or ODBC (`sslmode=disable`). Pass `-e SQL_GATEWAY_TLS_ENABLED=true` to
turn TLS 1.3 on — without a mounted certificate, the container then makes a CA
and a certificate for the address in `CLASSIFYRE_URL` once, keeps them beside
the data, and the app offers the CA for download.

| You want | Do this |
|---|---|
| Another host port, e.g. `15433` | `-p 15433:5433 -e SQL_GATEWAY_PUBLIC_PORT=15433` (the app shows tools the port to use) |
| Another port inside the container | `-e PORT_SQL=6543 -p 6543:6543` |
| Enable TLS (auto-generated CA) | `-e SQL_GATEWAY_TLS_ENABLED=true` (download the CA from the connection dialog) |
| Another name than `CLASSIFYRE_URL`'s host | `-e SQL_GATEWAY_PUBLIC_HOST=sql.example.com` (if TLS is on, remove `/var/lib/classifyre/sql-tls` to make the certificate again) |
| Your own certificate | `-e SQL_GATEWAY_TLS_ENABLED=true` and put `tls.crt` and `tls.key` in `/var/lib/classifyre/sql-tls` before the first start |
| No SQL connections | `-e SQL_GATEWAY_ENABLED=false` |

Full guide, tools and troubleshooting: <https://docs.classifyre.com/deployment/docker/#sql-connections>.

---

## Scanning a folder on your machine

Mount it, then point a source at the path *inside* the container:

```bash
docker run -d --name classifyre \
  -p 3000:3000 -p 5433:5433 --shm-size=1g \
  -v classifyre-pgdata:/var/lib/postgresql/data \
  -v classifyre-data:/var/lib/classifyre \
  -v classifyre-uv-cache:/cache/uv \
  -v "$HOME/Documents/case-files:/data/case-files:ro" \
  classifyre/all-in-one:latest
```

In the UI: **Sources → New → Mounted Folder**, path `/data/case-files`.

Mount read-only (`:ro`) unless you have a reason not to. Classifyre only ever
reads from a folder source, and `:ro` makes that guarantee the filesystem's
rather than the application's.

---

## Configuration

Everything is an environment variable, and everything has a working default.
Pass them with `-e NAME=value`, or put them in a file and use `--env-file`.

### Core

| Variable | Default | Purpose |
|---|---|---|
| `PORT_HTTP` | `3000` | Port inside the container. Usually easier to remap with `-p 8080:3000`. |
| `CLASSIFYRE_BOOTSTRAP_NAMESPACE` | `default` | Slug of the workspace created on first boot. Set to `""` to create your own in the UI. |
| `CLASSIFYRE_MASKED_CONFIG_KEY` | *generated* | Encrypts stored source credentials and MCP tokens. See [backup](#backup). |
| `DEMO_MODE` | `false` | Read-only mode. Blocks every write; for a shared demo instance. |
| `TELEMETRY_DISABLED` / `DO_NOT_TRACK` | unset | Set either to `1` to disable anonymous usage telemetry. |
| `CORS_ORIGIN` | same-origin | Only needed if you serve the UI from another host. |
| `SQL_GATEWAY_ENABLED` | `true` | `false` runs without SQL connections. |
| `SQL_GATEWAY_TLS_ENABLED` | `false` | `true` enables TLS 1.3 (auto-generates or uses mounted certs in `/var/lib/classifyre/sql-tls`). |
| `PORT_SQL` | `5433` | Port of the SQL gateway inside the container. Publish it: `-p 5433:5433`. |
| `SQL_GATEWAY_PUBLIC_PORT` | `PORT_SQL` | Port the app tells tools to use; set it when you publish another host port. |
| `SQL_GATEWAY_DIRECT_TLS` | `true` on public port 443 | The address only takes clients that start with TLS (`sslnegotiation=direct`), because a router in front finds the gateway by host name. The app then says so and adds the option. |
| `SQL_GATEWAY_PUBLIC_HOST` | host of `CLASSIFYRE_URL` | Name tools connect to (and the certificate carries when TLS is enabled). |

### Database

Leave these unset to use the PostgreSQL server inside the image.

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | *bundled* | Set it and the bundled server never starts. See [external Postgres](#using-an-external-postgresql). |
| `POSTGRES_DB` | `classifyre` | Database name (bundled server only). |
| `PGDATA` | `/var/lib/postgresql/data` | Data directory (bundled server only). |
| `CLASSIFYRE_AUTO_MIGRATE` | `true` | `false` skips migrations at startup. Only useful if you run them yourself. |

### Storage for files

Uploaded files, results of workflows and scan logs are kept in the
`/var/lib/classifyre` volume. To keep uploads or results in a bucket instead,
add an S3 source in the app and choose it under **Keep files in**.
`S3_BUCKET` and the settings below it are for scan logs only.

| Variable | Default | Purpose |
|---|---|---|
| `UPLOADED_FILES_DIR` | `/var/lib/classifyre/uploads` | Folder for uploaded files. **This server** is only offered while it can be written to. |
| `WORKFLOW_RESULTS_DIR` | `/var/lib/classifyre/workflows` | Folder for the results of workflows, likewise. |
| `S3_BUCKET` | unset | Keeps scan logs in this bucket instead of the volume. |
| `S3_ENDPOINT` | AWS | Required for SeaweedFS, MinIO, R2, Backblaze, and anything else non-AWS. |
| `S3_REGION` | `us-east-1` | |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | unset | Omit both to use the instance/ambient credential chain. |
| `S3_FORCE_PATH_STYLE` | `true` | Required by most self-hosted servers. Set `false` for AWS. |
| `S3_LOG_PREFIX` | `runner-logs/` | Key prefix for scan logs. |

### Workflows

| Variable | Default | Purpose |
|---|---|---|
| `WORKFLOW_TIMEOUT_SECONDS` | `3600` | How long one run of a workflow may take. |
| `WORKFLOW_MAX_TABLE_BYTES` | `5000000000` | The most bytes one table read or written by a workflow may have, as a Parquet file. Can only be lowered. |
| `WORKFLOW_READ_TIMEOUT_SECONDS` | `1200` | How long one read of a workflow may take, at most 1380. |
| `MAX_CONCURRENT_WORKFLOWS` | `2` | Runs of workflows going on at once; further ones wait. Tests and single cells are counted on their own, with the same limit. `0`: no limit. |

### Email

| Variable | Default | Purpose |
| --- | --- | --- |
| `EMAIL_ENABLED` | `false` | `true` sends notifications by email. Needs a host and a sender. |
| `EMAIL_HOST` / `EMAIL_PORT` | unset / `587` | The mail server or relay. |
| `EMAIL_SECURITY` | `starttls` | `starttls`, `tls` (usually port 465), or `none` for a relay without a password. |
| `EMAIL_FROM` | unset | Sender, for example `Classifyre <classifyre@example.com>`. |
| `EMAIL_REPLY_TO` | the sender | Where answers go. |
| `EMAIL_USERNAME` / `EMAIL_PASSWORD` | unset | Omit both for a relay without a password. |
| `EMAIL_CA` | unset | Certificate (PEM) of your own authority, if the server uses one. |

### Embeddings

The image ships with a small embedding model already baked in
(`Xenova/all-MiniLM-L6-v2`, 384 dimensions) and runs it on the CPU, so semantic
search and duplicate detection work offline out of the box.

| Variable | Default | Purpose |
|---|---|---|
| `EMBEDDING_PROVIDER` | `transformers-js` | `openai-compatible` to use a remote service instead. |
| `EMBEDDING_BASE_URL` / `EMBEDDING_API_KEY` | unset | The remote endpoint, when using `openai-compatible`. |
| `EMBEDDING_MODEL` | `Xenova/all-MiniLM-L6-v2` | Changing this re-embeds everything. |
| `EMBEDDING_ALLOW_REMOTE_MODELS` | `false` | `true` lets it download a different local model at runtime. |
| `EMBEDDING_BATCH_SIZE` | *autotuned* | Lower it if embedding is starving your scans. |

> **AI providers** (for LLM detectors and the Autopilot) are *not*
> environment variables. They are per-workspace settings, configured in the UI
> under **Settings → AI providers**, and their API keys are encrypted at rest.

### Resources

The container measures the memory and CPU it was given and sizes itself
accordingly. Override any of these only if you have a reason to.

| Variable | Purpose |
|---|---|
| `CLASSIFYRE_NODE_HEAP_MB` | Node heap ceiling. **Bigger is not better** — see [tuning](#resource-tuning). |
| `PG_SHARED_BUFFERS`, `PG_WORK_MEM`, `PG_EFFECTIVE_CACHE_SIZE`, `PG_MAX_CONNECTIONS` | PostgreSQL memory. |
| `MAX_CONCURRENT_RUNNERS` | Scans running at once. |
| `CLASSIFYRE_MAX_POOL_WORKERS` | Detector worker processes per scan. |
| `CLASSIFYRE_QUERY_LOCAL_ROOTS` | `/data`: the folders a Mounted Folder source may point at (comma-separated). Anything else is refused, and so is the image's own state (`/var/lib/classifyre`, `/app`), whatever this says. |
| `QUERY_WORKER_ENABLED`, `QUERY_WORKER_SLOTS`, `QUERY_WORKER_MEMORY_MB`, `CLASSIFYRE_QUERY_WORKER_EXTENSIONS` | The warm SQL query worker (on by default), how many queries it runs at once, the memory it plans them in (a quarter of the container by default), and which DuckDB extensions to preload at startup (empty on constrained hosts so extensions load on demand from `/opt/duckdb-extensions`). |
| `EMBEDDING_WORKER_IDLE_MS` | Idle time in milliseconds before the forked ONNX embedding worker exits to return RAM to the OS (default `120000` in 2 GB compact mode, `180000` on 4 GB hosts, `300000` on larger hosts; `0` keeps it resident). |
| `CLASSIFYRE_MIN_MEMORY_MB` | The 2 GB startup floor. Lower it at your own risk. |

The startup log prints exactly what it chose:

```
[classifyre] memory=8192MB cpus=4 shm=1024MB
[classifyre] node heap=2048MB rss guard=5031MB
[classifyre] postgres shared_buffers=512MB work_mem=16MB effective_cache_size=4096MB
[classifyre] scans: 1 concurrent, 4 worker(s) each
[classifyre] sql queries: 4 at once on the query worker, DuckDB 512MB / 1 thread(s) each
```

---

## Using an external PostgreSQL

```bash
-e DATABASE_URL="postgresql://user:pass@db.internal:5432/classifyre?sslmode=require"
```

The bundled server then never starts, and its volume is unused.

The server must have **pgvector** available, and the user must be able to
`CREATE SCHEMA` and `CREATE EXTENSION` — Classifyre gives every workspace its
own schema and creates them on demand. `classifyre/postgres` (PostgreSQL 18 with
pgvector 1.0) is the image the Helm chart uses and the one this is tested
against.

Migrations run automatically on startup, against a database-wide advisory lock,
so it is safe to point more than one container at the same database.

---

## Resource tuning

Four memory-hungry things share one limit here: PostgreSQL, the Node API (which
also forks a child for embeddings), the web server, and a Python scan process.
The container splits the budget between them at startup.

The counter-intuitive part is the **Node heap**. Raising it past ~2.5 GB usually
makes things *worse*: a larger ceiling means more garbage accumulates before V8
decides to collect, and the process spends its time in major GC instead of
working. If ingestion feels slow, the fix is more concurrency headroom or a
faster disk, not a bigger heap.

If a scan is being killed, give the container more memory rather than moving the
internal splits — they are proportional to what it has.

---

## Update

One command, whatever you started the container with:

```bash
docker run --rm --pull always -v /var/run/docker.sock:/var/run/docker.sock classifyre/all-in-one:latest upgrade
```

It keeps your ports, volumes, `-e` variables and other settings, and updates in
place without copying the database first (fast and needs no extra disk space on
large instances). Back up first if you need to roll back, or add `--backup` on
small instances to copy the database and revert automatically if the new
version does not start. `upgrade --dry-run` shows what it would keep. Docker
Compose users: change the image tag, then `docker compose pull && docker compose up -d`.
When a version brings a newer PostgreSQL major version, the same command converts
the database and keeps the older one.
Never remove the volumes: they are your data. Large instances, going back later,
updating by hand and rootless Docker:
<https://docs.classifyre.com/deployment/docker/#update>.

## Backup

Three things, and you need all of them: every database, and the two key files.

```bash
docker exec classifyre pg_dumpall -U postgres > classifyre.sql
docker exec classifyre cat /var/lib/classifyre/masked-config.key
docker exec classifyre cat /var/lib/classifyre/iam.secrets
```

Without the key, a restored dump still has every stored source credential —
encrypted, and permanently unreadable. Keep it somewhere you would keep a
password, and restore it with `-e CLASSIFYRE_MASKED_CONFIG_KEY=…`.

---

## Troubleshooting

### It exits immediately saying there is not enough memory

Docker is capping the container below 2 GB. On Docker Desktop, raise
**Settings → Resources → Memory** to at least 2 GB (4 GB recommended) and restart Docker. On Linux, check for a
`--memory` flag.

### `/dev/shm` is too small

You will see a warning at startup, and large queries may fail with
`could not resize shared memory segment` (SQLSTATE 53100). PostgreSQL puts
parallel-query buffers in `/dev/shm`, and Docker's default is 64 MB.

Add `--shm-size=1g`. The container disables query parallelism when it detects
the small default, which avoids the crash at the cost of slower queries.

### The first scan is slow

Two things happen once, on the first scan that needs them:

- **Optional Python dependencies** (OCR, ML detectors) install on demand. They
  are cached in `/cache/uv` — keep that volume and it only happens once.
- **Detector models** download the first time a detector that needs one runs.

### Legacy `.doc` / `.xls` / `.ppt` files

These are handled by LibreOffice, which is in the image. If one still comes back
empty, read the extraction error in the scan log rather than assuming the format
is unsupported.

### Looking at the logs

```bash
docker logs -f classifyre                 # everything
docker exec classifyre s6-rc -a list      # which services are up
```

Scan logs are in the UI, per run, and on disk under `/var/lib/classifyre/runner-logs`.

---

## Moving to Kubernetes

The [Helm chart](https://github.com/classifyre/classifyre/tree/develop/helm/classifyre) runs the same images this one is composed
from.

---

## Building it yourself

`docker/Dockerfile` builds nothing of Classifyre. It assembles an image out of artifacts
produced beforehand, which is why CI can build it in a minute and why it is
guaranteed to contain the same bytes as the Kubernetes images:

| Input | Produced by |
|---|---|
| `classifyre/api`, `classifyre/web`, `classifyre/cli` | the root `Dockerfile` |
| build context `models` | the embedding model, fetched once |

So the order is: build the three service images, fetch the model, then assemble.

```bash
# from the repository root
bun install && bun run codegen && bun run build
bash ./scripts/stage-docker-artifacts.sh /tmp/cf-artifacts

for target in web api cli; do
  docker buildx build --target "${target}-final" -t "classifyre/${target}:local" \
    --build-context api-dist=/tmp/cf-artifacts/api-dist \
    --build-context codegen=/tmp/cf-artifacts/codegen \
    --build-context web-dist=/tmp/cf-artifacts/web-dist \
    --load .
done

# The embedding model, downloaded once into a directory the build can copy from.
EMBEDDING_CACHE_DIR=/tmp/cf-models bun run apps/api/scripts/cache-embedding-model.ts

# Note the build context is docker/, not the repository root. The `iam`
# context is the identity server's realm setup and theme, shared with the chart.
docker buildx build docker -f docker/Dockerfile \
  --build-arg BASE_TAG=local \
  --build-context models=/tmp/cf-models \
  --build-context iam=helm/classifyre/files/iam \
  -t classifyre/all-in-one:local --load
```

Build arguments: `BASE_TAG` (which service images to compose, default `latest`)
and `IMAGE_NS` (their namespace).

Base-image versions are pinned as literal `FROM` tags so Dependabot keeps them
current, grouped with the root Dockerfile into one PR. The two it cannot see —
s6-overlay (a release tarball) and PostgreSQL (an apt repository) — are `ARG`s at
the top of the file, tracked by hand.

Then run the smoke test: it boots the image, checks sign-in, the docs,
pgvector and the first-run workspace, then runs the same Playwright smoke test
as the Helm release (sign in, create a workspace, a real scan with findings,
access, SQL, notifications), restarts the container and checks the data
survived. It needs bun and the e2e workspace installed
(`bun install --filter @classifyre/e2e && cd apps/e2e && bunx playwright install chromium`):

```bash
IMAGE=classifyre/all-in-one:local bash docker/scripts/smoke.sh
```
