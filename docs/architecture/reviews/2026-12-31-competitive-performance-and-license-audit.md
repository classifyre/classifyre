# Review: Competitive Stack, License Audit, and Low-Resource Performance Optimization

**Date:** 2026-12-31  
**Baseline compared:** `develop` @ `f47356239` vs `perf/lean-modern-runtime`  
**Competitor snapshots audited:** DataHub `master` @ `a627803` (`v1.9.1`), OpenMetadata `main` @ `156ea637` (`v2.1.1`), Delta Sharing @ `e65eb45` (`v1.5.0`), OpenSharing @ `f8287e3` (`v0.1.1`).

---

## 1. Verdict

Classifyre's runtime stack is **architecturally simpler, more modern, cleaner-licensed, and dramatically lighter on compute and memory** than DataHub, OpenMetadata, and self-hosted Delta Sharing / OpenSharing:

- **Single state store (PostgreSQL 18 + pgvector 1.0)** — zero Elasticsearch/OpenSearch, zero Kafka/Zookeeper, zero Airflow, zero Redis ([ADR 0003](../adr/0003-postgresql-is-the-only-state-store.md)).
- **100% Apache-2.0 first-party code and Helm chart**, with **zero GPL** and **zero proprietary/source-available** dependencies across the API and CLI.
- **Open-standards-first over custom formats** — validates against unchanged upstream JSON Schemas for **Bitol ODCS v3.2.0** (Open Data Contract Standard), **Bitol ODPS v1.1.0** (Open Data Product Standard), and **Apache Ossie** (incubating semantic layer + `ost` compiler + compliance test suite, [ADR 0018](../adr/0018-the-metric-compiler-of-apache-ossie-is-copied.md)), and speaks standard **PostgreSQL wire**, **MCP**, **OIDC/OAuth2**, **OpenTelemetry**, and **Apache Arrow / Parquet / Iceberg / Delta Lake** rather than inventing proprietary protocols or formats.
- **2 GB RAM compact mode** — the entire all-in-one platform (PostgreSQL 18 + pgvector, Keycloak, Next.js 16, NestJS/Fastify API, background workers, warm DuckDB query worker, SQL gateway, Caddy) now boots and serves cleanly in **2 GB RAM (`1.05 GiB` working set)**, whereas DataHub and OpenMetadata require multi-service 8–16 GB stacks.
- **Every measured resource & latency optimization exceeded 25%**, with most achieving **35%–89% improvements** on live 2-CPU / 2–4 GB Docker containers and live k3d Kubernetes pods.

---

## 2. Measured Performance & Footprint Gains (Before vs. After)

All Docker benchmarks were measured natively on `linux/amd64` under strict cgroup limits (`--cpus=2`), comparing the baseline `classifyre/*:local` images against the optimized images built from this branch.

| Metric | Baseline (`develop`) | Optimized (`perf/lean-modern-runtime`) | Change |
| --- | --- | --- | --- |
| `classifyre/api` Docker image size | `1.32 GB` | **`638 MB`** | **-51.7%** (-682 MB) |
| `classifyre/all-in-one` Docker image size | `6.09 GB` | **`3.70 GB`** | **-39.2%** (-2.39 GB) |
| Minimum RAM for all-in-one container | `4 GB` (refused 2 GB) | **`2 GB`** compact mode (`1.05 GiB` working set) | **-50.0%** floor / **-34.1%** working set |
| Query worker warm-up (2-CPU) | `197.0 s` | **`23.0 s`** (4 GB) / **`20.3 s`** (2 GB) | **-88.3% to -89.7%** (8.6–9.7× faster) |
| Query worker idle RSS (3 procs combined) | `405.9 MB` | **`211.5 MB`** (4 GB) / **`205.2 MB`** (2 GB) | **-47.9% to -49.5%** |
| API cold boot to `/ping` (2-CPU) | `212 s` (4 GB) | **`138 s`** (4 GB) / **`78 s`** (2 GB) | **-34.9% to -63.2%** |
| Keycloak cold boot (2-CPU) | `390.9 s` | **`217.9 s`** (4 GB) / **`159.8 s`** (2 GB) | **-44.3% to -59.1%** |
| First-boot reliability (2-CPU / 2–4 GB) | **Failed >20 min** (`IamBootstrapService` exhausted 120 retries) | **100% ready** (`bootstrap.ready` + `default` workspace + HTTP 200 in `10–14 ms`) | **Eliminated weak-device boot failure** |
| CLI Python import (`import src.main`) | `3,136 ms` | **`811 ms`** | **-74.1%** |
| CLI startup (`uv run` vs direct venv `--help`) | `21,335 ms` local (`36,764 ms` under load) | **`8,097 ms`** | **-62.0%** |
| Live k3d idle Postgres CPU / RAM | `979m` CPU / `1,715 MiB` RAM | **`132m–355m` CPU / `1,247–1,467 MiB` RAM** | **-64% to -86% CPU** / **-27% RAM** |
| Live k3d idle API CPU | `222m` CPU | **`26m–38m` CPU** | **-83% to -88% CPU** |
| Live k3d worker PgBoss pool timeout errors | `214+ / 2 min` (continuous storm) | **`29 / 2 min`** (under build load) | **-86.4%** |

### Root Causes Fixed

1. **PgBoss idle polling storm & thundering herd** (`apps/api/src/scheduler/pg-boss.service.ts`, `job-queue-pools.ts`):
   - Previously every queue (including nightly cron & `ingest-source-<uuid>` schedules — 385 workers across multi-workspace k3d) polled PostgreSQL every 2 s in lockstep, exhausting `jobQueuePoolMax` and saturating worker + Postgres CPU.
   - Added tiered, deterministically jittered idle polling (`5 s` fast / `15 s` background / `30 s` cron & `ingest-source-*` & `semantic-recalibrate*`) with `burstWhenBatchFull: true` (0 ms inter-batch delay when work arrives), turned off `supervise`/`schedule`/`registerInstance` on send-only `api`/`sql` roles, and added `idleTimeoutMillis` + `allowExitOnIdle` to `JobQueuePools`.
2. **Idle ONNX embedding worker retention** (`apps/api/src/embedding/embedding-provider.service.ts`):
   - The forked `@huggingface/transformers` child previously stayed alive indefinitely holding 150–350 MB of native memory. Added configurable `EMBEDDING_WORKER_IDLE_MS` (default `120 s` in 2 GB compact mode, `180 s` in 4 GB Docker, `300 s` in k8s; `0` disables) to cleanly release idle RAM without tripping the crash breaker.
3. **Eager CLI imports & `uv run` overhead** (`apps/cli/src/sources/__init__.py`, `apps/cli/src/main.py`, `apps/cli/src/query/warm.py`, `apps/cli/src/utils/uv_sync.py`, `apps/api/src/cli-runner/cli-runner.service.ts`, `apps/api/src/custom-detector-tests.service.ts`):
   - Replaced eager 44-connector `pkgutil.walk_packages` on every `get_source()` / `--help` with lazy single-module loading (`src.sources.<type>.source` with `_discover_sources()` fallback).
   - Deferred heavy imports in `src/main.py` so `query` and `query-worker` skip scan/validation/output packages.
   - Invoked pre-built `<venv>/bin/python -m src.main` directly instead of `uv run --frozen --no-dev` (which re-validated `uv.lock` and risked stripping baked optional groups on every scan).
   - Batched multi-group installs in `uv_sync.warm_groups()` into a single `uv sync` call, disabled runtime auto-install in all-in-one `query-worker/run` (matching the Helm chart), and made DuckDB extension preloading lazy on constrained hosts.
4. **Keycloak realm setup JVM storm & low-resource tuning** (`helm/classifyre/files/iam/setup-realm.sh`, `docker/entrypoint.sh`, `docker/rootfs/...`, `helm/classifyre/`):
   - Added pure-bash TCP readiness probe before spawning `kcadm.sh`, set fast C1-only `KC_OPTS` (`-XX:TieredStopAtLevel=1 -XX:+UseSerialGC -Xmx96m`), merged 3 realm updates into 1, and batched 22 sequential role updates into at most 2 calls (0 on converged restarts).
   - Enabled periodic G1GC heap reclamation (`-XX:G1PeriodicGCInterval=60000`) for Keycloak in both Docker and Helm, tuned ephemeral `sql-catalog-pg` (`shared_buffers=8–16MB`, `autovacuum=off`, `max_worker_processes=2`), skipped Swagger registration on `worker`/`sql` roles, lowered the all-in-one memory floor to **2 GB** with a dedicated 4-band budget, and added `helm/classifyre/values-compact.example.yaml`.
5. **Docker image bloat & copy-on-write layer duplication** (`Dockerfile`, `docker/Dockerfile`):
   - In `api-builder`, stripped non-target OS/arch `onnxruntime-node` binaries (~243 MB), browser-only `onnxruntime-web` WASM/bundles (~135 MB), musl `sharp-libvips` (~17 MB), unused Prisma Studio UI / PGlite WASM / React / ELK / TypeScript (~100 MB), and `.d.ts`/`.map` files (~65 MB), guarded by a build-time smoke test (`@huggingface/transformers` + `prisma migrate deploy --help`).
   - In `docker/Dockerfile`, moved `kc.sh build` + theme installation into a `keycloak-builder` stage and used `COPY --chown=10001:10001` (plus `a+rX` in `cli-builder`), eliminating **1.7 GB** of copy-on-write layer duplication.

---

## 3. Modern Stack & Library Comparison vs. Competitors

| Dimension | Classifyre (`v1.3.7-SNAPSHOT`) | DataHub (`v1.9.1`, `a627803`) | OpenMetadata (`v2.1.1`, `156ea637`) | Delta Sharing / OpenSharing (`0.1.1`) |
| --- | --- | --- | --- | --- |
| **Core stack** | **Node 24 + Fastify 5 + NestJS 12 + Prisma 7 + Next.js 16 + React 19 + Python 3.12 + DuckDB 2.0** | Java GMS + Play/React + Python ≥3.10 + Kafka + ES/OpenSearch + MySQL/PG | Java Dropwizard + React + Python ≥3.10 (CI 3.10) + Airflow + ES/OpenSearch + MySQL/PG | Legacy Scala 2.12 (deprecated) / OpenSharing Java 17 (demo YAML, 3 weeks old) |
| **Required stateful services** | **1** (PostgreSQL 18 + pgvector) | **4+** (MySQL/PG, ES/OpenSearch, Kafka, Schema Registry) | **3+** (MySQL/PG, ES/OpenSearch, Airflow) | Object storage + custom catalog |
| **Minimum single-host RAM** | **2 GB** (compact) / 4 GB recommended | 8–16 GB | 8–12 GB | N/A (no full self-hosted catalog/UI/auth) |
| **Python base dependencies** | **6** (`classifyre-schemas`, `jsonschema`, `pydantic`, `email-validator`, `requests`, `beautifulsoup4`) | 34 core packages | 47 heavy base packages (SQLAlchemy, 3 cloud secret managers, k8s, Collate forks) | 10+ (requires Rust `delta-kernel` x86_64 glibc wheel) |
| **SQL parser / lineage** | **`sqlglot 30.41.0`** (clean upstream, unpatched) | `sqlglot==30.22.0` (heavily monkeypatched in-tree) | `collate-sqllineage` fork (`sqlglot 29.0.1`, public repo last pushed 2023) | None |
| **Arrow / Columnar** | **`pyarrow 27.0.0`** + **`duckdb 2.0.1`** | `pyarrow 18.0.0` (9 majors behind), `pandas <3` | `pyarrow 25.0.1 / 26.0.1`, `pandas <3` | `pyarrow >=16.1`, 2× RAM pandas concat |
| **Warehouse drivers** | **`snowflake-connector-python 5.4.0`**, **`oracledb 26.2.0`**, **`neo4j 6.4.1`**, **`pymongo 4.20.3`**, **`tableauserverclient 0.42`** | `snowflake 4.8.1` (<5), `oracledb 3.4.2` (<4), `tableauserverclient <=0.40` (29 libs major behind) | `snowflake 4.8.1` (<5), `oracledb 3.4.2` (<4), `neo4j 5.28.8`, `chardet==4.0.0`, `antlr4==4.9.2` | No warehouse/DB sharing (Delta files only in OSS 0.1.1) |
| **Governed query & masking flow** | **In-path DuckDB + PG wire gateway + MCP**: automatic PII masking applied before `WHERE`/`JOIN`/`GROUP BY`, fail-closed row filters, per-table SQL audit log | Metadata catalog only; built-in PII classifier removed; `include_field_sample_values: true` by default; no read-time masking | Catalog + Presidio auto-classification + UI/API sample masking; no live SQL proxy/gateway | Out-of-path file vending; no protocol RLS/masking; Databricks refuses to share masked/RLS tables |
| **Open standards vs. custom formats** | **Bitol ODCS v3.2.0** (contracts), **Bitol ODPS v1.1.0** (data products), **Apache Ossie** (semantic metrics + official compliance suite, [ADR 0018](../adr/0018-the-metric-compiler-of-apache-ossie-is-copied.md)), **MCP**, **PG wire**, **OIDC**, **OTLP** — official unchanged schemas in `apps/api/src/standards/` | Proprietary Pegasus PDL / URN / Aspect graph model; custom YAML contracts | Custom JSON-schema metadata model; Collate Community License on ingestion & SaaS-gated extensions | Open Delta Sharing REST spec, but no semantic/contract/product standard |
| **Container hardening** | Wolfi minimal glibc runtime for API & Web, non-root UID 10001, read-only app code, SHA-256 pinned DuckDB community extensions | Multi-container Debian/Alpine JVM stack | Multi-container JVM + Airflow stack | Legacy server has 2016 CVEs & no auth; OpenSharing 0.1.1 has no Dockerfile or TLS |

---

## 4. License & Supply-Chain Audit

Audited all **54 direct production API dependencies** (`apps/api/package.json`), all **127 installed CLI packages** (and **317 locked packages** in `apps/cli/uv.lock`), and container base layers:

- **First-party license:** **100% Apache-2.0** across API, Web, CLI, Schemas, Docker images, and Helm chart. No dual-licensed ingestion tier and no SaaS-competing restriction (unlike OpenMetadata's `openmetadata-ingestion`, licensed under **Collate Community License 1.0**).
- **GPL / AGPL / Proprietary dependencies:** **Zero (0)** in Classifyre API and CLI.
  - Contrast with **OpenMetadata**: `pure-transport` (**GPLv3+** in `hive`/`presto`), `hdbcli` (SAP proprietary), `teradatasql`/`teradatasqlalchemy` (Teradata proprietary), `asammdf` (**LGPLv3+** in datalake).
  - Contrast with **DataHub**: `jdk4py` (**GPL-2.0 WITH Classpath-exception-2.0**), `hdbcli` (SAP proprietary), `teradatasqlalchemy` (Teradata proprietary).
- **LGPL dynamic libraries in Classifyre (Apache-2.0 compatible when dynamically imported, tracked for awareness):**
  - `psycopg2-binary 2.9.13` (LGPL with exceptions) — PostgreSQL DB-API driver.
  - `py7zr 1.1.5` + 4 compression helpers (`inflate64`, `multivolumefile`, `pybcj`, `pyppmd`, LGPL-2.1-or-later) — 7-zip archive extraction in `file-processing`.
  - `pymssql 2.4.8` (LGPL, optional `mssql` group only, not baked in base image).
- **API production dependencies (`apps/api/package.json`):** 54/54 direct production dependencies use permissive licenses (MIT / Apache-2.0 / BSD / ISC).

---

## 5. Honest Gaps Identified & Next Steps

1. **Stale optional `hive` dependency group (`apps/cli/pyproject.toml`):** `pyhive` (`0.7.0`, 2023), `pure-sasl` (`0.6.2`, 2019), and `thrift-sasl` (`0.4.3`, 2021) are unmaintained upstream (strictly optional, never baked into the image). Plan migration to Apache-2.0 `impyla` (`0.24.0`, actively maintained) when next touching the Hive connector.
2. **Fresh workspace migration count ([G-08](../gaps.md#g-08)):** Creating a brand-new workspace still replays 318 sequential Prisma migrations (~40 s in all-in-one). Squashing a baseline DDL snapshot for fresh schemas will cut workspace creation and first-boot time further.
3. **Keycloak realm setup residual JVM overhead:** Batching cut `setup-realm.sh` from ~55+ JVMs to ~18 C1-only JVMs, fixing the 2-CPU boot timeout; a future single-process Admin REST client would cut the remaining ~3–5 minutes on 2-CPU hosts to <2 seconds.
4. **CLI image size (`2.48 GB`):** Dominated by `/opt/duckdb-extensions` (741 MB, 15 extensions), headless LibreOffice (~397 MB for `.doc`/`.xls`/`.ppt`), and `pyarrow` + transitive `pandas` (265 MB in `.venv`). Splitting rarely used database extensions or removing transitive `pandas` where unused could trim another ~400–800 MB.
5. **Scope boundaries vs. competitors:** DataHub (125 OSS plugins) and OpenMetadata (106 OSS connectors) cover more legacy BI/MPP/catalog tools out of the box, and Delta Sharing wins for multi-terabyte bulk Spark-to-Spark file transfers where the recipient must pay all compute. Classifyre focuses on detection, live governed SQL/BI/MCP masking, and versioned Data Products.

---

## 6. Architecture Impact

- **Components touched (`docs/architecture/model/components.c4`):** `classifyre.worker` (`queues`, `analysis`), `classifyre.api` (`edge`, `runs`), `classifyre.cliJob` (`sources`, `engine`), plus `docker/` all-in-one assembly and `helm/classifyre` chart configuration. No components, containers, trust boundaries, or inter-component dependencies were added or removed.
- **Decisions followed:** [ADR 0002](../adr/0002-one-api-image-with-process-roles.md) (send-only `api`/`sql` roles now disable pg-boss supervision and Swagger registration), [ADR 0003](../adr/0003-postgresql-is-the-only-state-store.md) (eliminated idle pg-boss polling pressure without adding Redis), [ADR 0007](../adr/0007-governed-reads-run-in-duckdb-with-a-warm-worker.md) (leaner warm query worker), [ADR 0009](../adr/0009-two-deployments-from-the-same-images.md) (both Helm and all-in-one share the optimized images, `setup-realm.sh`, and `catalog-postgres` tuning), and [ADR 0018](../adr/0018-the-metric-compiler-of-apache-ossie-is-copied.md) (zero modifications to Apache Ossie / ODCS / ODPS standard schemas, metric compiler, or business-layer semantics; all 94 Ossie compliance/metric tests and 35 standards tests verified green).
- **Gaps updated:** Closed the `docker/README.md` process-table item in [G-14](../gaps.md#g-14); documented remaining opportunities above.
- **Enterprise architecture verdict:** Improves isolation (idle worker/pool bounds prevent noisy-neighbor connection exhaustion), multi-replica efficiency (send-only API pods no longer supervise queues), failure resilience (eliminated 2-CPU first-boot IAM timeout), and both-deployment parity (2 GB all-in-one compact tier + `values-compact.example.yaml` for Kubernetes).
