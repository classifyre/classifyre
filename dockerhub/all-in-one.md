<div align="center">
<img src="https://www.classifyre.com/clasifyre_icon.png" alt="Classifyre" width="96" />

# Classifyre All-in-One

**Enforced Data Products & sovereign data governance in a single Docker image: ODPS v1.1 + ODCS v3.2, masking, RLS, SQL & MCP.**

</div>

Classifyre is a 100% Apache-2.0 sovereign data governance platform you run yourself: one governed way into the systems you already run (databases, lakehouses, dbt/Databricks/Spark outputs, file shares, Confluence, Jira, SharePoint, S3, Git). Departments, roles and groups from your directory decide who sees which tables, rows and columns; personal data is **masked inside the query** (with strict-floor inheritance and hard-blocked Restricted fields) until someone is cleared to see it; teams package live cross-source SQL and externally built tables into versioned, self-policing **Data Products** (`products.<slug>.<port>`) with Bitol **ODPS v1.1 / ODCS v3.2** contracts; and people consume them in SQL, Excel, Power BI and **AI agents over MCP**. Every read is logged; nothing leaves your servers. Detectors classify what is personal (PII, secrets, security misconfigurations), and when something does leak you work it like an analyst: standing inquiries, duplicate detection, cases and hypotheses, with an AI autopilot doing the legwork in between.

This `classifyre/all-in-one` image is the fastest way to try Classifyre: the web UI, the API & MCP server, the SQL gateway, the background worker, the Python scan & DuckDB query workers, and a PostgreSQL database with pgvector — all in one container. One `docker run`, no dependencies to provision, nothing to connect. Ideal for local scanning, evaluations, and rapid prototyping.

For a team, or for anything that has to survive a machine dying, use the [Helm chart](https://github.com/classifyre/classifyre/tree/develop/helm) (`classifyre/classifyre-core`) instead — it runs the same code as separate, independently scalable workloads.

📚 Full documentation: **https://docs.classifyre.com** — start with [Data Products](https://docs.classifyre.com/data-products/) · [Deployment](https://docs.classifyre.com/deployment/) · [Sources](https://docs.classifyre.com/sources/) · [Detectors](https://docs.classifyre.com/detectors/) · [MCP Server](https://docs.classifyre.com/settings/mcp-server/)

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

Then open **http://localhost:3000** and sign in as **`classifyre`** with temporary password **`classifyre`** (you will be asked to choose a new password on first sign-in). `-p 5433:5433` publishes **SQL connections** (Power BI, Excel, DBeaver, `psql` over the PostgreSQL protocol): make one in *Settings → SQL connections*, then connect a tool to `localhost:5433` (TLS is disabled by default in the all-in-one image, so no certificate is needed; pass `-e SQL_GATEWAY_TLS_ENABLED=true` to enable TLS 1.3). It is 5433, not 5432, because the PostgreSQL inside the container holds 5432. Another host port: `-p 15433:5433 -e SQL_GATEWAY_PUBLIC_PORT=15433`; none: `-e SQL_GATEWAY_ENABLED=false`. See the [SQL connections guide](https://docs.classifyre.com/deployment/docker/#sql-connections).

The first boot initialises the database, applies the migrations, sets up sign-in and creates a workspace called `default`. On a laptop that takes a minute or two — opening **http://localhost:3000** early shows a setup screen that refreshes automatically when ready, or watch progress with `docker logs -f classifyre`.

Nothing leaves your machine. Accounts live in the local identity server inside the container, there is no external signup, and no telemetry you have not opted into.

**What to do next:** add a source (*Sources → New*), turn on detectors, run a scan, publish a **Data Product** (Live SQL or an externally built dbt/Databricks table), and connect Power BI, Excel, DBeaver, or an MCP AI agent. See [How it works](https://docs.classifyre.com/how-it-works/) and [Data Products](https://docs.classifyre.com/data-products/).

## Requirements

- **Memory:** 4 GB minimum, 8 GB recommended. The container refuses to start below 4 GB.
- **CPU:** 2 cores minimum (scans are CPU-bound).
- **Disk:** ~10 GB for the image and database, plus room for what you scan.
- **Shared memory:** always pass `--shm-size=1g` (PostgreSQL parallel queries need it).
- On **macOS/Windows**, raise Docker Desktop to 4+ GB under *Settings → Resources → Memory*.
- Architectures: `linux/amd64` and `linux/arm64` (Apple Silicon included).

## What is inside

| Process | Port | Purpose |
|---|---|---|
| Caddy | **3000** | Routes to the UI and API |
| SQL gateway | **5433** | SQL connections (PostgreSQL protocol; TLS off by default) |
| Web UI | 3100 (internal) | Next.js app + bundled docs at `/docs` |
| API + worker | 8000 (internal) | REST, WebSockets, job queues, embeddings, scan orchestration |
| PostgreSQL 18 + pgvector | 5432 (internal, not exposed) | All application data |

## Scanning a folder on your machine

```bash
docker run -d --name classifyre \
  -p 3000:3000 -p 5433:5433 --shm-size=1g \
  -v classifyre-pgdata:/var/lib/postgresql/data \
  -v classifyre-data:/var/lib/classifyre \
  -v classifyre-uv-cache:/cache/uv \
  -v "$HOME/Documents/case-files:/data/case-files:ro" \
  classifyre/all-in-one:latest
```

Then in the UI: **Sources → New → Mounted Folder**, path `/data/case-files`.

## Configuration

Everything is an environment variable (`-e NAME=value` or `--env-file`), and everything has a working default.

### Core

| Variable | Default | Purpose |
|---|---|---|
| `PORT_HTTP` | `3000` | Port inside the container (or remap with `-p 8080:3000`). |
| `CLASSIFYRE_BOOTSTRAP_NAMESPACE` | `default` | Slug of the workspace created on first boot. Set to `""` to create your own in the UI. |
| `CLASSIFYRE_MASKED_CONFIG_KEY` | *auto-generated* | Encrypts stored source credentials and MCP tokens. **Back it up** (see below) — without it, restored backups keep credentials encrypted and unreadable. |
| `DEMO_MODE` | `false` | Read-only mode; blocks every write. For shared demo instances. |
| `TELEMETRY_DISABLED` / `DO_NOT_TRACK` | unset | Set either to `1` to disable anonymous usage telemetry. |
| `CORS_ORIGIN` | same-origin | Only needed if you serve the UI from another host. |
| `SQL_GATEWAY_ENABLED` | `true` | `false` runs without SQL connections. |
| `SQL_GATEWAY_TLS_ENABLED` | `false` | `true` enables TLS 1.3 (generates a CA/cert or uses mounted certs in `/var/lib/classifyre/sql-tls`). |
| `PORT_SQL` | `5433` | SQL gateway port inside the container. Publish it: `-p 5433:5433`. |
| `SQL_GATEWAY_PUBLIC_PORT` | `PORT_SQL` | Port the app shows to tools; set it with another published host port. |
| `SQL_GATEWAY_PUBLIC_HOST` | host of `CLASSIFYRE_URL` | Name tools connect to (and the certificate carries when TLS is enabled). |

### Database

Leave these unset to use the PostgreSQL server inside the image.

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | *bundled server* | Set it and the bundled server never starts (must have pgvector; user needs `CREATE SCHEMA` / `CREATE EXTENSION`). |
| `POSTGRES_DB` | `classifyre` | Database name (bundled server only). |
| `PGDATA` | `/var/lib/postgresql/data` | Data directory (bundled server only). |
| `CLASSIFYRE_AUTO_MIGRATE` | `true` | `false` skips migrations at startup (only if you run them yourself). |

### Scan logs in S3 (SeaweedFS, MinIO, R2, …)

Scan logs go to disk by default; set `S3_BUCKET` to keep them in a bucket instead. Uploaded files and workflow results stay on disk too, unless you choose an S3 source for them in the app.

| Variable | Default | Purpose |
|---|---|---|
| `S3_BUCKET` | unset | Setting this switches scan logs from disk to S3. |
| `S3_ENDPOINT` | AWS | Required for MinIO, R2, Backblaze, Garage, any non-AWS provider. |
| `S3_REGION` | `us-east-1` | Bucket region. |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | unset | Omit both to use the ambient credential chain. |
| `S3_FORCE_PATH_STYLE` | `true` | Required by MinIO and most self-hosted providers; `false` for AWS. |
| `S3_LOG_PREFIX` | `runner-logs/` | Key prefix for scan logs. |

### Embeddings

A small embedding model (`Xenova/all-MiniLM-L6-v2`, 384 dimensions) ships baked into the image and runs on CPU, so semantic search and duplicate detection work offline out of the box.

| Variable | Default | Purpose |
|---|---|---|
| `EMBEDDING_PROVIDER` | `transformers-js` | `openai-compatible` to use a remote service instead. |
| `EMBEDDING_BASE_URL` / `EMBEDDING_API_KEY` | unset | Remote endpoint for `openai-compatible`. |
| `EMBEDDING_MODEL` | `Xenova/all-MiniLM-L6-v2` | Changing this re-embeds everything. |
| `EMBEDDING_ALLOW_REMOTE_MODELS` | `false` | `true` allows downloading a different local model at runtime. |
| `EMBEDDING_BATCH_SIZE` | *autotuned* | Lower it if embedding starves your scans. |

> AI providers (LLM detectors, investigation autopilot) are **not** environment variables — they are per-workspace settings under **Settings → AI providers** in the UI, with API keys encrypted at rest.

### Resources

The container sizes itself to the memory/CPU it was given. Override only with reason.

| Variable | Purpose |
|---|---|
| `CLASSIFYRE_NODE_HEAP_MB` | Node heap ceiling. Bigger is not better past ~2.5 GB. |
| `PG_SHARED_BUFFERS`, `PG_WORK_MEM`, `PG_EFFECTIVE_CACHE_SIZE`, `PG_MAX_CONNECTIONS` | PostgreSQL memory tuning. |
| `MAX_CONCURRENT_RUNNERS` | Scans running at once. |
| `CLASSIFYRE_MAX_POOL_WORKERS` | Detector worker processes per scan. |
| `CLASSIFYRE_MIN_MEMORY_MB` | The 4 GB startup floor. Lower at your own risk. |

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

## Moving to Kubernetes

The [Helm chart](https://github.com/classifyre/classifyre/tree/develop/helm) (`classifyre/classifyre-core`) runs the same images this one is composed from (`classifyre/api`, `classifyre/web`, `classifyre/cli`).

---

*Classifyre is open source: https://github.com/classifyre/classifyre · Docs: https://docs.classifyre.com*
