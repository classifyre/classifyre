<div align="center">

<img src=".github/assets/classifyre_icon.png" alt="Classifyre logo" width="96" />

# Classifyre

**In-place row-level security, column masking, and AI agent (MCP) governance across 40+ data sources.**  
No data migration. No gated enterprise tiers. Fully Apache-2.0.

[Live Read-Only Showcase](https://showcase.classifyre.com/) ·
[60-Second Quickstart](#-60-second-quickstart) ·
[Documentation](https://docs.classifyre.com/) ·
[Supported Sources](#supported-sources) ·
[How It Compares](#how-classifyre-compares)

[![License: Apache 2.0](https://img.shields.io/github/license/classifyre/classifyre?style=flat-square&color=blue)](LICENSE)
[![Release](https://img.shields.io/github/v/release/classifyre/classifyre?sort=semver&style=flat-square&label=release)](https://github.com/classifyre/classifyre/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/classifyre/classifyre/ci.yml?branch=develop&style=flat-square&label=CI&logo=github)](https://github.com/classifyre/classifyre/actions/workflows/ci.yml)
[![Artifact Hub](https://img.shields.io/endpoint?style=flat-square&url=https://artifacthub.io/badge/repository/classifyre)](https://artifacthub.io/packages/helm/classifyre/classifyre-core)
[![Open Data Contracts](https://img.shields.io/badge/Standard-ODCS_v3.2-0d9488?style=flat-square)](https://docs.classifyre.com/data-query/)
[![MCP Ready](https://img.shields.io/badge/AI_Agents-MCP_Ready-7c3aed?style=flat-square)](https://docs.classifyre.com/settings/mcp-server/)

</div>

---

![Classifyre in-place masking, BI/ODBC, and MCP governance demo](.github/assets/demo.gif)

## Why Classifyre?

Most teams end up choosing between maintaining brittle masked SQL views across every database or paying per-seat pricing for closed SaaS governance tools. Classifyre sits over the infrastructure you already run so analysts, BI tools, and AI agents query live data with policies enforced automatically.

* **In-place RLS & column masking across 40+ sources:** Enforce row filters and multi-level PII masks (redacted, last four, joinable salted hash, empty, hidden) across PostgreSQL, MySQL, Oracle, Iceberg, Delta Lake, S3, and warehouses without copying or migrating data.
* **Governed AI agents via MCP:** Expose databases and governed datasets to LLM agents (Claude, ChatGPT, Copilot, Cursor) over the Model Context Protocol while automatically inheriting the calling user's Entra ID, Okta, Active Directory, or Keycloak masking and row-filter rules.
* **Live BI & spreadsheet access:** Connect Power BI, Excel, Tableau, Metabase, DBeaver, and standard ODBC/PostgreSQL clients directly to governed, versioned datasets over personal, expiring TLS credentials without breaking analyst workflows.
* **Data contracts & local PII detection:** Import/export Open Data Contracts (ODCS v3.2), run scheduled quality checks, and scan for secrets or PII using regex, Python, local CPU AI models, or private LLMs — no data leaves your network.
* **Air-gapped & truly open source:** Deploy on Docker, Kubernetes, or OpenShift under Apache-2.0, with zero paywalled SSO, RBAC, masking, or audit features. Built in Austria to European privacy and security standards.

## How It Fits Into Your Stack

| Layer | Without Classifyre | With Classifyre |
| :--- | :--- | :--- |
| **BI & Excel access** | Duplicated masked views per database & role | Single policy layer served over PostgreSQL TLS / ODBC / Power BI |
| **AI agents (MCP)** | Over-privileged service accounts or blocked access | Per-user RLS & column masking inherited via IdP + unified read log |
| **PII & contracts** | Manual scripts, external SaaS scanners, silent drift | Local CPU / Python / private LLM detectors + ODCS v3.2 checks |
| **Deployment & licensing** | Per-seat SaaS lock-in or gated "Enterprise" SSO | Self-hosted, air-gap ready, 100% Apache-2.0 |

## ⚡ 60-Second Quickstart

Run the all-in-one Docker image — Web UI, API, scan/query workers, SQL gateway, and PostgreSQL in a single container:

```bash
docker run -d --name classifyre \
  -p 3000:3000 -p 5433:5433 --shm-size=1g \
  -v classifyre-pgdata:/var/lib/postgresql/data \
  -v classifyre-data:/var/lib/classifyre \
  -v classifyre-uv-cache:/cache/uv \
  classifyre/all-in-one:latest
```

Open **[http://localhost:3000](http://localhost:3000)** and sign in with **`classifyre` / `classifyre`** *(temporary password — you will be prompted to set your own on first sign-in)*, or explore the **[Live Read-Only Showcase](https://showcase.classifyre.com/)** with zero setup.

* `-p 5433:5433` publishes the PostgreSQL-compatible TLS SQL gateway for Power BI, Excel, Tableau, DBeaver, and `psql` (`-e SQL_GATEWAY_ENABLED=false` disables it).
* Upgrade in place without losing data ([guide](https://docs.classifyre.com/deployment/docker/#update)):
  ```bash
  docker run --rm --pull always -v /var/run/docker.sock:/var/run/docker.sock classifyre/all-in-one:latest upgrade
  ```
* Full Docker options (external PostgreSQL, S3, TLS, resource sizing): [`docker/README.md`](docker/README.md).

<details>
<summary><strong>Watch the 7-minute Docker Quick Start walkthrough (install, first scan, SQL from pgAdmin &amp; Metabase)</strong></summary>

<br />

[![Run Classifyre on Your Laptop: Docker All-in-One Quick Start](https://img.youtube.com/vi/rdN2UWs3a0o/maxresdefault.jpg)](https://www.youtube.com/watch?v=rdN2UWs3a0o)

</details>

---

## Supported Sources

Classifyre ships with **41 built-in connectors** plus a **[Custom Connector SDK](https://docs.classifyre.com/sources/custom/)** (42 source types total) — see the full [Sources documentation](https://docs.classifyre.com/sources/):

| Category | Built-In Sources |
| :--- | :--- |
| **Databases & Warehouses** | PostgreSQL, MySQL, Microsoft SQL Server, Oracle, Snowflake, Databricks, BigQuery, Amazon Redshift, Amazon Athena, Trino / Starburst, Dremio, Apache Hive, ODBC |
| **Lakehouses & Object Storage** | Iceberg REST Catalog, DuckLake, Delta Sharing, S3-Compatible Storage, Azure Blob Storage, Google Cloud Storage, Mounted Folder, Sandbox |
| **NoSQL, Search, Graph & Streaming** | MongoDB, Elasticsearch, OpenSearch, Meilisearch, Neo4j, Apache Kafka |
| **BI, Code & AI Hubs** | Power BI, Tableau, Git Repository, Hugging Face |
| **CRM, Docs & Cloud Drives** | Salesforce, HubSpot, Microsoft Dynamics 365, Attio, Confluence, Jira, Jira Service Management, Microsoft 365, Google Workspace, Dropbox |
| **Extensible** | Custom Connector SDK (Python) for internal APIs and legacy systems |

Missing a source? [Request a connector](https://github.com/classifyre/classifyre/issues/new?template=connector_request.yml) or write to [contact@classifyre.com](mailto:contact@classifyre.com).

---

## How Classifyre Compares

Data governance tools enforce policies in very different ways — some act as metadata catalogs, some push policies down into cloud warehouses, some run as in-process cluster plugins, and Classifyre enforces row filters and column masks inside a self-hosted query and governance layer.

*Capabilities vary by version and deployment tier; the table below summarizes each tool's primary architectural focus.*

| Dimension | Classifyre | Microsoft Purview / Fabric | Immuta | Apache Ranger | Manual SQL Views / DB RLS |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **License & Hosting** | Apache-2.0; self-hosted (Docker, K8s, OpenShift; air-gap ready) | Commercial SaaS (Microsoft cloud) | Commercial SaaS or self-managed K8s | Apache-2.0; self-hosted | Built into existing DBs / dbt |
| **Enforcement Model** | Self-hosted governance & DuckDB query gateway | Metadata catalog + M365 DLP / Fabric OneLake controls | Native policy pushdown into supported cloud warehouses | In-process plugins inside Hadoop/big-data engines | Native database views and row-level policies |
| **Primary Stack** | Heterogeneous on-prem DBs (Postgres, MySQL, Oracle, MSSQL), Iceberg/Delta/Parquet, S3/GCS/Azure, SaaS | Microsoft 365, Azure, Microsoft Fabric / OneLake | Snowflake, Databricks, Starburst, Redshift, BigQuery | HDFS, Hive, HBase, Kafka, Solr, YARN, Trino | Single database or homogeneous warehouse |
| **BI / ODBC & MCP Access** | Built-in personal Postgres/ODBC gateway (Power BI, Excel, Tableau) + user-scoped MCP | Native Power BI / Fabric integration; M365 Copilot controls | Native warehouse clients + agentic/MCP authorization | Handled by underlying query engine (e.g., Trino/Hive) | Direct DB credentials per BI tool or service account |
| **PII & Secret Detection** | Built-in regex, Python, local CPU AI & private LLM detectors | Cloud sensitivity labels, DLP, and automated classifiers | Automated discovery & classification across cloud platforms | External (typically paired with Apache Atlas or custom scanners) | Manual scripts or ad-hoc SQL checks |
| **Access Workflows & Audit** | Group grants via IdP, time-limited clear access, unified SQL read log | M365/Fabric compliance audit & access workflows | Centralized access marketplace, approvals & monitoring | Centralized plugin audit logs (typically via Solr/DB) | Manual tickets, PR reviews & per-DB logs |

### When to Choose an Alternative Instead

* **Choose Microsoft Purview (and Microsoft Fabric) if** your organization is standardized on Microsoft 365, Azure, and Fabric and needs SaaS-managed DLP, document/email sensitivity labeling, and OneLake-native governance. *(Note: Microsoft announced the retirement of standalone Purview Data Governance — Unified Catalog and Data Map — with support ending November 2027 as governance consolidates into Microsoft Fabric's OneLake catalog, while Purview Data Security & Compliance continues.)*
* **Choose Immuta if** most of your analytics live inside Snowflake, Databricks, or Starburst and engineers run heavy native notebooks or warehouse compute directly inside those platforms where native policy pushdown is mandatory — and you prefer a commercial vendor over self-hosted open source.
* **Choose Apache Ranger if** you already operate a Hadoop, Hive, Kafka, or Trino estate at cluster scale and want battle-tested, in-process engine plugins that cache policies locally without introducing a separate query layer.
* **Choose manual SQL views / DB RLS if** you run a single database (such as one PostgreSQL or Snowflake instance) with a small set of roles and static masking rules. Adding a governance platform for a single-DB setup is usually unnecessary overhead.

### Where Classifyre Fits — and Its Honest Trade-offs

Classifyre is built for teams spanning **heterogeneous or on-premises stacks** (PostgreSQL, MySQL, Oracle, MSSQL, Iceberg, Delta, Parquet, object stores, and SaaS sources) who want discovery, dynamic row/column masking, Power BI/Excel/ODBC access, ODCS data contracts, and user-scoped MCP agent access under one Apache-2.0 self-hosted deployment.

Known boundaries to weigh before adopting:

* **Query engine scale:** Cross-source SQL runs in Classifyre's DuckDB query workers. It handles analytical slices up to tens of millions of rows well, but it is not designed to replace petabyte-scale Spark or Snowflake ETL compute.
* **Gateway enforcement vs. native pushdown:** Policies apply to queries routed through Classifyre (SQL workbench, Power BI/Excel/ODBC, shared datasets, and MCP). In production, revoke direct analyst and shared BI logins on underlying databases and restrict network reachability to Classifyre's service principal; if users connect directly to a cloud warehouse outside Classifyre, native warehouse policies still govern those sessions.
* **Ecosystem maturity:** Classifyre is a younger project than Apache Ranger or decade-old commercial vendors, with a smaller third-party partner and plugin ecosystem.

---

## What Classifyre Does

Classifyre integrates cleanly between your existing data estate and the tools your teams already use — without replacing your ETL, IAM, or BI stack:

| Capability | What it does | Docs |
| :--- | :--- | :--- |
| **Connect & detect** | Connect 41 built-in sources plus a custom connector SDK in place. Built-in PII & secret packs plus custom business detectors from regex and Python to local CPU AI extraction models and private LLMs. | [Sources](https://docs.classifyre.com/sources/) · [Detectors](https://docs.classifyre.com/detectors/) |
| **Govern by organisation** | Sync groups from Entra ID, Active Directory, Okta, or any OIDC/SAML directory. Assign owners, stewards, expiring grants, owner-approved access requests, and row-level filters per department or region. | [Access](https://docs.classifyre.com/access/) |
| **Multi-level column & row masking** | Mask sensitive columns as redacted, last four, deterministic hashed pseudonymisation (joins and counts still work), empty, or hidden — enforced inside the query engine on original tables and shared datasets. Admins never get clear data by default. | [Query data & masking](https://docs.classifyre.com/data-query/) |
| **Governed SQL, Power BI, Excel & ODBC** | PostgreSQL-compatible TLS endpoint with personal, expiring, revocable connections for Power BI, Excel, Tableau, DBeaver, and ODBC clients, plus AI agents over MCP inheriting the user's own permissions. | [SQL connections](https://docs.classifyre.com/sql-connections/) · [MCP server](https://docs.classifyre.com/settings/mcp-server/) |
| **Dataset requests & Delta-backed data products** | Business users request combined datasets in plain language or via structured workflows; owners approve and publish live or Delta-backed shared data products whose inherited source masks act as a strict floor. | [Shared datasets](https://docs.classifyre.com/data-query/#shared-datasets) |
| **Data quality, usage & audit trail** | Scheduled quality checks (missing/null/invalid values, duplicates, freshness, detector findings, custom SQL) with Draft → Certified lifecycle and auto-opened findings on failure, live usage & export analytics by tool, policy diffs, and ODCS v3.2 import/export. | [Deployment](https://docs.classifyre.com/deployment/) |

<details>
<summary><strong>Optional: Closed-loop incident response (inquiries, fingerprints, cases &amp; autopilot)</strong></summary>

<br />

When sensitive data or credentials leak, the same connectors and findings also power structured incident response:

| Capability | What it means | Docs |
| :--- | :--- | :--- |
| **Inquiries** | Saved questions that keep surfacing matching findings across scans. | [Inquiries](https://docs.classifyre.com/investigations/inquiry/) |
| **Fingerprints** | Deterministic duplicate and similarity detection that links the same file or entity across systems. | [Fingerprints](https://docs.classifyre.com/duplicates/) |
| **Cases & hypotheses** | Structured workspaces to collect evidence, weigh competing explanations, and record conclusions. | [Cases](https://docs.classifyre.com/investigations/cases/) |
| **Autopilot** | Supervised agents that maintain fingerprints and draft case summaries between scans — logging every step. | [Autopilot](https://docs.classifyre.com/investigations/autopilot/) |

</details>

## How It Connects

```mermaid
flowchart LR
    O["Existing IAM<br/>Entra ID · AD · Okta · Keycloak"] --> P["Governance Layer<br/>groups · row filters · masks"]
    S["40+ & Custom Sources<br/>DBs · Iceberg · Delta · Files"] --> C["Detectors<br/>PII · secrets · regex · local AI · LLM"]
    C --> P
    P --> D["Governed Tables &<br/>Delta Data Products"]
    D --> T["SQL · Power BI · Excel · ODBC · MCP"]
    T --> L["Audit Log & Quality"]
```

1. **Connect & detect.** Read existing sources in place and classify personal data, secrets, and business-specific rules.
2. **Govern.** Map directory groups to workspaces, sources, tables, row filters, and time-limited grants.
3. **Mask.** Enforce multi-level column masking and row filtering inside the query engine — across both source tables and shared datasets.
4. **Query.** Connect Power BI, Excel, Tableau, ODBC clients, SQL workbench, or MCP agents over personal, expiring credentials.
5. **Request & share.** Let business users request new datasets in plain language; owners approve and publish governed live or Delta data products.
6. **Audit.** Track every read, export, permission change, and quality check in one verifiable trail.

Read the full walkthrough in [How Classifyre Works](https://docs.classifyre.com/how-it-works/).

---

## Production Deployment

Deploy to Kubernetes or OpenShift with the official Helm chart. See the production deployment guide for values, secrets management, external PostgreSQL, RBAC, HPA, and PDB configuration.

```bash
helm upgrade --install classifyre \
  oci://registry-1.docker.io/classifyre/classifyre-core \
  -n classifyre --create-namespace \
  -f your-values.yaml
```

Start `your-values.yaml` from [`values-production.example.yaml`](helm/classifyre/values-production.example.yaml), or [`values-openshift.example.yaml`](helm/classifyre/values-openshift.example.yaml) on OpenShift. It must set the address people open (`ingress.host` or `iam.appUrl`). To only try the chart with a bundled database, see [its README](helm/classifyre/README.md#installation).

> Full guides: [Kubernetes](https://docs.classifyre.com/deployment/kubernetes/) · [OpenShift](https://docs.classifyre.com/deployment/openshift/) · [Chart README](https://github.com/classifyre/classifyre/blob/main/helm/classifyre/README.md)

---

## Architecture & Development

Classifyre is a distributed, decoupled platform: a **Web UI** and **API/Orchestrator** form the core stack, while an ephemeral **CLI Runner** handles extraction, detection, and DuckDB query execution. It relies on standard external infrastructure (PostgreSQL, optional S3) you can bring your own instances of. See the [platform components](https://docs.classifyre.com/deployment/) overview.

### Repository Layout

This is a [Turborepo](https://turbo.build/) monorepo managed with [bun](https://bun.sh/).

| Path | Stack | Purpose |
| :--- | :--- | :--- |
| `apps/web` | Next.js 16 · React 19 | The product Web UI |
| `apps/api` | NestJS · Fastify | API, orchestrator, MCP server, and Autopilot harness |
| `apps/cli` | Python · `uv` | The scan & DuckDB query runner (extraction + detection + masking) |
| `apps/documentation` | Docusaurus | Documentation site ([docs.classifyre.com](https://docs.classifyre.com/)) |
| `apps/marketing` | Docusaurus | Marketing site & blog ([classifyre.com](https://www.classifyre.com/)) |
| `packages/schemas` | JSON Schema | Shared source/detector schemas (cross-language) |
| `packages/ui` | shadcn/ui | Shared UI components |

### Local Development

Run the full Helm chart locally on k3d with Skaffold:

```bash
./scripts/dev/create-cluster.sh
./scripts/dev/start.sh
./scripts/dev/web-iam.sh   # run the Web UI in a second terminal
```

Then open [http://localhost:3000](http://localhost:3000) (API on `http://localhost:8811`). Details: [`scripts/dev/README.md`](scripts/dev/README.md) and [`docs/development/skaffold.md`](docs/development/skaffold.md).

```bash
bun install      # install workspace dependencies
bun dev          # run all apps in dev mode
bun build        # build all apps and packages
bun lint         # lint every workspace
```

Target a single app with a Turborepo filter, e.g. `bun --filter web dev` or `bun --filter api test`.

---

## Contributing & Community

Contributions of all kinds — bug reports, new connectors, detectors, docs, and code — are welcome under [Apache-2.0](LICENSE).

1. Fork and create a feature branch from `develop`
2. Follow the code style: `bun lint` must pass, TypeScript strict mode, Python mypy strict
3. Add tests alongside implementation (`.spec.ts` for API, `pytest` for CLI)
4. Run `bun build` from root to verify all apps compile before opening a PR
5. Target `develop`; `main` is the release branch

See [`CONTRIBUTING.md`](CONTRIBUTING.md) and `docs/architecture/PLUGIN_SYSTEM.md` for details.

* **Live Demo:** [showcase.classifyre.com](https://showcase.classifyre.com/)
* **Documentation:** [docs.classifyre.com](https://docs.classifyre.com/)
* **Questions & Ideas:** [GitHub Discussions](https://github.com/classifyre/classifyre/discussions) · [Issues](https://github.com/classifyre/classifyre/issues)
* **Support & Tailoring:** [classifyre.com/support](https://www.classifyre.com/support/) · [contact@classifyre.com](mailto:contact@classifyre.com)
