# classifyre-core

Production-ready Helm chart for Classifyre — enforced Data Products (Bitol ODPS v1.1 + ODCS v3.2), masking, MCP server, SQL gateway, and Kubernetes CLI jobs

## Purpose

This chart deploys Classifyre, the Apache-2.0 data governance platform: the web UI, API, MCP server, and PostgreSQL-compatible SQL gateway for governed tables and versioned **Data Products** (Live SQL and externally built dbt/Databricks/Spark tables with Bitol **ODPS v1.1 + ODCS v3.2** contracts), alongside Kubernetes-native CLI jobs that scan sources for personal data and secrets and run governed DuckDB queries.

Product documentation: [Data Products](https://docs.classifyre.com/data-products/) · [SQL connections](https://docs.classifyre.com/sql-connections/) · [MCP server](https://docs.classifyre.com/settings/mcp-server/) · [Kubernetes deployment](https://docs.classifyre.com/deployment/kubernetes/).

## Installation

**Prerequisites:** Kubernetes 1.28+, Helm 3.12+, and a Postgres 15+ database
(external, CloudNativePG, or the built-in embedded instance for trials).

**Getting the chart.** Every release is published as an OCI artifact — Helm
3.8+ speaks OCI natively, so there is no `helm repo add` step:

```text
oci://registry-1.docker.io/classifyre/classifyre-core
```

Pin `--version` to the release you want (`helm show chart` lists them).
Working from a source checkout instead? The chart source is
[`helm/classifyre`](https://github.com/classifyre/classifyre/tree/main/helm/classifyre)
— replace the OCI reference below with `./helm/classifyre`.

**Trial (embedded Postgres, single namespace):**

```bash
helm upgrade --install classifyre \
  oci://registry-1.docker.io/classifyre/classifyre-core \
  --version '<version>' \
  -n classifyre \
  --create-namespace \
  --set iam.appUrl=http://localhost:3000

kubectl -n classifyre port-forward svc/classifyre-web 3000:3100
```

Then open <http://localhost:3000>. The first start takes several minutes. Sign in
as `admin` with the temporary password from:

```bash
kubectl -n classifyre get secret classifyre-iam \
  -o jsonpath='{.data.bootstrap-admin-password}' | base64 -d
```

`iam.appUrl` is the address people open; sign-in works only there. The database
password is generated on the first install and kept on upgrades.

**Production (external Postgres, pinned images):**

```bash
kubectl create namespace classifyre

helm upgrade --install classifyre \
  oci://registry-1.docker.io/classifyre/classifyre-core \
  --version '<version>' \
  -n classifyre \
  -f your-values.yaml \
  --set api.image.tag='<version>' \
  --set api.cliJobs.image.tag='<version>' \
  --set frontend.image.tag='<version>'
```

Start `your-values.yaml` from
[`values-production.example.yaml`](https://github.com/classifyre/classifyre/blob/main/helm/classifyre/values-production.example.yaml)
— a commented starting point, not a drop-in file. Set `ingress.host` (or
`iam.appUrl`) in it to the address people open.

**OpenShift:** add
[`values-openshift.example.yaml`](https://github.com/classifyre/classifyre/blob/main/helm/classifyre/values-openshift.example.yaml)
before your own values file (`-f values-openshift.example.yaml -f your-values.yaml`).
The chart then runs under the default `restricted-v2` policy, with user IDs
assigned by OpenShift, and needs no cluster-admin rights. Guide:
<https://docs.classifyre.com/deployment/openshift/>.

See [Quick Start (External Postgres)](#quick-start-external-postgres) and
[Quick Start (CloudNativePG)](#quick-start-cloudnativepg) below for the
database setup, and [Production Guidance](#production-guidance) for the
checklist to review before going live.

## Upgrading

```bash
helm upgrade classifyre oci://registry-1.docker.io/classifyre/classifyre-core \
  --version '<new version>' -n classifyre -f your-values.yaml
```

Without a values file, replace `-f your-values.yaml` with
`--reset-then-reuse-values` (Helm 3.14+). Back up the database first
(migrations only go forwards), and move any image tags your values pin. Full
steps: <https://docs.classifyre.com/deployment/kubernetes/#upgrading>.

## Environment Profiles

The chart ships `values.yaml` (sane defaults) plus two commented starting
points to copy, not to use verbatim: `values-production.example.yaml` and
`values-openshift.example.yaml`. The maintainers' own environment overlays (local k3d,
single-node VPS) live in [`helm/develop/`](../develop/README.md) and are not
part of the published chart.

## Production Guidance

1. Use dedicated images for API, Web, and CLI jobs.
2. Prefer `postgres.mode=external` or `postgres.mode=cnpg` for production environments.
3. Treat `postgres.mode=embedded` as local/dev convenience.
4. Pin image tags to immutable versions (avoid `latest`).
5. Configure ingress TLS, resource requests/limits, and scheduling policy per environment.
6. Configure `CLASSIFYRE_MASKED_CONFIG_KEY` through Helm-managed or existing Kubernetes Secret.

## Memory & JS Heap Sizing

The API and worker run on Node.js, which caps its V8 **old-space (JS heap) at
~512 MB by default regardless of the container memory limit**. Left unset, the
process throws `FATAL ERROR: Ineffective mark-compacts near heap limit —
JavaScript heap out of memory` and SIGSEGV-restarts (exit 139) far below the
memory it was granted — while GC thrashing near the ceiling also makes requests
slow. The chart avoids this by setting `--max-old-space-size` via `NODE_OPTIONS`.

Two knobs, wired together in `templates/_helpers.tpl`:

| Value | Default | Purpose |
| --- | --- | --- |
| `api.maxOldSpaceSizeMb` | `1536` | V8 heap cap (MB), applied to **both** the API and worker via `NODE_OPTIONS`. |
| `api.resources.limits.memory` | `2Gi` | Container hard limit. Must exceed the heap plus native memory. |

**Sizing rule:** keep `maxOldSpaceSizeMb` at roughly **0.75 ×** the memory
limit (in MB). The container also holds allocations that live *outside* the V8
heap — Prisma, Buffers, and the transformers.js/onnxruntime embedding model —
so `heap + native` must fit under the limit or the kernel OOM-kills the pod
(exit 137). Example ratios:

| `limits.memory` | `maxOldSpaceSizeMb` |
| --- | --- |
| `2Gi` | `1536` (default) |
| `3Gi` | `2304` |
| `4Gi` | `3072` |

**Graceful shedding (no lost batches).** The chart also sets
`UNDER_PRESSURE_MAX_HEAP_USED_BYTES` to **85%** of the heap cap. When the API
heap crosses that line, `CliBackpressureGuard` returns `503` on the six CLI
ingestion endpoints only; the CLI's retry policy re-sends the batch later, so
ingestion is throttled rather than lost and the pod sheds load instead of
crashing. Serving traffic (UI/API reads) is never blocked by this guard. Raise
the memory limit and `maxOldSpaceSizeMb` together to give ingestion more room;
both env vars can be overridden per-environment through `api.env`.

> Embedding **inference** only runs in the `SERVICE_ROLE=worker` deployment; the
> `SERVICE_ROLE=api` pods only *enqueue* embedding jobs (pg-boss). Give the
> worker enough memory headroom for the model — `worker.resources` is separate
> from `api.resources`. `api.embedding.batchSize` bounds how many rows the
> worker embeds per inference batch (lower = smaller memory spikes).

## Masked Config Encryption Key (Production)

The API requires `CLASSIFYRE_MASKED_CONFIG_KEY` to encrypt/decrypt source `masked` fields.

### Option A: Existing Secret (recommended)

```bash
kubectl -n classifyre create secret generic classifyre-api-secrets \
  --from-literal=CLASSIFYRE_MASKED_CONFIG_KEY="$(openssl rand -base64 32)"

helm upgrade --install classifyre ./helm/classifyre \
  -n classifyre \
  --set iam.appUrl='https://classifyre.example.com' \
  --set api.maskedConfigEncryption.existingSecret='classifyre-api-secrets' \
  --set api.maskedConfigEncryption.secretKey='CLASSIFYRE_MASKED_CONFIG_KEY'
```

### Option B: Chart-managed Secret

- Set `api.maskedConfigEncryption.value` explicitly, or
- Leave `api.maskedConfigEncryption.autoGenerate=true` (default) to generate a random key.

The chart uses `lookup` to reuse an existing generated key on upgrades.

## SQL Gateway TLS & Certificates

The SQL gateway (`sqlGateway.enabled`, on by default) serves governed tables and versioned **Data Products** (`products.<slug>.<port>`) to BI tools and drivers (Power BI, Excel, Tableau, DBeaver, `psql`, JDBC, ODBC) over the PostgreSQL protocol. **TLS 1.3 is enabled by default (`sqlGateway.tls.enabled: true`)** with three ways to manage certificates, plus the option to disable TLS entirely:

1. **Chart-managed CA & certificate (default):** Leave `sqlGateway.tls.existingSecret` empty and `sqlGateway.tls.certManager.enabled: false`. On first install the chart generates a CA and leaf certificate for `sqlGateway.publicHost`, keeps them in Secret `<release>-sql-tls` across upgrades, and the app offers the CA (`classifyre-sql-ca.crt`) for download so clients verify with `sslmode=verify-full`. After changing `publicHost`, delete `<release>-sql-tls` and run `helm upgrade` to re-issue.
2. **Your own or publicly trusted certificate:** Supply a `kubernetes.io/tls` Secret via `sqlGateway.tls.existingSecret` (`tls.crt`, `tls.key`, and optionally `ca.crt` for private CAs) or enable `sqlGateway.tls.certManager.enabled: true`. When signed by a public CA (e.g. Let's Encrypt) or an enterprise CA already trusted on user machines, omit `ca.crt` — tools connect with `sslmode=verify-full` and no CA download is shown.
3. **Disable TLS (`sqlGateway.tls.enabled: false`):** Opt out of TLS and certificates altogether. No TLS Secret or Certificate is created or mounted, no CA download is shown in the app, and BI tools/ODBC connect directly with `sslmode=disable`. Passwords still use SCRAM-SHA-256, but queries and results travel unencrypted — only use this on a trusted private network or behind a VPN/tunnel.

See the [SQL connections guide](https://docs.classifyre.com/sql-connections/) for client setup details.

## Quick Start (External Postgres)

```bash
kubectl create namespace classifyre
kubectl -n classifyre create secret generic classifyre-db --from-literal=password='<db-password>'
kubectl -n classifyre create secret generic classifyre-iam-db --from-literal=password='<iam-db-password>'

helm upgrade --install classifyre ./helm/classifyre \
  -n classifyre \
  --set iam.appUrl='https://classifyre.example.com' \
  --set postgres.mode=external \
  --set postgres.external.host='<db-host>' \
  --set postgres.external.port=5432 \
  --set postgres.external.database='classifyre' \
  --set postgres.external.username='classifyre' \
  --set postgres.external.existingSecret='classifyre-db' \
  --set postgres.external.existingSecretPasswordKey='password' \
  --set iam.database.mode=external \
  --set iam.database.external.host='<db-host>' \
  --set iam.database.external.existingSecret='classifyre-iam-db'
```

Create both databases first: `classifyre` for the app and `iam` for sign-in,
each owned by a role of the same name.

## Quick Start (CloudNativePG)

```bash
helm upgrade --install classifyre ./helm/classifyre \
  -n classifyre \
  --create-namespace \
  --set iam.appUrl='https://classifyre.example.com' \
  --set postgres.mode=cnpg \
  --set postgres.cnpg.appPassword='<app-password>'
```

## Values

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| api.affinity | object | `{}` | API scheduling: affinity rules. When empty, default soft anti-affinity is applied. |
| api.args | list | `[]` | Optional API container args override. |
| api.autoscaling.enabled | bool | `true` | Enable HPA for API deployment. |
| api.autoscaling.maxReplicas | int | `10` | Maximum API replicas under HPA. |
| api.autoscaling.minReplicas | int | `2` | Minimum API replicas under HPA. |
| api.autoscaling.targetCPUUtilizationPercentage | int | `70` | Target average CPU utilization for API HPA. |
| api.autoscaling.targetMemoryUtilizationPercentage | int | `75` | Target average memory utilization for API HPA. |
| api.cliJobs.activeDeadlineSeconds | int | `86400` | Max runtime per CLI job (seconds). Increase for large data sources. |
| api.cliJobs.affinity | object | `{}` | CLI job scheduling: affinity rules. |
| api.cliJobs.autoInstallOptionalDeps | bool | `true` | Allow CLI to auto-install optional detector dependencies at runtime. The slim cli image installs detector/source groups on demand into a per-pod venv; concurrent/interrupted syncs are made safe by the file lock + cross-process group accumulation + self-heal in uv_sync.py. |
| api.cliJobs.automountServiceAccountToken | bool | `false` | Mount service account token into CLI job pods. |
| api.cliJobs.backoffLimit | int | `2` | Retry attempts for failed CLI jobs. |
| api.cliJobs.cleanupPolicy | string | `"always"` | Cleanup policy for CLI jobs: none, failed, or always. |
| api.cliJobs.containerSecurityContext | object | `{"allowPrivilegeEscalation":false,"capabilities":{"drop":["ALL"]},"readOnlyRootFilesystem":false}` | Container security context for CLI job container. |
| api.cliJobs.detectorFlushBatchSize | int | `5` | Number of detector-processed assets to accumulate before pushing findings to the API. |
| api.cliJobs.duckdbBakedExtensionDir | string | `"/opt/duckdb-extensions"` | Directory holding DuckDB extensions baked into the CLI image (core and SHA-256-pinned community extensions such as `mssql` and `oracle_scanner`). Exported as `CLASSIFYRE_DUCKDB_BAKED_EXTENSION_DIR` to both CLI Jobs and the query worker so every baked extension is available by default. |
| api.cliJobs.enabled | bool | `true` | Enable Kubernetes-backed CLI jobs. |
| api.cliJobs.extraEnv | list | `[]` | Additional environment variables for CLI jobs (list of EnvVar objects; supports secretKeyRef etc.). |
| api.cliJobs.extraVolumeMounts | list | `[]` | Extra volume mounts for CLI job containers. |
| api.cliJobs.extraVolumes | list | `[]` | Extra volumes for CLI job pods. |
| api.cliJobs.huggingFace.existingKey | string | `"token"` | Key inside existingSecret that holds the HF_TOKEN value. |
| api.cliJobs.huggingFace.existingSecret | string | `""` | Name of an existing Kubernetes Secret containing the Hugging Face authentication token (HF_TOKEN). When set, the token is injected into every CLI job pod via a secretKeyRef env var. This authenticates requests to hf.co, which significantly increases download rate limits and avoids the "unauthenticated requests" warning from the huggingface-hub library.  When this value is set, the Hugging Face token field in the web UI Settings page becomes read-only and disabled — the instance-level token always takes priority over any user-configured token.  Create the Secret manually (or via your preferred tool — SealedSecrets, External Secrets, SOPS, etc.) in the same namespace as the CLI jobs:    kubectl create secret generic hf-token \     --from-literal=token=hf_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx  The chart does NOT create or manage this Secret — you must create it yourself. This keeps the token out of Helm state and lets you rotate it independently of Helm releases. |
| api.cliJobs.image.pullPolicy | string | `"IfNotPresent"` | CLI job image pull policy. |
| api.cliJobs.image.repository | string | `"docker.io/classifyre/cli"` | CLI job image repository. |
| api.cliJobs.image.tag | string | `""` | CLI job image tag. Defaults to the chart appVersion when empty. |
| api.cliJobs.kubeApiCaCertPath | string | `"/var/run/secrets/kubernetes.io/serviceaccount/ca.crt"` | CA bundle the API/worker trusts when calling the in-cluster Kubernetes API to create/delete CLI Jobs. The kube-apiserver serves a cert signed by the cluster CA, which every pod mounts at this path; exposing it via NODE_EXTRA_CA_CERTS makes Node's TLS trust it (fixes the SELF_SIGNED_CERT_IN_CHAIN error against self-signed clusters like k3d). Set to "" to disable (e.g. if the cluster CA is already in the system store). |
| api.cliJobs.namespace | string | `""` | Namespace used for CLI jobs. Empty means release namespace. |
| api.cliJobs.nodeSelector | object | `{}` | CLI job scheduling: node selector. |
| api.cliJobs.outputRestTimeoutSec | int | `120` | HTTP read timeout (seconds) for CLI→API REST calls (bulk ingest, finalize, status updates). The API processes each batch in a Postgres transaction that can take 30-60 s under load; this must be set higher than the API's transaction timeout to avoid spurious read-timeout failures. |
| api.cliJobs.podSecurityContext | object | `{"fsGroup":10001,"runAsGroup":10001,"runAsNonRoot":true,"runAsUser":10001,"seccompProfile":{"type":"RuntimeDefault"}}` | Pod security context for CLI job pods. |
| api.cliJobs.pollIntervalMs | int | `2000` | Poll interval while waiting for job completion (milliseconds). |
| api.cliJobs.priorityClassName | string | `"batch-low-priority"` | CLI job priority class. Batch by default: CLI Jobs are the workload that spikes, and this is what tells the kubelet to evict a scan rather than Postgres when the node runs short. Its preemptionPolicy is Never, so a pending Job waits for room instead of displacing a service pod. |
| api.cliJobs.query | object | `{"bigqueryMaxBytesBilled":10737418240,"cpu":"1","ephemeralStorageLimit":"20Gi","ephemeralStorageRequest":"1Gi","maxSpill":"10GiB","memory":"2Gi","priorityClassName":"interactive","snowflakeMaxEstimatedBytes":0}` | SQL query jobs (docs/prd/DQ-data-query.md). Each query is one short-lived Job. |
| api.cliJobs.query.bigqueryMaxBytesBilled | int | `10737418240` | The most bytes BigQuery may bill for one SQL query; BigQuery refuses more before it runs. At least 1: there is no "no limit". A source's own limit can only lower it. Applies in the query worker and in query Jobs. |
| api.cliJobs.query.cpu | string | `"1"` | CPU limit of one query Job; DuckDB uses as many threads as whole cores. |
| api.cliJobs.query.ephemeralStorageLimit | string | `"20Gi"` | The most disk one query Job may use: `maxSpill` and the file with its result. Above it the kubelet stops the pod, instead of the node filling up. |
| api.cliJobs.query.ephemeralStorageRequest | string | `"1Gi"` | Disk one query Job asks for. |
| api.cliJobs.query.maxSpill | string | `"10GiB"` | How much a query may spill to the pod's disk before it is stopped. |
| api.cliJobs.query.memory | string | `"2Gi"` | Memory of one query Job (request = limit). DuckDB is given 70 % of it and spills the rest of a large sort, join or aggregate to disk. |
| api.cliJobs.query.priorityClassName | string | `"interactive"` | Priority class of query Jobs (`priorityClasses.interactiveName` by default). |
| api.cliJobs.query.snowflakeMaxEstimatedBytes | int | `0` | Refuse a Snowflake read that Snowflake itself estimates (`EXPLAIN`) to be larger than this many bytes, or cannot estimate. 0: no check. An estimate, not a cap on the bill: set a resource monitor on the warehouse as well. Applies in the query worker and in query Jobs. |
| api.cliJobs.resources.limits | object | `{"cpu":"2","ephemeral-storage":"20Gi","memory":"4Gi"}` | CLI job resource limits. Memory must equal the request above. |
| api.cliJobs.resources.requests | object | `{"cpu":"500m","ephemeral-storage":"6Gi","memory":"4Gi"}` | CLI job resource requests. |
| api.cliJobs.serviceAccountName | string | `""` | Service account for CLI jobs. Empty uses API service account. |
| api.cliJobs.tolerations | list | `[]` | CLI job scheduling: tolerations. |
| api.cliJobs.ttlSecondsAfterFinished | int | `1800` | TTL for completed CLI jobs (seconds). Ignored when cleanup policy deletes jobs immediately. |
| api.cliJobs.uvCache.accessModes | list | `["ReadWriteOnce"]` | Access modes for uv cache PVC. ReadWriteOnce works on any standard StorageClass. Use ReadWriteMany only if your cluster has a shared filesystem StorageClass (e.g. EFS, NFS). |
| api.cliJobs.uvCache.enabled | bool | `true` | Enable shared PVC for uv cache (pip package cache shared across CLI jobs). |
| api.cliJobs.uvCache.existingClaim | string | `""` | Existing PVC name for uv cache. Empty creates a new PVC. |
| api.cliJobs.uvCache.mountPath | string | `"/cache/uv"` | Mount path for uv cache in CLI job container. |
| api.cliJobs.uvCache.prune.enabled | bool | `true` | Enable a CronJob that keeps the uv cache bounded on a schedule. |
| api.cliJobs.uvCache.prune.image | string | `""` | Image used by the prune CronJob (defaults to the CLI job image). |
| api.cliJobs.uvCache.prune.maxMB | int | `8000` | Hard size cap (MiB). When the cache exceeds this, the job runs `uv cache clean` (full bust; wheels re-download on next job) instead of the soft `uv cache prune`. Keep below the PVC `size` above. |
| api.cliJobs.uvCache.prune.schedule | string | `"0 2 * * *"` | Cron schedule for cache pruning. Default: daily at 02:00. `uv cache prune` alone only evicts *unreferenced* entries, so a cache holding many large dependency groups (e.g. ML/LLM extras) grows unbounded. The job hard-clears the cache once it exceeds `maxMB` (see below). |
| api.cliJobs.uvCache.prune.ttlSecondsAfterFinished | int | `3600` | TTL for completed prune jobs (seconds). |
| api.cliJobs.uvCache.size | string | `"10Gi"` | Requested size for uv cache PVC. IMPORTANT: ReadWriteOnce (default) only works on single-node clusters or when all CLI jobs are guaranteed to land on the same node. On multi-node clusters with concurrent jobs, set accessModes: [ReadWriteMany] and use a shared StorageClass (EFS, NFS, etc.) to avoid jobs hanging with "Multi-Attach error" when two jobs land on different nodes. |
| api.cliJobs.uvCache.storageClassName | string | `""` | Storage class for uv cache PVC. |
| api.cliJobs.waitTimeoutSeconds | int | `87300` | Max time API waits for job completion (seconds). Should exceed activeDeadlineSeconds. |
| api.cliJobs.workDir | string | `"/app/apps/cli"` | Working directory inside CLI job container. |
| api.cliJobs.workflow | object | `{"cpu":"2","cpuRequest":"250m","ephemeralStorageLimit":"40Gi","ephemeralStorageRequest":"6Gi","maxTableBytes":5000000000,"memory":"4Gi","readTimeoutSeconds":1200,"timeoutSeconds":3600}` | Workflow jobs (docs/prd/WF-workflows.md): people's code that builds tables. Runs, tests and single cells are one short-lived Job each. Results are kept in an S3 source that the workflow's owner chooses. |
| api.cliJobs.workflow.cpu | string | `"2"` | CPU limit of one workflow Job. |
| api.cliJobs.workflow.cpuRequest | string | `"250m"` | CPU request of one workflow Job. |
| api.cliJobs.workflow.ephemeralStorageLimit | string | `"40Gi"` | The most disk one workflow Job may use: the tables it opened, the one it is writing, and what its packages take. |
| api.cliJobs.workflow.ephemeralStorageRequest | string | `"6Gi"` | Disk one workflow Job asks for. |
| api.cliJobs.workflow.maxTableBytes | int | `5000000000` | The most bytes one table read or written by a workflow may have, as a Parquet file. 5000000000 (5 GB) is also the most it can be: more does not fit in one S3 upload. How many rows a workflow may read is set per workspace, in Settings. |
| api.cliJobs.workflow.memory | string | `"4Gi"` | Memory of one workflow Job (request = limit). Tables read with `ctx.read` and what the code makes of them have to fit; `ctx.open` works from the pod's disk. |
| api.cliJobs.workflow.readTimeoutSeconds | int | `1200` | How long one read of a workflow may take, at most 1380. A workspace with a longer time limit for queries gives its reads that one. |
| api.cliJobs.workflow.timeoutSeconds | int | `3600` | How long one run may take, at least 60. |
| api.command | list | `[]` | Optional API container command override. |
| api.containerSecurityContext.allowPrivilegeEscalation | bool | `false` | Disallow privilege escalation in API container. |
| api.containerSecurityContext.capabilities.drop | list | `["ALL"]` | Drop all Linux capabilities in API container. |
| api.containerSecurityContext.readOnlyRootFilesystem | bool | `false` | Keep root filesystem writable. Enable only after mounting emptyDir volumes over every path the app writes to at runtime (e.g. /tmp, log dirs). Hardening step for advanced users. |
| api.database.connectionTimeoutMs | int | `10000` | Give up acquiring a connection after this long (ms). |
| api.database.idleTimeoutMs | int | `10000` | Close a pooled connection after this much idle time (ms). |
| api.database.interactivePoolMax | int | `10` | Connections reserved for interactive requests in API-capable pods, so a scan cannot occupy every connection needed to render the UI. The remainder of `poolMax` serves authenticated CLI callbacks and in-process workers. Capped at `poolMax - 1` so the background lane always keeps one. |
| api.database.jobQueuePoolMax | int | `8` | Connections the job queues of all workspaces of one tenant share, per pod. |
| api.database.maxResidentNamespaces | int | `20` | Max workspace pools kept in memory; least-recently-used pools beyond this are disconnected. |
| api.database.poolMax | int | `16` | Total Postgres connections per workspace, split across the interactive and background pools. Background-only worker pods use the full value as a single pool. Raised from 10 to 16 when the background lane was added, so that the lane is funded on top of the interactive budget rather than carved out of it: at 10 total the UI was left with 4, near the 3 that made overview pages fail with `P2028`. |
| api.database.retryAttempts | int | `3` | Attempts (including the first) for read-only requests that fail with a transient database error. Set to 1 to disable retrying. |
| api.database.transactionMaxWaitMs | int | `10000` | How long a transaction may wait for a free connection (ms). Prisma's own default is 2000, which a busy pool exceeds routinely. |
| api.database.transactionTimeoutMs | int | `30000` | Max duration of a single interactive transaction (ms). |
| api.embedding.allowRemoteModels | bool | `true` |  |
| api.embedding.audio | bool | `false` | Embed audio files as sound when the embedding model can. No effect on a text-only model. |
| api.embedding.autoBackfill | bool | `true` | Reconcile all stored findings and asset chunks into the configured embedding space on API startup. Existing vectors are hash-skipped. |
| api.embedding.batchSize | int | `16` | Rows embedded per inference batch on the worker. Larger batches are faster but hold more tensors in memory at once; keep this modest so a backfill burst cannot spike the worker heap into an OOM. |
| api.embedding.cacheDir | string | `"/var/cache/classifyre/transformers"` |  |
| api.embedding.cacheSizeLimit | string | `"2Gi"` |  |
| api.embedding.device | string | `"cpu"` |  |
| api.embedding.dimensions | int | `384` | Output dimensions. pgvector HNSW supports vector dimensions up to 2000. |
| api.embedding.dtype | string | `"q8"` | Transformers.js ONNX precision and execution device. |
| api.embedding.enabled | bool | `true` | Enable semantic embedding generation inside the API process. |
| api.embedding.external.apiKeyKey | string | `"api-key"` |  |
| api.embedding.external.baseUrl | string | `""` | Base URL for an OpenAI-compatible embeddings API. |
| api.embedding.external.existingSecret | string | `""` | Existing secret containing the provider API key. |
| api.embedding.hnsw.efConstruction | int | `64` |  |
| api.embedding.hnsw.efSearch | int | `100` |  |
| api.embedding.hnsw.m | int | `16` |  |
| api.embedding.images | bool | `true` | Embed image files as pictures when the embedding model can. No effect on a text-only model. |
| api.embedding.localModelPath | string | `""` | Optional local Transformers.js model root mounted into the API pod. |
| api.embedding.maxParallelCalls | int | `2` |  |
| api.embedding.model | string | `"Xenova/all-MiniLM-L6-v2"` | Hugging Face model id or external provider model id. |
| api.embedding.normalize | bool | `true` |  |
| api.embedding.pooling | string | `"mean"` |  |
| api.embedding.provider | string | `"transformers-js"` | Embedding provider: transformers-js or openai-compatible. |
| api.embedding.retrySeconds | int | `30` |  |
| api.embedding.revision | string | `"751bff37182d3f1213fa05d7196b954e230abad9"` | Immutable model revision. Change it to create a new embedding space. |
| api.embedding.workerConcurrency | int | `1` | Maximum embedding batches processed concurrently across all API replicas. |
| api.env.CLI_JOB_REAP_CRON | string | `"*/5 * * * *"` | Cron (UTC) for the orphaned CLI Job reaper, which deletes Kubernetes Jobs whose runner already reached a terminal state. Far more frequent than the nightly cleanup on purpose: an orphan is not stale history, it is a pod holding CPU and memory right now, and one that is invisible to MAX_CONCURRENT_RUNNERS because that cap counts runner rows, not pods. |
| api.env.ENVIRONMENT | string | `"kubernetes"` | Execution mode used by API. |
| api.env.MAX_CONCURRENT_RUNNERS | string | `"3"` |  Scans running at once across the whole installation (every workspace together); each workspace can set a lower limit of its own in Settings. |
| api.env.MAX_CONCURRENT_WORKFLOWS | string | `"4"` | Runs of workflows going on at once across the whole installation; further ones wait. Each takes a job of `api.cliJobs.workflow.memory`. Tests and single cells of people writing one are counted on their own, with the same limit. Set "0" for no limit. Code default when unset: 2. |
| api.env.MAX_CONCURRENT_WORKFLOWS_PER_WORKSPACE | string | `"2"` | The same for one workspace, so that none takes every place. "0": only the limit of the installation counts. |
| api.env.MAX_RUNNERS_PER_SOURCE | string | `"5"` | Maximum number of completed/failed runs to keep per source. Older runs are deleted (including their logs) when a new run is triggered and the count exceeds this value. Set to "0" to disable cleanup. |
| api.env.NAMESPACE_IDLE_AFTER_DAYS | string | `"7"` | Days without any scan before a namespace's background workers are put to sleep (cold mode): its pg-boss instance stops polling, its cron ticks stop contending for global worker slots, and its DB pools are released. Scans define activity — workers wake automatically on the next scan or schedule change. Namespaces with scheduled sources of their own never sleep (note: newly created sources enable a nightly schedule by default, so disable their schedules to let a workspace idle). Code default when unset: 7. Accepts fractions for testing. Set to "0" to disable cold mode. |
| api.env.NAMESPACE_IDLE_CHECK_MS | string | `"60000"` | How often (milliseconds) worker pods re-evaluate namespace idleness and wake sleeping namespaces. Code default when unset: 60000. |
| api.env.NODE_ENV | string | `"production"` | Runtime environment passed to API container. |
| api.env.PORT | string | `"8000"` | API listen port. |
| api.env.RUNNER_CLEANUP_CRON | string | `"0 3 * * *"` | Cron (UTC) for that nightly cleanup. Code default when unset: "0 3 * * *". |
| api.env.RUNNER_RETENTION_DAYS | string | `"14"` | Days of scan history kept. The nightly cleanup deletes runs older than this along with their logs. Code default when unset: 14. |
| api.env.TEMP_DIR | string | `"/tmp"` | Temporary directory used by API. |
| api.extraEnv | list | `[]` | Extra environment variables for API container. |
| api.extraEnvFrom | list | `[]` | Extra envFrom sources for API container. |
| api.extraVolumeMounts | list | `[]` | Extra volume mounts for the API container. |
| api.extraVolumes | list | `[]` | Extra volumes for the API pod. |
| api.image.pullPolicy | string | `"IfNotPresent"` | API image pull policy. |
| api.image.repository | string | `"docker.io/classifyre/api"` | API container image repository. |
| api.image.tag | string | `""` | API container image tag. Defaults to the chart appVersion when empty. |
| api.internalApiKey | object | `{"autoGenerate":true,"existingSecret":"","secretKey":"CLASSIFYRE_INTERNAL_KEY","secretName":"","value":""}` |  The API has no user authentication, so the CLI's write-back endpoints (bulk asset ingest, runner status, discovered assets, graph edges, embedding chunks) are restricted to callers presenting this key. It is injected into the API and worker pods, forwarded by them into every CLI job's environment, and stripped from inbound requests by the web proxy so a browser can never present it. It also exempts those CLI callbacks from the read-only guard, which is what lets scheduled scans and the autopilot agents keep working while nobody signed in can write. |
| api.internalApiKey.autoGenerate | bool | `true` | Generate a random 48-character key when value is empty. Generated key is persisted via Kubernetes Secret lookup across upgrades. |
| api.internalApiKey.existingSecret | string | `""` | Existing secret name that contains the internal API key. When set, chart will not create or manage this secret. |
| api.internalApiKey.secretKey | string | `"CLASSIFYRE_INTERNAL_KEY"` | Secret key name used for CLASSIFYRE_INTERNAL_KEY. |
| api.internalApiKey.secretName | string | `""` | Secret name created by this chart when existingSecret is empty. |
| api.internalApiKey.value | string | `""` | Explicit key value to store in the chart-managed secret. |
| api.lifecycle | object | `{"preStop":{"exec":{"command":["/bin/sh","-c","sleep 5"]}}}` | Lifecycle hooks for the API container. The default preStop delay avoids dropped connections during rolling updates by giving kube-proxy time to drain in-flight requests. |
| api.livenessProbe.enabled | bool | `true` | Enable API liveness probe. |
| api.livenessProbe.failureThreshold | int | `6` | API liveness failure threshold. |
| api.livenessProbe.initialDelaySeconds | int | `30` | Delay before starting API liveness checks. |
| api.livenessProbe.path | string | `"/ping"` | HTTP path for API liveness probe. |
| api.livenessProbe.periodSeconds | int | `15` | API liveness check period. |
| api.livenessProbe.timeoutSeconds | int | `5` | API liveness check timeout. |
| api.localFolders | list | `[]` | Folders mounted into every CLI job pod for folder-backed sources. |
| api.maskedConfigEncryption.autoGenerate | bool | `true` | Generate a random 32-character key when value is empty. Generated key is persisted via Kubernetes Secret lookup across upgrades. |
| api.maskedConfigEncryption.existingSecret | string | `""` | Existing secret name that contains API masked-config encryption key. When set, chart will not create or manage this secret. |
| api.maskedConfigEncryption.secretKey | string | `"CLASSIFYRE_MASKED_CONFIG_KEY"` | Secret key name used for CLASSIFYRE_MASKED_CONFIG_KEY. |
| api.maskedConfigEncryption.secretName | string | `""` | Secret name created by this chart when existingSecret is empty. |
| api.maskedConfigEncryption.value | string | `""` | Explicit encryption key value to store in chart-managed secret. Must be exactly 32 chars when using raw string format. |
| api.maxOldSpaceSizeMb | int | `1536` |  Node caps the old-space heap at ~512 MB by default regardless of the container memory limit, so without this the process hits `FATAL ERROR: JavaScript heap out of memory` and SIGSEGV-restarts long before it uses the memory the pod was granted. Keep this comfortably below `resources.limits.memory`: the container also holds native allocations (Prisma, the transformers.js/onnxruntime embedding model, Buffers) that live outside the V8 heap, so `heap + native` must fit the limit. Rule of thumb: heap ≈ 0.75 × the memory limit (in MB). |
| api.maxRssMb | string | `""` | Total process RSS (MB) above which the six CLI ingestion endpoints shed with 503 and the CLI retries. This is under-pressure's second threshold, alongside the JS-heap one derived from `maxOldSpaceSizeMb`.  It MUST be set, and set above the heap cap. under-pressure's own default is a flat 1 GB that ignores the pod's memory limit, and with a 1536 MB heap the JS heap alone grows past it — RSS never comes back down, the pressure flag latches on, and every scan then fails with "Server is under load" on an API using a third of its limit. That is what a 4Gi API pod measured: VmRSS 1558 MB against the 1024 MB default.  LEAVE EMPTY. Empty means "derive it from `resources.limits.memory`" (0.875 x the limit), which is what you want: the guard then follows the limit automatically instead of being a third number to keep in sync by hand. Set it only to override that derivation.  Sizing it near the heap cap instead of near the limit is the failure mode: RSS is heap PLUS native (Prisma, Buffers, the embedding model), so a guard close to the heap fires during healthy operation. The chart fails to render if the heap cap ever lands at or above this value. |
| api.maxRssMbFallback | int | `1792` | Fallback RSS guard (MB) used only when `maxRssMb` is empty AND the memory limit is absent or not a whole Gi/Mi quantity (e.g. "1.5Gi"). Never leave this at under-pressure's own 1 GB library default, which ignores the pod limit entirely. |
| api.migration.containerSecurityContext | object | `{"allowPrivilegeEscalation":false,"capabilities":{"drop":["ALL"]}}` | Security context for the migration init container. Override with runAsUser/runAsNonRoot: false if the migration toolchain requires root (e.g. Prisma on Bun). |
| api.migration.enabled | bool | `true` | Run database migrations as an API init container. When disabled, the API applies pending migrations itself before NestJS startup. |
| api.migration.script | string | `"node -e \"require('./dist/src/database-migrations.js').applyAllPendingMigrations().catch((error) => { console.error(error); process.exit(1); })\""` | Migration command/script. |
| api.namespaceRetentionDays | int | `7` | Days a deleted workspace stays recoverable before it is dropped for good. Deleting a workspace only marks it and stops serving it; its schema and all its data survive until this many days later, when a background sweep drops the schema and the registry row. That deletion is irreversible and there is no backup step, so raise this if your recovery process needs longer. Set 0 to keep deleted workspaces forever (the behaviour before this existed), at the cost of their disk. |
| api.nodeSelector | object | `{}` | API scheduling: node selector. |
| api.pdb.enabled | bool | `true` | Enable PodDisruptionBudget for API deployment. |
| api.pdb.minAvailable | int | `1` | API minimum pods available during disruptions. |
| api.podAnnotations | object | `{}` | Additional pod annotations for API deployment. |
| api.podLabels | object | `{}` | Additional pod labels for API deployment. |
| api.podSecurityContext.fsGroup | int | `10001` | API fsGroup for mounted volumes. |
| api.podSecurityContext.runAsGroup | int | `10001` | API pod group ID. |
| api.podSecurityContext.runAsNonRoot | bool | `true` | Require API container to run as non-root. |
| api.podSecurityContext.runAsUser | int | `10001` | API pod user ID. |
| api.podSecurityContext.seccompProfile.type | string | `"RuntimeDefault"` | API pod seccomp profile type. |
| api.priorityClassName | string | `"service-standard"` | API pod priority class. Defaults to the chart's service class so API and worker outrank batch CLI Jobs under node pressure (see priorityClasses). |
| api.readinessProbe.enabled | bool | `true` | Enable API readiness probe. |
| api.readinessProbe.failureThreshold | int | `6` | API readiness failure threshold. |
| api.readinessProbe.initialDelaySeconds | int | `10` | Delay before starting API readiness checks. |
| api.readinessProbe.path | string | `"/health/ready"` | HTTP path for API readiness probe (verifies control DB connectivity). |
| api.readinessProbe.periodSeconds | int | `10` | API readiness check period. |
| api.readinessProbe.timeoutSeconds | int | `3` | API readiness check timeout. |
| api.replicaCount | int | `2` | Number of API replicas when autoscaling is disabled. |
| api.resources.limits | object | `{"cpu":"1","memory":"2Gi"}` | API resource limits. Must leave headroom above `maxOldSpaceSizeMb` (the JS heap) for native allocations — Prisma, the embedding model, and Buffers all live outside the V8 heap. With a 1536 MB heap, 2Gi leaves ~512 MB for native memory before the kernel OOM-kills the pod. |
| api.resources.requests | object | `{"cpu":"250m","memory":"768Mi"}` | API resource requests. |
| api.service.annotations | object | `{}` | Additional API service annotations. |
| api.service.clusterIP | string | `""` | Fixed cluster IP, for a reverse proxy outside the cluster that must reach the API (e.g. its socket.io path) without a public nodePort. Immutable once the Service exists: set it to the current IP, or recreate. |
| api.service.nodePort | string | `nil` | Fixed nodePort when `type` is `NodePort` or `LoadBalancer`. |
| api.service.port | int | `8000` | API service port. |
| api.service.type | string | `"ClusterIP"` | API service type. |
| api.startCommand | string | `"node dist/src/main.js"` | Default API process command when `command/args` are not set. |
| api.startupProbe.enabled | bool | `true` | Enable API startup probe. |
| api.startupProbe.failureThreshold | int | `30` | API startup failure threshold. |
| api.startupProbe.path | string | `"/ping"` | HTTP path for API startup probe. |
| api.startupProbe.periodSeconds | int | `10` | API startup check period. |
| api.startupProbe.timeoutSeconds | int | `3` | API startup check timeout. |
| api.strategy | object | `{}` | API deployment strategy override. |
| api.terminationGracePeriodSeconds | int | `60` | API pod termination grace period (seconds). Allows preStop + active queries/pools to drain cleanly. |
| api.tolerations | list | `[]` | API scheduling: tolerations. |
| api.topologySpreadConstraints | list | `[]` | API topology spread constraints. When empty, a default hostname spread is applied. |
| api.webhooks.deliveryConcurrency | int | `8` | Webhook requests in flight per worker pod (one per webhook at most). |
| api.webhooks.eventRetentionDays | int | `30` | Days workspace events are kept after they were sent. |
| api.webhooks.logRetentionDays | int | `30` | Days the delivery log (every try, with its answer) is kept. |
| api.webhooks.publicUrl | string | `""` | Base of absolute links in webhook payloads, e.g. https://classifyre.example.com. Empty: the sign-in app URL, if any. |
| api.webhooks.targetPolicy | string | `"public-only"` | Where webhooks may point. `public-only`: https on public addresses. `private-allowed`: also http and private addresses (a self-hosted n8n in your network). Link-local and cloud metadata addresses are always refused. |
| api.workingDir | string | `""` | Working directory used by default shell command. |
| commonAnnotations | object | `{}` | Additional annotations added to supported chart resources. |
| commonLabels | object | `{}` | Additional labels added to all chart resources. |
| email.auth.existingSecret | string | `""` | Name of a Secret with the user name and the password. When set, username and password are ignored. |
| email.auth.existingSecretPasswordKey | string | `"password"` | Key inside existingSecret that holds the password. |
| email.auth.existingSecretUsernameKey | string | `"username"` | Key inside existingSecret that holds the user name. |
| email.auth.password | string | `""` | Password. Prefer existingSecret for production. |
| email.auth.username | string | `""` | User name. Prefer existingSecret for production. |
| email.ca.existingSecret | string | `""` | Name of a Secret with that authority's certificate (PEM). |
| email.ca.key | string | `"ca.crt"` | Key inside the Secret that holds it. |
| email.enabled | bool | `false` | Send notifications by email. Needs `host` and `from`. |
| email.from | string | `""` | Sender, e.g. `Classifyre <classifyre@example.com>`. The mail server must let you send as this address. |
| email.host | string | `""` | Mail server or relay, e.g. smtp.example.com. |
| email.port | int | `587` | Its port. Usually 587 with starttls, 465 with tls and 25 with none. |
| email.replyTo | string | `""` | Where answers go. Empty: to the sender. |
| email.security | string | `"starttls"` | `starttls` or `tls`: never sends unencrypted. `none`: for a relay inside your network, without a password. |
| frontend.affinity | object | `{}` | Web scheduling: affinity rules. When empty, default soft anti-affinity is applied. |
| frontend.args | list | `[]` | Optional web container args override. |
| frontend.autoscaling.enabled | bool | `true` | Enable HPA for web deployment. |
| frontend.autoscaling.maxReplicas | int | `10` | Maximum web replicas under HPA. |
| frontend.autoscaling.minReplicas | int | `2` | Minimum web replicas under HPA. |
| frontend.autoscaling.targetCPUUtilizationPercentage | int | `70` | Target average CPU utilization for web HPA. |
| frontend.autoscaling.targetMemoryUtilizationPercentage | int | `75` | Target average memory utilization for web HPA. |
| frontend.command | list | `[]` | Optional web container command override. |
| frontend.containerSecurityContext.allowPrivilegeEscalation | bool | `false` | Disallow privilege escalation in web container. |
| frontend.containerSecurityContext.capabilities.drop | list | `["ALL"]` | Drop all Linux capabilities in web container. |
| frontend.containerSecurityContext.readOnlyRootFilesystem | bool | `false` | Keep root filesystem writable. Enable only after mounting emptyDir volumes over every path the app writes to at runtime. Hardening step for advanced users. |
| frontend.cookieConsent.enabled | bool | `false` | Show the cookie consent banner in the web app (COOKIE_CONSENT_ENABLED). |
| frontend.cookieConsent.policyUrl | string | `"https://www.classifyre.com/privacy/"` | Policy the banner links to (COOKIE_CONSENT_POLICY_URL). Point this at your own privacy policy when self-hosting. |
| frontend.enabled | bool | `true` | Deploy the web app in-cluster. Set false to run it externally (e.g. a local `next dev` pointed at this cluster's API) instead of building and deploying an image for it. |
| frontend.env.HOSTNAME | string | `"0.0.0.0"` | Bind address for Next.js standalone server. |
| frontend.env.NEXT_PUBLIC_API_URL | string | `"/api"` | Browser-side API base path. |
| frontend.env.NODE_ENV | string | `"production"` | Runtime environment passed to web container. |
| frontend.env.PORT | string | `"3100"` | Web listen port. |
| frontend.extraEnv | list | `[]` | Extra environment variables for web container. |
| frontend.extraEnvFrom | list | `[]` | Extra envFrom sources for web container. |
| frontend.extraVolumeMounts | list | `[]` | Extra volume mounts for the web container. |
| frontend.extraVolumes | list | `[]` | Extra volumes for the web pod. |
| frontend.googleAnalytics.enabled | bool | `false` | Enable Google Analytics (gtag.js) for the web app. When false, no env vars are injected. |
| frontend.googleAnalytics.measurementId | string | `""` | GA4 measurement ID (G-XXXXXXXXXX), injected as GOOGLE_ANALYTICS_MEASUREMENT_ID. Required when enabled=true. |
| frontend.image.pullPolicy | string | `"IfNotPresent"` | Web image pull policy. |
| frontend.image.repository | string | `"docker.io/classifyre/web"` | Web container image repository. |
| frontend.image.tag | string | `""` | Web container image tag. Defaults to the chart appVersion when empty. |
| frontend.lifecycle | object | `{"preStop":{"exec":{"command":["/bin/sh","-c","sleep 5"]}}}` | Lifecycle hooks for the web container. |
| frontend.livenessProbe.enabled | bool | `true` | Enable web liveness probe. |
| frontend.livenessProbe.failureThreshold | int | `6` | Web liveness failure threshold. |
| frontend.livenessProbe.initialDelaySeconds | int | `30` | Delay before starting web liveness checks. |
| frontend.livenessProbe.path | string | `"/"` | HTTP path for web liveness probe. |
| frontend.livenessProbe.periodSeconds | int | `15` | Web liveness check period. |
| frontend.livenessProbe.timeoutSeconds | int | `5` | Web liveness check timeout. |
| frontend.nodeSelector | object | `{}` | Web scheduling: node selector. |
| frontend.pdb.enabled | bool | `true` | Enable PodDisruptionBudget for web deployment. |
| frontend.pdb.minAvailable | int | `1` | Web minimum pods available during disruptions. |
| frontend.podAnnotations | object | `{}` | Additional pod annotations for web deployment. |
| frontend.podLabels | object | `{}` | Additional pod labels for web deployment. |
| frontend.podSecurityContext.fsGroup | int | `10001` | Web fsGroup for mounted volumes. |
| frontend.podSecurityContext.runAsGroup | int | `10001` | Web pod group ID. |
| frontend.podSecurityContext.runAsNonRoot | bool | `true` | Require web container to run as non-root. |
| frontend.podSecurityContext.runAsUser | int | `10001` | Web pod user ID. |
| frontend.podSecurityContext.seccompProfile.type | string | `"RuntimeDefault"` | Web pod seccomp profile type. |
| frontend.posthog.enabled | bool | `false` | Enable PostHog analytics. When false, no env vars are injected. |
| frontend.posthog.host | string | `"/classifyre-usr"` | Client-side ingest host sent to the browser SDK (NEXT_PUBLIC_POSTHOG_HOST). Defaults to /classifyre-usr so requests are proxied through the web container, bypassing ad-blockers. Override with a managed reverse proxy subdomain (e.g. https://e.yourcompany.com) for extra reliability. |
| frontend.posthog.ingestHost | string | `"https://us.i.posthog.com"` | Upstream PostHog ingest endpoint used server-side by the proxy route (POSTHOG_INGEST_HOST). Never exposed to the browser. Use https://eu.i.posthog.com for EU Cloud, or your managed proxy CNAME. |
| frontend.posthog.token | string | `""` | PostHog project token (phc_...). Required when enabled=true. |
| frontend.posthog.uiHost | string | `"https://us.posthog.com"` | PostHog UI host for toolbar links etc. (NEXT_PUBLIC_POSTHOG_UI_HOST). Use https://eu.posthog.com for EU Cloud. |
| frontend.priorityClassName | string | `"service-standard"` | Web pod priority class. |
| frontend.readinessProbe.enabled | bool | `true` | Enable web readiness probe. |
| frontend.readinessProbe.failureThreshold | int | `6` | Web readiness failure threshold. |
| frontend.readinessProbe.initialDelaySeconds | int | `10` | Delay before starting web readiness checks. |
| frontend.readinessProbe.path | string | `"/"` | HTTP path for web readiness probe. |
| frontend.readinessProbe.periodSeconds | int | `10` | Web readiness check period. |
| frontend.readinessProbe.timeoutSeconds | int | `3` | Web readiness check timeout. |
| frontend.replicaCount | int | `2` | Number of web replicas when autoscaling is disabled. |
| frontend.resources.limits | object | `{"cpu":"1","memory":"1Gi"}` | Web resource limits. |
| frontend.resources.requests | object | `{"cpu":"200m","memory":"384Mi"}` | Web resource requests. |
| frontend.service.annotations | object | `{}` | Additional web service annotations. |
| frontend.service.nodePort | string | `nil` | Fixed nodePort when `type` is `NodePort` or `LoadBalancer`. |
| frontend.service.port | int | `3100` | Web service port. |
| frontend.service.type | string | `"ClusterIP"` | Web service type. |
| frontend.sitemap.baseUrl | string | `""` | Canonical origin for the URLs in the sitemap (SITEMAP_BASE_URL), e.g. `https://demo.example.com`. Leave empty to derive it from each request's Host/X-Forwarded-* headers. |
| frontend.sitemap.chunkSize | int | `10000` | URLs per child sitemap (SITEMAP_CHUNK_SIZE), clamped to 100–50000. Lower it if crawlers time out on large workspaces. |
| frontend.sitemap.enabled | bool | `false` | Publish sitemap.xml and allow crawling (SITEMAP_ENABLED). |
| frontend.sitemap.entityTypes | list | `["source","case","inquiry","detector","term","product"]` | Kinds of detail page to list and let search engines index (SITEMAP_ENTITY_TYPES): `source`, `asset`, `finding`, `case`, `inquiry`, `detector`, `scan`, `term`, `product`. The others stay reachable but ask not to be indexed. Assets, findings and scans are left out by default: a workspace has far too many of them to be worth a search engine's visit. |
| frontend.sitemap.excludedWorkspaces | list | `[]` | Public workspaces to keep out of the sitemap and out of search engines (SITEMAP_EXCLUDED_WORKSPACES), by slug. |
| frontend.startCommand | string | `"node /app/apps/web/server.js"` | Default web process command when `command/args` are not set. |
| frontend.startupProbe.enabled | bool | `true` | Enable web startup probe. |
| frontend.startupProbe.failureThreshold | int | `30` | Web startup failure threshold. |
| frontend.startupProbe.path | string | `"/"` | HTTP path for web startup probe. |
| frontend.startupProbe.periodSeconds | int | `10` | Web startup check period. |
| frontend.startupProbe.timeoutSeconds | int | `3` | Web startup check timeout. |
| frontend.strategy | object | `{}` | Web deployment strategy override. |
| frontend.terminationGracePeriodSeconds | int | `45` | Web pod termination grace period (seconds). |
| frontend.tolerations | list | `[]` | Web scheduling: tolerations. |
| frontend.topologySpreadConstraints | list | `[]` | Web topology spread constraints. When empty, a default hostname spread is applied. |
| fullnameOverride | string | `""` | Fully override release-based resource names. |
| iam.accessTokenLifespanSeconds | int | `300` | Access token lifetime in seconds. Short, because group changes take effect when tokens renew. |
| iam.affinity | object | `{}` | Affinity. |
| iam.appUrl | string | `""` | URL people open Classifyre at, for sign-in redirects, e.g. `https://classifyre.example.com`. Empty derives it from `ingress.host` and `ingress.tls`. The identity server lives under it at `<appUrl>/iam`. |
| iam.bootstrap.admin.email | string | `""` | Email of the first tenant admin. |
| iam.bootstrap.admin.operator | bool | `true` | Also make the first tenant admin an operator (realm role `classifyre-operator`), who manages every tenant on the Platform page (`/platform`). Given once, when the account is created. |
| iam.bootstrap.admin.username | string | `"admin"` | Username of the first tenant admin. Its temporary password is in the `<release>-iam` Secret, key `bootstrap-admin-password`, and must be changed at first sign-in. |
| iam.bootstrap.tenant.alias | string | `"default"` | Alias of the first tenant (organization), created on install. People who have not signed in read its public workspaces (a workspace setting), read-only. |
| iam.bootstrap.tenant.name | string | `"Default"` | Display name of the first tenant. |
| iam.configJob | object | `{"resources":{"limits":{"memory":"512Mi"},"requests":{"cpu":"100m","memory":"256Mi"}}}` | Resources of the realm setup job. |
| iam.controlDatabase | string | `"classifyre_control"` | Database the API works on with sign-in: tenants, grants and the list of workspaces. Each tenant's workspace data is in a database of its own (`classifyre_t_<tenant id>`, own login role), made on its first workspace. The database user needs `CREATEDB` and `CREATEROLE`, and new databases need the `vector` extension (superuser, or installed in `template1`). Without sign-in the API uses `postgres.*.database`, the open database, which never holds a tenant. |
| iam.database.existingSecret | string | `""` | Existing `kubernetes.io/basic-auth` Secret for the shared CloudNativePG managed role when `iam.existingSecret` is set (optional). |
| iam.database.external.database | string | `"iam"` | External database name. |
| iam.database.external.existingSecret | string | `""` | Secret holding the external database password. |
| iam.database.external.existingSecretPasswordKey | string | `"password"` | Key of the password in `existingSecret`. |
| iam.database.external.host | string | `""` | External database host. |
| iam.database.external.port | int | `5432` | External database port. |
| iam.database.external.username | string | `"iam"` | External database user. |
| iam.database.mode | string | `"shared"` | `shared`: an `iam` database and role on the chart's PostgreSQL (embedded or cnpg). `external`: your own database, below. |
| iam.database.name | string | `"iam"` | Database name (shared mode). |
| iam.database.poolMaxSize | int | `20` | Most connections the identity server opens (KC_DB_POOL_MAX_SIZE). Counts against PostgreSQL's `max_connections` next to the API's pools. |
| iam.database.username | string | `"iam"` | Database role (shared mode). |
| iam.directorySignInMaxAgeHours | int | `720` | How long, in hours (1 to 2160), someone from a company directory keeps access after they last signed in through it: SQL connections, MCP tokens and the app all stop then, until they sign in through it again. The directory says nothing about people who left, so this is how long access can outlast a removal there. It cannot be turned off. Accounts of the identity server itself have no such limit. |
| iam.dynamicHostname | bool | `false` | Development only: derive the identity server's public host from each request instead of `appUrl`, so the app can be opened by LAN IP. Tokens then carry whatever host the browser used; never enable in production. |
| iam.existingSecret | string | `""` | Existing Secret holding the identity server's secrets (`admin-password`, `password`, `web-client-secret`, `api-client-secret`, `bootstrap-admin-password`, `tenant-database-key`). Empty generates and keeps one via Helm lookup; set this for GitOps tools (Argo CD, Flux) that render without reading the cluster. |
| iam.exposeAdminConsole | bool | `false` | Expose the identity server's own admin console and master realm: the web proxy forwards only the `classifyre` realm and static files unless this is on, which also forwards `/iam/admin` and `/iam/realms/master`. |
| iam.extraEnv | list | `[]` | Extra environment variables for the identity server (`KC_*` options). |
| iam.image.pullPolicy | string | `"IfNotPresent"` | Image pull policy. |
| iam.image.repository | string | `"quay.io/keycloak/keycloak"` | Identity server image repository. |
| iam.image.tag | string | `"26.8.4-2"` | Identity server image tag. Keep it a quoted string so Dependabot can bump it. |
| iam.javaOptsAppend | string | `"-XX:G1PeriodicGCInterval=60000 -XX:MinHeapFreeRatio=10 -XX:MaxHeapFreeRatio=25"` | Extra JVM flags for Keycloak (`JAVA_OPTS_APPEND`). Periodic G1GC returns startup/Liquibase heap pages back to the node once idle. |
| iam.javaOptsHeap | string | `"-Xms128m -Xmx768m"` | Java heap flags for Keycloak (`JAVA_OPTS_KC_HEAP`). Lower for compact clusters (see `values-compact.example.yaml`). |
| iam.nodeSelector | object | `{}` | Node selector. |
| iam.path | string | `"/iam"` | Path the identity server is served under: the web app proxies it there, the same way it proxies `/api`. Always on the web app's own host — there is no separate public URL to configure. |
| iam.pdb.enabled | bool | `false` | Enable PodDisruptionBudget for the identity server (enable when `iam.replicas > 1`). |
| iam.pdb.minAvailable | int | `1` | Minimum identity server pods available during disruptions. |
| iam.realm | string | `"classifyre"` | Realm that holds users, tenants (organizations) and groups. |
| iam.realmConsole | bool | `true` | Forward the identity console of the `classifyre` realm through the web app, at `<appUrl>/iam/admin/<realm>/console/`, and give operators (realm role `classifyre-operator`) the rights running tenants takes there: people, organizations and their groups, identity providers. Realm settings, clients, sign-in flows, user federation and impersonation stay with the identity server's own admin. Classifyre links to it from the Platform and Tenant access pages. The master realm stays closed unless `exposeAdminConsole` is on. Off: the console is reached with a port-forward only. |
| iam.replicas | int | `1` | Replicas. More than one forms a cluster over the headless service; minor upgrades still stop all of them. |
| iam.resources | object | `{"limits":{"cpu":"1","memory":"1536Mi"},"requests":{"cpu":"250m","memory":"768Mi"}}` | Resources of the identity server container. |
| iam.session.managed | bool | `true` | Apply these session settings to the Keycloak realm on install and upgrade. Set to false to manage Remember Me, session timeouts, and refresh token rotation in the Keycloak Admin UI instead without Helm overwriting them on upgrade. |
| iam.session.refreshTokenMaxReuse | int | `0` | Maximum times a refresh token may be reused when rotation is enabled (0 for strict single-use rotation). |
| iam.session.rememberMe | bool | `true` | Enable Keycloak Remember Me on the sign-in screen so personal devices can use longer persistent sessions while untrusted devices stay short-lived. |
| iam.session.revokeRefreshToken | bool | `true` | Revoke each refresh token once used (refresh token rotation) so a replayed token is detected and ends the session. |
| iam.session.ssoSessionIdleRememberMeSeconds | int | `1209600` | Remember Me SSO session idle timeout in seconds (14 days). |
| iam.session.ssoSessionIdleSeconds | int | `1800` | Normal (non-Remember-Me) SSO session idle timeout in seconds (30 minutes). |
| iam.session.ssoSessionMaxRememberMeSeconds | int | `4233600` | Remember Me SSO session maximum lifespan in seconds (49 days / 7 weeks). |
| iam.session.ssoSessionMaxSeconds | int | `36000` | Normal (non-Remember-Me) SSO session maximum lifespan in seconds (10 hours). |
| iam.strategy | object | `{"type":"Recreate"}` | Deployment update strategy for the identity server. `Recreate` is the safe default because Keycloak minor upgrades require every node stopped; switch to `RollingUpdate` for zero-downtime patch/config rollouts when `replicas > 1`. |
| iam.theme | string | `"classifyre"` | Theme of the sign-in pages, the identity console and the account page. `classifyre` is the chart's own (files/iam/theme), mounted from a ConfigMap into the stock image; empty keeps Keycloak's. |
| iam.tolerations | list | `[]` | Tolerations. |
| imagePullSecrets | list | `[]` | Image pull secrets for all workloads. |
| ingress.annotations | object | `{}` | Shared ingress annotations (nginx-specific rewrite annotations are applied to API ingress automatically). |
| ingress.className | string | `"nginx"` | Ingress class name. |
| ingress.enabled | bool | `false` | Enable ingress resources for web/api/socket routes. |
| ingress.host | string | `""` | Hostname for all ingress rules. Required when ingress.enabled=true. |
| ingress.tls | list | `[]` | TLS configuration for ingress. |
| logStorage.accessKeyId | string | `""` | Inline access key ID. Prefer existingSecret for production. |
| logStorage.bucket | string | `"classifyre-logs"` | Bucket for the logs. Created when missing, if the keys may do so. |
| logStorage.enabled | bool | `false` | Keep the logs of finished scans in an S3-compatible bucket. |
| logStorage.endpoint | string | `""` | S3 endpoint URL. Leave empty for AWS S3 (SDK auto-resolves). Required for all other providers. |
| logStorage.existingSecret | string | `""` | Name of a pre-created Kubernetes Secret with S3 credentials. When set, accessKeyId/secretAccessKey are ignored. |
| logStorage.existingSecretAccessKeyIdKey | string | `"access-key-id"` | Key inside existingSecret that holds the access key ID. |
| logStorage.existingSecretSecretAccessKeyKey | string | `"secret-access-key"` | Key inside existingSecret that holds the secret access key. |
| logStorage.forcePathStyle | bool | `false` | Force path-style S3 URLs. Required for SeaweedFS, MinIO, Garage, and most non-AWS providers. |
| logStorage.prefix | string | `"runner-logs/"` | Folder of the logs in the bucket. |
| logStorage.region | string | `"us-east-1"` | AWS region. Required for AWS S3; ignored by most self-hosted providers. |
| logStorage.secretAccessKey | string | `""` | Inline secret access key. Prefer existingSecret for production. |
| nameOverride | string | `"classifyre"` | Override chart name used in resource names. |
| networkPolicy.cliJobs.blockedCidrs | list | `["169.254.0.0/16","100.100.100.200/32"]` | IPv4 networks CLI Jobs must not reach. The default is where clouds serve credentials of the node. |
| networkPolicy.cliJobs.blockedCidrsV6 | list | `["fe80::/10","fd00:ec2::254/128"]` | The same for IPv6. |
| networkPolicy.cliJobs.enabled | bool | `false` | Also create a policy for CLI Jobs (scans, connection tests, notebooks, queries, workflows): nothing may connect to them, and they reach every address but `blockedCidrs`. Needs `networkPolicy.enabled`. Off by default: with a cloud identity (IRSA through the node, GKE workload identity) the jobs sign in through the metadata service that this blocks. |
| networkPolicy.databaseCidrs | list | `[]` | Optional CIDRs restricting outbound database egress from API, worker, SQL gateway, and IAM. Empty allows egress to the database port on any destination. |
| networkPolicy.enabled | bool | `false` | Enable network policies for Classifyre pods (API, worker, web, IAM, SQL gateway, and embedded PostgreSQL). |
| networkPolicy.ingressNamespaceSelector | object | `{}` | Namespace selector allowed to reach API, web, and SQL gateway when network policy is enabled: the namespace of your ingress controller, e.g. `matchLabels: {kubernetes.io/metadata.name: ingress-nginx}`. With `openshift.enabled`, empty means OpenShift's router. |
| networkPolicy.kubeApiCidrs | list | `[]` | Optional CIDRs restricting outbound Kubernetes API egress (port 6443) from API, worker, and SQL gateway. Empty allows port 6443 to any destination. |
| networkPolicy.s3Ports | list | `[]` | TCP ports besides 443 on which the API and the worker reach S3 servers: those of S3 sources that keep uploaded files or workflow results, and `logStorage`. E.g. `[9000]` for a SeaweedFS or MinIO inside the network. |
| openshift.enabled | bool | `false` | Set to `true` on OpenShift. Leaves the fixed user and group IDs out of every pod, scan job and query, so OpenShift assigns them from the namespace's own range. Start from `values-openshift.example.yaml`. |
| postgres.cnpg.appPassword | string | `""` | Application password for generated CNPG secret. |
| postgres.cnpg.bootstrapSecretName | string | `""` | Existing CNPG app secret name. |
| postgres.cnpg.clusterName | string | `"classifyre-cnpg"` | CloudNativePG cluster resource name. |
| postgres.cnpg.database | string | `"classifyre"` | Database bootstrapped by CNPG. |
| postgres.cnpg.imageName | string | `"ghcr.io/cloudnative-pg/postgresql:18-standard-trixie"` | CNPG Postgres image. |
| postgres.cnpg.instances | int | `3` | Number of CNPG instances. |
| postgres.cnpg.postgresql.parameters | object | `{"autovacuum_naptime":"15s","autovacuum_vacuum_cost_limit":"2000","effective_cache_size":"6GB","idle_in_transaction_session_timeout":"300000","maintenance_work_mem":"256MB","pg_stat_statements.max":"10000","pg_stat_statements.track":"top","random_page_cost":"1.1","shared_buffers":"2GB","work_mem":"16MB"}` | postgresql.conf parameters merged into the CNPG Cluster's `spec.postgresql.parameters`. Tune these for the workload rather than raising CNPG resource limits — shared_buffers/work_mem control how Postgres itself uses the memory already granted to each instance. |
| postgres.cnpg.postgresql.sharedPreloadLibraries | list | `["pg_stat_statements"]` | Libraries preloaded at postmaster start. Changing this restarts the cluster (CNPG performs a rolling restart). |
| postgres.cnpg.storage.size | string | `"20Gi"` | CNPG storage size per instance. |
| postgres.cnpg.storage.storageClassName | string | `""` | CNPG storage class name. |
| postgres.cnpg.superuserSecretName | string | `""` | Existing CNPG superuser secret name. |
| postgres.cnpg.user | string | `"classifyre"` | Owner user bootstrapped by CNPG. |
| postgres.connection.sslMode | string | `"disable"` | sslmode used by API when connecting to PostgreSQL (`disable`, `require`, `verify-ca`, `verify-full`). |
| postgres.embedded.affinity | object | `{}` | Embedded Postgres scheduling: affinity rules. |
| postgres.embedded.containerSecurityContext | object | `{"allowPrivilegeEscalation":false,"capabilities":{"drop":["ALL"]}}` | Embedded Postgres container security context. |
| postgres.embedded.database | string | `"classifyre"` | Embedded Postgres database name. |
| postgres.embedded.existingSecret | string | `""` | Existing secret name holding embedded Postgres password. |
| postgres.embedded.existingSecretPasswordKey | string | `"password"` | Secret key name for embedded Postgres password. |
| postgres.embedded.image.pullPolicy | string | `"IfNotPresent"` | Embedded Postgres image pull policy. |
| postgres.embedded.image.repository | string | `"docker.io/classifyre/postgres"` | Embedded Postgres image repository. |
| postgres.embedded.image.tag | string | `""` | Embedded Postgres image tag. Defaults to the chart's appVersion when empty. |
| postgres.embedded.livenessProbe | object | `{"enabled":false,"failureThreshold":10,"initialDelaySeconds":10,"periodSeconds":30,"timeoutSeconds":15}` | Liveness probe for embedded Postgres. Disabled by default: this is a single instance with no failover, so a restart can only lose in-flight work, never repair anything. `pg_isready` also measures the node's ability to fork under load, so a busy node (a heavy scan, an embedding batch) reads as a dead database and the kubelet kills it. Readiness already parks traffic on a wedged instance without that risk. |
| postgres.embedded.majorUpgrade.enabled | bool | `false` | Upgrade the embedded database when this chart brings a new PostgreSQL major version. Without it the pod refuses to start on the older database and leaves it as it is. Take a backup first. |
| postgres.embedded.majorUpgrade.image.pullPolicy | string | `"IfNotPresent"` | Major-upgrade image pull policy. |
| postgres.embedded.majorUpgrade.image.repository | string | `"docker.io/classifyre/postgres-upgrade"` | Image carrying both PostgreSQL majors and matching pgvector binaries for `pg_upgrade`. |
| postgres.embedded.majorUpgrade.image.tag | string | `""` | Major-upgrade image tag. Defaults to the chart's appVersion when empty. |
| postgres.embedded.majorUpgrade.mode | string | `"copy"` | `copy` keeps the older database complete, to go back to; needs free space of its size. `link` takes seconds and little space, but only your backup brings the older database back. |
| postgres.embedded.majorUpgrade.rollback | bool | `false` | Go back to the older database after an upgrade in `copy` mode, together with a chart version that has the older PostgreSQL. What was written since the upgrade is not in it; the newer database is renamed, not deleted. Turn it off again afterwards. |
| postgres.embedded.majorUpgrade.targetMajor | string | `"18"` | PostgreSQL major version to upgrade to. Must be the major version of `postgres.embedded.image`; change it only together with an image of your own. |
| postgres.embedded.nodeSelector | object | `{}` | Embedded Postgres scheduling: node selector. |
| postgres.embedded.parameters | object | `{"max_connections":"200","shared_buffers":"512MB","temp_file_limit":"10GB","work_mem":"16MB"}` | postgresql.conf parameters passed to the server as `-c key=value` container args. Tune these for the workload rather than raising Postgres resource limits (see postgres.embedded.resources) — shared_buffers/work_mem control how Postgres itself uses the memory already granted to it. |
| postgres.embedded.password | string | `""` | Embedded Postgres password. Empty: the first install generates one and upgrades keep it. Set it yourself (or use `existingSecret`) with tools that only render the chart, such as Argo CD. |
| postgres.embedded.persistence.accessModes | list | `["ReadWriteOnce"]` | Access modes for embedded Postgres PVC. |
| postgres.embedded.persistence.enabled | bool | `true` | Enable persistent volume for embedded Postgres data. |
| postgres.embedded.persistence.existingClaim | string | `""` | Existing PVC name for embedded Postgres data. |
| postgres.embedded.persistence.keepOnUninstall | bool | `false` | Keep the PVC (and its data) when the release is uninstalled, via the helm.sh/resource-policy annotation. The default storage class's reclaim policy otherwise deletes the underlying volume's data along with the PVC on `helm uninstall`. |
| postgres.embedded.persistence.size | string | `"20Gi"` | Requested size for embedded Postgres PVC. |
| postgres.embedded.persistence.storageClassName | string | `""` | Storage class for embedded Postgres PVC. |
| postgres.embedded.podAnnotations | object | `{}` | Additional annotations for embedded Postgres pod. |
| postgres.embedded.podLabels | object | `{}` | Additional labels for embedded Postgres pod. |
| postgres.embedded.podSecurityContext | object | `{"fsGroup":999,"runAsGroup":999,"runAsNonRoot":true,"runAsUser":999,"seccompProfile":{"type":"RuntimeDefault"}}` | Embedded Postgres pod security context. |
| postgres.embedded.port | int | `5432` | Embedded Postgres service and container port. |
| postgres.embedded.priorityClassName | string | `"service-standard"` | Embedded Postgres pod priority class. |
| postgres.embedded.readinessProbe | object | `{"failureThreshold":6,"initialDelaySeconds":5,"periodSeconds":10,"timeoutSeconds":10}` | Readiness probe for embedded Postgres. Failing readiness only removes the pod from the Service, so the thresholds can be generous: a probe that flaps under load churns every consumer's connection pool. |
| postgres.embedded.resources.limits | object | `{"cpu":"2","memory":"4Gi"}` | Embedded Postgres resource limits. Must equal requests (see above). |
| postgres.embedded.resources.requests | object | `{"cpu":"2","memory":"4Gi"}` | Embedded Postgres resources. Requests deliberately equal limits, which puts the pod in the Guaranteed QoS class. This is the whole point: in cgroup v2 the CPU *request* is the scheduling weight, and the memory request drives both `oom_score_adj` and kubelet's node-pressure eviction order. With the old 100m/256Mi request Postgres carried the same CPU weight as a docling PDF pipeline and, sitting far above its request, ranked as a prime kill candidate -- the one process in the cluster that must not be lost had the weakest guarantee in the chart. Guaranteed makes it the last thing the kernel and the kubelet touch. Keep these two blocks identical when tuning; splitting them silently demotes the pod to Burstable. |
| postgres.embedded.service.annotations | object | `{}` | Additional annotations for embedded Postgres service. |
| postgres.embedded.shmSize | string | `"1Gi"` | Size of the tmpfs mounted at /dev/shm. Parallel query workers allocate their exchange buffers there, and the container runtime default (64Mi) is far too small: a parallel aggregate over a large table fails with `could not resize shared memory segment ... No space left on device` (SQLSTATE 53100). Counts against the pod's memory limit, so keep it comfortably below postgres.embedded.resources.limits.memory. Set to "" to fall back to the runtime default. |
| postgres.embedded.terminationGracePeriodSeconds | int | `90` | Embedded Postgres pod termination grace period (seconds). Gives Postgres time to checkpoint cleanly. |
| postgres.embedded.tolerations | list | `[]` | Embedded Postgres scheduling: tolerations. |
| postgres.embedded.username | string | `"postgres"` | Embedded Postgres user name. |
| postgres.external.database | string | `"classifyre"` | External Postgres database name. |
| postgres.external.existingSecret | string | `""` | Existing secret name for external Postgres credentials. |
| postgres.external.existingSecretPasswordKey | string | `"password"` | Secret key name for external Postgres password. |
| postgres.external.existingSecretUrlKey | string | `""` | Optional secret key containing full DATABASE_URL. |
| postgres.external.host | string | `""` | External Postgres host. |
| postgres.external.password | string | `""` | External Postgres password (required when existingSecret is empty). |
| postgres.external.port | int | `5432` | External Postgres port. |
| postgres.external.sslMode | string | `"disable"` | Deprecated: use `postgres.connection.sslMode` instead. |
| postgres.external.username | string | `"classifyre"` | External Postgres user name. |
| postgres.mode | string | `"embedded"` | PostgreSQL mode: external, cnpg, or embedded. |
| priorityClasses.batchName | string | `"batch-low-priority"` | Priority class name for batch workloads. |
| priorityClasses.batchValue | int | `1000` | Numeric priority value for batch workloads. |
| priorityClasses.create | bool | `true` | Create service and batch priority classes. On by default: without them every pod sits at priority 0, so under node pressure the kubelet has no way to prefer Postgres over a batch scan. `batch-low-priority` also sets preemptionPolicy: Never, so a queued CLI Job can never displace a running service pod -- it waits for room instead. |
| priorityClasses.interactiveName | string | `"interactive"` | Priority class name for interactive CLI Jobs: SQL queries someone is waiting for in the browser. Between service and batch, so a query is scheduled before queued scans; preemptionPolicy Never, so it never evicts a running scan to get its place. |
| priorityClasses.interactiveValue | int | `5000` | Numeric priority value for interactive CLI Jobs. |
| priorityClasses.serviceName | string | `"service-standard"` | Priority class name for service workloads. |
| priorityClasses.serviceValue | int | `10000` | Numeric priority value for service workloads. |
| queryWorker.affinity | object | `{}` | Affinity rules. |
| queryWorker.autoscaling.enabled | bool | `true` | Scale worker pods on CPU (horizontal scaling; metrics-server needed). New pods get new queries at once: each query is its own request. |
| queryWorker.autoscaling.extraMetrics | list | `[]` | Extra HPA metrics, e.g. a Pods metric on `classifyre_query_worker_active` (from /metrics) through a Prometheus adapter, to scale on running queries rather than CPU alone. |
| queryWorker.autoscaling.maxReplicas | int | `5` | Most worker pods. |
| queryWorker.autoscaling.minReplicas | int | `1` | Fewest worker pods. |
| queryWorker.autoscaling.scaleDownStabilizationSeconds | int | `300` | Seconds of lower load before scaling down (drains running queries). |
| queryWorker.autoscaling.targetCPUUtilizationPercentage | int | `70` | Target average CPU utilization, of the pod's CPU request. |
| queryWorker.containerSecurityContext | object | `{"allowPrivilegeEscalation":false,"capabilities":{"drop":["ALL"]},"readOnlyRootFilesystem":true}` | Container security context. Read-only root filesystem: nothing a query does can change the code later queries (of other workspaces) run. Emptied, the template still sets these. |
| queryWorker.drainSeconds | int | `960` | Seconds a stopping pod lets running queries finish before it stops them. The default outlasts the longest query timeout a workspace may set (900 s) plus the worker's backstop, so a rollout or scale-down stops no query; the pod takes no new query meanwhile. |
| queryWorker.enabled | bool | `true` | Run SQL queries (the SQL page, exports, MCP, SQL connections) on a warm pool instead of starting a Job per query (docs/prd/DQ-data-query.md §5.3). It is the CLI image (`api.cliJobs.image`) running `query-worker`: one process per query, forked from a process that has already imported DuckDB and every source, so a query starts in milliseconds instead of waiting for a pod. Needs `api.cliJobs.enabled`. |
| queryWorker.extraEnv | list | `[]` | Extra environment for the worker (after `api.cliJobs.extraEnv`). |
| queryWorker.jobOnlySourceTypes | list | `["ODBC","CUSTOM"]` | Source types whose queries always run as Jobs, never in the shared worker. ODBC (it loads the driver the source names) and CUSTOM (it runs the notebook's `scan()`) are always among them, whatever this lists; add more here. |
| queryWorker.maxActivePerPerson | int | `100` | Queries one person may have waiting or running at once (the SQL page, exports, MCP and SQL connections together: a BI tool's pool counts). A guard against a runaway client, not a capacity limit: slots, replicas and overflow Jobs are. With the worker off the API keeps its default of 20. |
| queryWorker.maxActivePerWorkspace | int | `200` | Queries one workspace may have waiting or running at once, so one workspace cannot take every slot of a pool other workspaces share. |
| queryWorker.maxMemoryPerQuery | string | `"1536Mi"` | Most memory one query process may use before the worker stops it (the query fails as "out of memory", nothing else does): DuckDB's share plus an export at its 256 MB limit. Empty: no cap per query. |
| queryWorker.maxOverflowJobsPerWorkspace | int | `10` | Overflow Jobs one workspace may have running at once. Past this, a query the pool has no room for fails as "busy" instead of starting another pod. |
| queryWorker.memoryGuardPercent | int | `90` | When the pod's memory use passes this share of its limit, the worker stops its largest query. Without it the kernel would stop every query in the pod (Kubernetes sets memory.oom.group on cgroup v2). 0: off. |
| queryWorker.memoryPerQuery | string | `"384Mi"` | Memory planned per running query when `slots` is 0: Python and Arrow in the query process plus DuckDB's share. Larger sorts and joins spill to /tmp. |
| queryWorker.networkPolicy.clusterCidrs | list | `[]` | Set this (the install notes warn while it is empty): the cluster's pod and service networks (e.g. k3s `10.42.0.0/16`, `10.43.0.0/16`; on EKS or GKE the VPC's or the cluster's ranges). Taken out of the "anywhere" rule, so on a CNI that matches pod IPs with ipBlock a query reaches pods only through the rule above (never this release's database or identity server). The Kubernetes API (its endpoint and the nodes' addresses, port 6443/10250) and an external database are not pods: list their addresses in `deniedEgressCidrs`. |
| queryWorker.networkPolicy.deniedEgressCidrs | list | `["169.254.0.0/16","fe80::/10","fd00:ec2::254/128"]` | Egress the worker never gets: link-local, where cloud metadata endpoints hand out the node's credentials. |
| queryWorker.networkPolicy.enabled | bool | `true` | A NetworkPolicy for the worker pods, on by default (unlike the chart's `networkPolicy`): ingress only from this release's API, worker and SQL gateway pods; egress anywhere but `deniedEgressCidrs`. |
| queryWorker.networkPolicy.extraIngress | list | `[]` | More ingress rules (NetworkPolicyIngressRule), e.g. from Prometheus to port `queryWorker.port` for /metrics. |
| queryWorker.nodeSelector | object | `{}` | Node selector; empty: `api.cliJobs.nodeSelector`. |
| queryWorker.overflow | string | `"job"` | When every slot of the pod the query reached is taken: `job` runs the query as a Job (the query-Job settings in `api.cliJobs.query`), `refuse` fails it at once with "busy". |
| queryWorker.podAnnotations | object | `{}` | Extra pod annotations. |
| queryWorker.podLabels | object | `{}` | Extra pod labels. |
| queryWorker.podSecurityContext | object | `{"fsGroup":10001,"runAsGroup":10001,"runAsNonRoot":true,"runAsUser":10001,"seccompProfile":{"type":"RuntimeDefault"}}` | Pod security context. Emptied, the template still sets these. |
| queryWorker.port | int | `8090` | Port of the worker's HTTP endpoint (cluster-internal). |
| queryWorker.preloadExtensions | list | `["httpfs","postgres","mysql"]` | DuckDB extensions preloaded into the fork server at startup (`CLASSIFYRE_QUERY_WORKER_EXTENSIONS`). Trimmed by default to lightweight core connectors (`httpfs`, `postgres`, `mysql`); add `azure`, `delta`, `iceberg`, or `ducklake` when those connectors are active, or set `[]` to skip preloading (docs/prd/SG-sql-gateway-native-catalog.md §6.2). |
| queryWorker.priorityClassName | string | `"service-standard"` | Priority class of worker pods (a service, like the API). |
| queryWorker.replicaCount | int | `1` | Worker pods when `queryWorker.autoscaling` is off. The Service spreads queries across them; each pod drains its running queries on a rollout or scale-down. |
| queryWorker.resources | object | `{"limits":{"cpu":"2","memory":"4Gi"},"requests":{"cpu":"500m","memory":"2Gi"}}` | Requests and limits of one worker pod. Memory: about 400 MiB for the warmed fork server plus what `slots` queries use at once. |
| queryWorker.slots | int | `0` | Queries one pod runs at once. 0: as many as its memory limit holds at `memoryPerQuery` each (up to 256), so a bigger pod runs more (vertical scaling): 32Gi at 256Mi is about 125 at once. DuckDB gets an equal share of the pod's memory (70 % after a fixed reserve) and its cores. |
| queryWorker.stickySessionTtlSeconds | int | `0` | Idle TTL (seconds) for reusing a warm query process per `(workspaceId, connectionId, sourceCredsDigest)` on BI dashboard bursts (docs/prd/SG-sql-gateway-native-catalog.md §6.3). `0` disables reuse. |
| queryWorker.tmpSizeLimit | string | `"12Gi"` | Size limit of the pod's /tmp, where queries spill large sorts and joins. |
| queryWorker.token.existingKey | string | `"token"` | Key of the token in that Secret. |
| queryWorker.token.existingSecret | string | `""` | Existing Secret with the token the API signs worker requests with. Empty: the chart creates one and keeps it across `helm upgrade`. With `helm template` or a GitOps tool that renders without cluster access, set this (or `value`), or each render makes a new token; the API and the worker read the mounted file again when it changes, so a new one is picked up within the kubelet's sync period, without restarts. |
| queryWorker.token.value | string | `""` | Token value when the chart creates the Secret; empty: generated. |
| queryWorker.tolerations | list | `[]` | Tolerations; empty: `api.cliJobs.tolerations`. |
| queryWorker.workspaceSharePercent | int | `75` | The share of one pod's query slots one workspace may hold at once (%); its queries past that go to another pod or to a Job, so workspaces sharing the pool always find room. 100: no share. |
| rbac.create | bool | `true` | Create Role/RoleBinding for API CLI job orchestration. |
| serviceAccount.annotations | object | `{}` | Extra annotations for the API service account. |
| serviceAccount.automount | bool | `true` | Mount service account token into API pods (required for Kubernetes CLI jobs). |
| serviceAccount.create | bool | `true` | Create the API service account. |
| serviceAccount.name | string | `""` | Existing service account name to use when `create=false`. |
| sqlGateway.allowedCidrs | list | `[]` | Client networks allowed to connect (CIDRs, checked in the gateway on the real client address). Empty: any. Also set `service.loadBalancerSourceRanges` for a LoadBalancer. |
| sqlGateway.autoscaling.enabled | bool | `false` | Enable HPA for the SQL gateway deployment. |
| sqlGateway.autoscaling.maxReplicas | int | `6` | Maximum SQL gateway replicas under HPA. |
| sqlGateway.autoscaling.minReplicas | int | `2` | Minimum SQL gateway replicas under HPA. |
| sqlGateway.autoscaling.targetCPUUtilizationPercentage | int | `70` | Target average CPU utilization for SQL gateway HPA. |
| sqlGateway.autoscaling.targetMemoryUtilizationPercentage | int | `75` | Target average memory utilization for SQL gateway HPA. |
| sqlGateway.catalog.dbTtlMinutes | int | `30` | Minutes an idle catalog database stays before the sweeper drops it. |
| sqlGateway.catalog.image | object | `{"pullPolicy":"IfNotPresent","repository":"docker.io/classifyre/postgres","tag":""}` | Pod-local stateless native PostgreSQL catalog-only sidecar (docs/prd/SG-sql-gateway-native-catalog.md §4). Stores empty catalog tables per `(workspace, catalogHash)` on ephemeral tmpfs; no PVC or Service. |
| sqlGateway.catalog.image.pullPolicy | string | `"IfNotPresent"` | Catalog sidecar image pull policy. |
| sqlGateway.catalog.image.repository | string | `"docker.io/classifyre/postgres"` | Catalog sidecar Postgres image repository. |
| sqlGateway.catalog.image.tag | string | `""` | Catalog sidecar Postgres image tag. Defaults to the chart's appVersion when empty. |
| sqlGateway.catalog.maxCatalogDbs | int | `256` | Upper cap on live catalog databases per gateway pod (LRU evicted when idle). |
| sqlGateway.catalog.resources | object | `{"limits":{"cpu":"1","memory":"1Gi"},"requests":{"cpu":"100m","memory":"256Mi"}}` | Resource requests and limits for the `catalog-postgres` sidecar container. |
| sqlGateway.catalog.securityContext | object | `{"allowPrivilegeEscalation":false,"capabilities":{"drop":["ALL"]},"readOnlyRootFilesystem":true,"runAsGroup":999,"runAsNonRoot":true,"runAsUser":999}` | Container security context for `catalog-postgres` (uid 999 is the image's `postgres` user). |
| sqlGateway.catalog.sharedBuffers | string | `"128MB"` | PostgreSQL `shared_buffers` for the catalog sidecar. |
| sqlGateway.catalog.statementTimeoutSeconds | int | `15` | Per-role `statement_timeout` (seconds) on the catalog sidecar. |
| sqlGateway.catalog.tmpfsSizeLimit | string | `"512Mi"` | Size limit of the tmpfs (`emptyDir` with `medium: Memory`) backing the catalog data directory. |
| sqlGateway.catalog.workMem | string | `"4MB"` | Per-role `work_mem` limit for catalog queries. |
| sqlGateway.directTls | string | `nil` | Whether that address only takes clients that start with TLS (`sslnegotiation=direct`, PostgreSQL 17 clients), because a router in front finds the gateway by host name: an OpenShift passthrough Route, or any other SNI router that does not know the PostgreSQL protocol. The app then puts the option in the connection details and says which tools can connect. Empty: yes when `publicPort` is 443, unless `traefik.enabled` (Traefik knows the protocol). |
| sqlGateway.enabled | bool | `true` | SQL connections (docs/prd/DQ-data-query.md §5.7): a PostgreSQL endpoint for BI tools and drivers (psql, DBeaver, Power BI, Excel, Tableau, JDBC, ODBC). Runs the API image with SERVICE_ROLE=sql. People sign in with a SQL connection made in the app; every query runs as a query job and is audited with the connection. On by default; set it to `false` to run without it (the app then says SQL connections are off). It only becomes reachable once `publicHost` is set and the port is exposed (`service`, `traefik`): until then the app shows a warning that links the setup guide (https://docs.classifyre.com/sql-connections/#making-the-endpoint-reachable). |
| sqlGateway.idleMinutes | int | `30` | Minutes a session may sit idle before it is closed. |
| sqlGateway.maxOldSpaceSizeMb | int | `512` | V8 heap cap (MB) of the gateway Node container. Catalogs live in the `catalog-postgres` sidecar and Arrow results stream directly to wire frames. |
| sqlGateway.maxSessions | int | `64` | Sessions one gateway pod holds at once. Each session opens one dedicated connection to the pod-local native Postgres catalog sidecar (~10–30 MB on the sidecar depending on catalog size, ~32 MB headroom on the gateway). |
| sqlGateway.maxSessionsPerConnection | int | `16` | Sessions one SQL connection may have open at once (16 matches Metabase's default 15-connection pool out of the box). |
| sqlGateway.pdb.enabled | bool | `false` | Enable PodDisruptionBudget for the SQL gateway (enable when `replicaCount > 1` or `autoscaling.enabled: true`). |
| sqlGateway.pdb.minAvailable | int | `1` | Minimum SQL gateway pods available during disruptions. |
| sqlGateway.port | int | `5432` | Port the gateway listens on inside the pod and on its Service. |
| sqlGateway.proxyProtocol | bool | `false` | Expect a PROXY protocol header (v1 or v2) on every connection, so the gateway sees the real client behind a TCP proxy (Traefik, HAProxy, a cloud load balancer) for lockouts and `allowedCidrs`. Turn on only when every connection comes through such a proxy. |
| sqlGateway.publicHost | string | `""` | The host name people connect to, shown in the app next to each connection, and put in the generated certificate when `tls.enabled` is `true`. Set it for SQL connections to work: while it is empty the app warns that the endpoint is not configured instead of showing connection details; e.g. `sql.example.com`. Changing it later with `tls.enabled: true`: delete the generated TLS Secret so the certificate is made again with the new name. |
| sqlGateway.publicPort | int | `5432` | The port people connect to (the Service's, a NodePort, or a Traefik entrypoint's, 443 for an OpenShift Route). |
| sqlGateway.replicaCount | int | `1` | Gateway replicas when `sqlGateway.autoscaling` is off. A client session stays on one pod with its pod-local catalog Postgres sidecar; more replicas spread sessions and blast radius. |
| sqlGateway.resources.limits.cpu | string | `"1"` |  |
| sqlGateway.resources.limits.memory | string | `"1Gi"` |  |
| sqlGateway.resources.requests.cpu | string | `"100m"` |  |
| sqlGateway.resources.requests.memory | string | `"256Mi"` |  |
| sqlGateway.service.annotations | object | `{}` |  |
| sqlGateway.service.externalTrafficPolicy | string | `""` | `Local` keeps the client address for `allowedCidrs` without PROXY protocol. |
| sqlGateway.service.loadBalancerSourceRanges | list | `[]` | For a LoadBalancer: the client networks it accepts. |
| sqlGateway.service.nodePort | string | `nil` | Fixed node port for `NodePort`/`LoadBalancer`. |
| sqlGateway.service.type | string | `"ClusterIP"` | `ClusterIP` when a TCP proxy (Traefik) exposes it; `LoadBalancer` or `NodePort` to expose it directly — the gateway does its own TLS, so no reverse proxy is needed at all. |
| sqlGateway.sessionMemoryMb | int | `32` | What one more session is allowed for on the Node gateway container when deciding whether the pod has room for it (MB). |
| sqlGateway.tls.allowPlaintext | bool | `false` | Development only: accept plaintext connections alongside TLS when `tls.enabled` is `true`. To disable TLS and certificates altogether, set `tls.enabled: false`. |
| sqlGateway.tls.certManager.enabled | bool | `false` | Let cert-manager issue the certificate for `publicHost` (requires `tls.enabled: true`). |
| sqlGateway.tls.certManager.issuerRef.kind | string | `"ClusterIssuer"` |  |
| sqlGateway.tls.certManager.issuerRef.name | string | `""` |  |
| sqlGateway.tls.enabled | bool | `true` | Enable TLS (TLS 1.3) on the SQL gateway. On by default: the gateway presents a certificate for `publicHost` (from `existingSecret`, `certManager`, or the self-signed CA + certificate the chart generates once and keeps, with the CA downloadable in the app). Set to `false` to opt out of TLS and run without certificates — no TLS Secret is created or mounted, no CA download is shown in the app, and clients connect with `sslmode=disable` (only suitable on a trusted private network or behind a VPN/tunnel). |
| sqlGateway.tls.existingSecret | string | `""` | A `kubernetes.io/tls` Secret (`tls.crt`, `tls.key`, optionally `ca.crt`) for `publicHost` (used when `tls.enabled` is `true`). Empty: cert-manager below, or a CA and certificate the chart makes once and keeps (its CA is downloadable in the app, so clients can use `sslmode=verify-full`). Omit `ca.crt` when using a publicly trusted certificate (e.g. Let's Encrypt) so no CA download is offered. |
| sqlGateway.tls.extraSans | list | `[]` | Extra names for the generated certificate (besides `publicHost`, `localhost` and the Service's names) when `tls.enabled` is `true`. |
| sqlGateway.traefik.enabled | bool | `false` | Expose through Traefik (v3) as an IngressRouteTCP. Needs a Traefik entrypoint for it (e.g. `--entryPoints.postgres.address=:5432`). |
| sqlGateway.traefik.entryPoints[0] | string | `"postgres"` |  |
| sqlGateway.traefik.tls | string | `"none"` | `none`: Traefik forwards raw TCP from a dedicated entrypoint (`HostSNI(*)`) and TLS (when `sqlGateway.tls.enabled` is `true`) is negotiated with the gateway, end to end — works with every client. `passthrough`: route by `publicHost` (SNI) on a shared entrypoint (requires `sqlGateway.tls.enabled: true`); Traefik answers PostgreSQL's SSLRequest and passes the TLS stream through. TLS always ends at the gateway (TLS 1.3). |
| sqlGateway.trustedProxies | list | `[]` | With `proxyProtocol`: the networks of the proxies themselves (pod or node CIDRs of Traefik, a load balancer). A PROXY header from anywhere else is refused, so a client reaching the pod directly cannot claim another address. Required with `proxyProtocol`: the gateway does not start without it, and a malformed CIDR also stops it. |
| telemetry.deployEnv | string | `"production"` | Deployment environment tag attached to every span/metric/log. |
| telemetry.enabled | bool | `false` | Enable OpenTelemetry instrumentation for API, web, and CLI components. Disabled by default. When enabled, traces/metrics/logs are exported via OTLP to telemetry.otlpEndpoint. Opt out (already default): set enabled=false, or set TELEMETRY_DISABLED=1 / DO_NOT_TRACK=1 at runtime. |
| telemetry.instanceId.configMapKey | string | `"instance-id"` | Key inside the ConfigMap that holds the UUID string. |
| telemetry.instanceId.enabled | bool | `true` | Persist a stable anonymous instance UUID in a ConfigMap so it survives upgrades. |
| telemetry.instanceId.existingConfigMap | string | `""` | Use an existing ConfigMap instead of creating one. Must contain instanceId.configMapKey. |
| telemetry.otlpEndpoint | string | `""` | OTLP endpoint all components export to (traces, metrics, logs). Required when telemetry.enabled=true. Deploy helm/otel-receiver in your own cluster and point at it, e.g.:   otlpEndpoint: "http://otel-receiver-opentelemetry-collector.monitoring:4318" |
| telemetry.otlpProtocol | string | `"http/protobuf"` | OTLP export protocol: "http/protobuf" (default) or "grpc". |
| worker.autoscaling.enabled | bool | `false` | Enable the worker HPA. OFF by default, and not a default you should flip without looking at your node pool first.  More replicas add throughput safely — pg-boss gives each job to one consumer, and the job-slot semaphore is a Postgres advisory lock shared across replicas. What more replicas do NOT add is capacity: on a single-node cluster a second 3Gi worker competes with the first for the same RAM, and the usual result is eviction rather than throughput. Scale out only when there is somewhere for the pod to go, and soak two replicas manually — a scan for a few minutes — before turning this on. |
| worker.autoscaling.maxReplicas | int | `3` | Maximum worker replicas under HPA. |
| worker.autoscaling.minReplicas | int | `1` | Minimum worker replicas under HPA. |
| worker.autoscaling.scaleDownStabilizationSeconds | int | `900` | Seconds of sustained idleness before a worker is removed. Generous so a pod is not taken away mid-batch, which costs a pg-boss retry. |
| worker.autoscaling.scaleUpStabilizationSeconds | int | `300` | Seconds of sustained load before another worker is added. |
| worker.autoscaling.targetCPUUtilizationPercentage | int | `75` | Target average CPU utilization. CPU only, on purpose: worker memory tracks resident namespaces rather than queue depth, so scaling on memory adds replicas that raise total memory instead of relieving it. |
| worker.maxConcurrentNamespaceJobs | int | `4` | Maximum namespace-scoped background job batches executing concurrently across all worker replicas. All tenant queues remain registered; excess jobs wait on a PostgreSQL advisory-lock slot. Set 0 for unlimited.  This is a GLOBAL semaphore spanning every namespace AND every queue, so at 1 a single slow handler stalls the whole instance — scheduler ticks, scan hand-offs and autopilot runs all queue behind it. 4 keeps the rationing that makes the limit worth having while leaving room for control-plane work to get through alongside one long job. |
| worker.maxOldSpaceSizeMb | int | `2304` | V8 old-space (JS heap) cap in MB for the WORKER pods, overriding `api.maxOldSpaceSizeMb`. Leave empty to inherit the API's value.  The worker needs its own number because it has its own memory limit. With the shared 1536 MB cap inside a 3Gi worker the container stopped being OOMKilled and started dying of `FATAL ERROR: Reached heap limit` (SIGSEGV, exit 139) roughly 40s after boot instead — the cgroup was no longer the binding constraint, the heap cap was, and 1.5 GB of the pod's 3 GB simply went unused. Same 0.75x rule of thumb as the API: 2304 ≈ 0.75 × 3072. |
| worker.maxRssMb | string | `""` | Total process RSS (MB) for the WORKER pods. Leave empty to derive it from the worker's OWN `resources.limits.memory` (0.875 x), which is almost always what you want — the worker holds the forked onnxruntime child on top of everything the API holds, and its limit differs from the API's. |
| worker.namespaceJobSlotTimeoutSeconds | int | `900` | Seconds a job batch may wait for a concurrency slot before it gives up. An unbounded wait is indistinguishable from a hang: the handler never runs, never fails and never reports. On timeout the batch throws, pg-boss retries it later, and the stall becomes visible in the worker queue view instead of silent. Set 0 to wait forever (the previous behaviour). |
| worker.replicaCount | int | `1` | Number of worker replicas. The worker runs the same image as the API (SERVICE_ROLE=worker) to process background pg-boss queue jobs and embedding inference outside the HTTP-serving api pods, so heavy background work no longer competes with api pods for their memory limit. |
| worker.resources.limits | object | `{"cpu":"1","memory":"3Gi"}` | Worker resource limits. The worker holds one Prisma query engine and pg-boss pool per resident namespace plus the forked onnxruntime child, all outside the V8 heap, so `api.maxOldSpaceSizeMb` (1536) + native exceeded a 2Gi limit and the cgroup OOM-killed the pod before V8 ever felt pressure. 3Gi leaves ~1.5 GB for native allocations. |
| worker.resources.requests | object | `{"cpu":"100m","memory":"512Mi"}` | Worker resource requests. |
