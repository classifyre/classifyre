<div align="center">
<img src="https://www.classifyre.com/clasifyre_icon.png" alt="Classifyre" width="96" />

# Classifyre Helm Chart

**Production Kubernetes & OpenShift deployment of Classifyre — enforced Data Products (ODPS v1.1 + ODCS v3.2), masking, SQL gateway, MCP server & scan jobs.**

</div>

Classifyre is a 100% Apache-2.0 sovereign data governance platform you run yourself: one governed way into the systems you already run (databases, lakehouses, dbt/Databricks/Spark outputs, file shares, Confluence, Jira, SharePoint, S3, Git). Departments, roles and groups from your directory decide who sees which tables, rows and columns; personal data is **masked inside the query** until someone is cleared to see it; teams package live cross-source SQL and externally built tables into versioned, self-policing **Data Products** (`products.<slug>.<port>`) with Bitol ODPS v1.1 / ODCS v3.2 contracts; and people consume them in SQL, Excel, Power BI and AI agents over MCP. Every read is logged; nothing leaves your servers.

This chart (`classifyre/classifyre-core`) deploys Classifyre on Kubernetes 1.28+ and OpenShift (Helm 3.12+): the web UI, API, MCP server, and PostgreSQL-compatible TLS SQL gateway deployments, the background worker, ephemeral [`classifyre/cli`](https://hub.docker.com/r/classifyre/cli) scan & query workloads with shared uv-cache, ingress/TLS, autoscaling, RBAC — and PostgreSQL (embedded for trials, external or CloudNativePG for production). It runs the same [`classifyre/api`](https://hub.docker.com/r/classifyre/api) / [`classifyre/web`](https://hub.docker.com/r/classifyre/web) / [`classifyre/cli`](https://hub.docker.com/r/classifyre/cli) images as the [all-in-one Docker image](https://hub.docker.com/r/classifyre/all-in-one), as separate, independently scalable workloads.

📚 Full documentation: chart source, values reference and production guidance at **https://github.com/classifyre/classifyre/tree/develop/helm** · product docs at **https://docs.classifyre.com** ([Data Products](https://docs.classifyre.com/data-products/) · [Kubernetes guide](https://docs.classifyre.com/deployment/kubernetes/))

---

## Installation

No `helm repo add` — the chart is published as OCI (Helm 3.8+ speaks OCI natively). Pin `--version` to the release you want.

**Trial (embedded Postgres, single namespace):**

```bash
helm upgrade --install classifyre \
  oci://registry-1.docker.io/classifyre/classifyre-core \
  --version '<version>' \
  -n classifyre --create-namespace \
  --set iam.appUrl=http://localhost:3000

kubectl -n classifyre port-forward svc/classifyre-web 3000:3100
```

Then open http://localhost:3000. The first start takes several minutes. Sign in as `admin` with the temporary password from:

```bash
kubectl -n classifyre get secret classifyre-iam \
  -o jsonpath='{.data.bootstrap-admin-password}' | base64 -d
```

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

Start `your-values.yaml` from [`values-production.example.yaml`](https://github.com/classifyre/classifyre/blob/develop/helm/classifyre/values-production.example.yaml) — a commented starting point, not a drop-in file. Set `ingress.host` (or `iam.appUrl`) in it to the address people open.

**OpenShift:** start from
[`values-openshift.example.yaml`](https://github.com/classifyre/classifyre/blob/main/helm/classifyre/values-openshift.example.yaml).
It runs under the default `restricted-v2` policy, with user IDs assigned by
OpenShift, and needs no cluster-admin rights. Guide:
<https://docs.classifyre.com/deployment/openshift/>.

**External Postgres:**

```bash
kubectl -n classifyre create secret generic classifyre-db --from-literal=password='<db-password>'
kubectl -n classifyre create secret generic classifyre-iam-db --from-literal=password='<iam-db-password>'

helm upgrade --install classifyre oci://registry-1.docker.io/classifyre/classifyre-core \
  -n classifyre --version '<version>' \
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

**CloudNativePG:**

```bash
helm upgrade --install classifyre oci://registry-1.docker.io/classifyre/classifyre-core \
  -n classifyre --create-namespace --version '<version>' \
  --set iam.appUrl='https://classifyre.example.com' \
  --set postgres.mode=cnpg \
  --set postgres.cnpg.appPassword='<app-password>'
```

## Upgrading

```bash
helm upgrade classifyre oci://registry-1.docker.io/classifyre/classifyre-core \
  --version '<new version>' -n classifyre -f your-values.yaml
```

Without a values file, replace `-f your-values.yaml` with
`--reset-then-reuse-values` (Helm 3.14+). Back up the database first
(migrations only go forwards), and move any image tags your values pin. Full
steps: <https://docs.classifyre.com/deployment/kubernetes/#upgrading>.

## Key values

| Value | Default | Purpose |
|---|---|---|
| `postgres.mode` | `embedded` | `embedded` (trial only), `external`, or `cnpg`. Production: `external`/`cnpg`. |
| `api.image.tag` / `frontend.image.tag` / `api.cliJobs.image.tag` | chart appVersion | Pin all three to the same immutable version in production (never `latest`). |
| `api.maskedConfigEncryption.existingSecret` | — | Existing Secret holding `CLASSIFYRE_MASKED_CONFIG_KEY` (recommended); otherwise the chart auto-generates one. |
| `api.maxOldSpaceSizeMb` | `1536` | V8 heap cap for API+worker. Keep ≈ 0.75 × `api.resources.limits.memory`. |
| `api.cliJobs.resources.*` | `500m`–`2` CPU, `4Gi` mem | CPU/memory requests/limits per scan job. |
| `api.cliJobs.huggingFace.existingSecret` | `""` | Secret with an `HF_TOKEN` to raise model-download rate limits. |
| `api.autoscaling.*` | enabled, 2–10 replicas | HPA for the API deployment. |

Full values reference: [`helm/classifyre`](https://github.com/classifyre/classifyre/tree/develop/helm/classifyre) (every value is documented inline in `values.yaml`).

## Production checklist

1. `postgres.mode=external` or `cnpg` (embedded is local/dev convenience).
2. Pin all image tags to immutable versions.
3. Configure ingress TLS, resource requests/limits and scheduling per environment.
4. Provide `CLASSIFYRE_MASKED_CONFIG_KEY` via a Helm-managed or existing Secret.
5. The Docker and Kubernetes distributions run the same images and carry the same features.

---

*Classifyre is open source: https://github.com/classifyre/classifyre · Docs: https://docs.classifyre.com*
