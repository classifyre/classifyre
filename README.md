<div align="center">

<img src=".github/assets/classifyre_icon.png" alt="Classifyre logo" width="96" />

# Classifyre

**Enforced Data Products, row-level security, column masking, and personal-token AI agent (MCP) governance across 41 built-in sources + Custom Python SDK.**  
Turn live cross-source SQL and existing dbt, Databricks, Snowflake, or Spark Gold tables into versioned, contract-enforced Data Products (Linux Foundation / Bitol ODPS v1.1 + ODCS v3.2) for Power BI, Excel, SQL, and MCP — zero pipeline rewrites, zero data migration, 100% Apache-2.0.

[Data Products](https://www.classifyre.com/data-products/) ·
[Live Read-Only Showcase](https://showcase.classifyre.com/) ·
[60-Second Quickstart](#-60-second-quickstart) ·
[Documentation](https://docs.classifyre.com/) ·
[Supported Sources](#supported-sources) ·
[How It Compares](#how-classifyre-compares)

[![License: Apache 2.0](https://img.shields.io/github/license/classifyre/classifyre?style=flat-square&color=blue)](LICENSE)
[![FOSSA Status](https://app.fossa.com/api/projects/custom%2B65857%2Fgithub.com%2Fclassifyre%2Fclassifyre.svg?type=shield&issueType=license)](https://app.fossa.com/projects/custom%2B65857%2Fgithub.com%2Fclassifyre%2Fclassifyre?ref=badge_shield&issueType=license)
[![Release](https://img.shields.io/github/v/release/classifyre/classifyre?sort=semver&style=flat-square&label=release)](https://github.com/classifyre/classifyre/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/classifyre/classifyre/ci.yml?branch=develop&style=flat-square&label=CI&logo=github)](https://github.com/classifyre/classifyre/actions/workflows/ci.yml)
[![Artifact Hub](https://img.shields.io/endpoint?style=flat-square&url=https://artifacthub.io/badge/repository/classifyre)](https://artifacthub.io/packages/helm/classifyre/classifyre-core)
[![LF / Bitol ODPS v1.1 + ODCS v3.2](https://img.shields.io/badge/Standards-LF_%2F_Bitol_ODPS_v1.1_%2B_ODCS_v3.2-0d9488?style=flat-square)](https://docs.classifyre.com/data-products/odps-and-contracts/)
[![MCP Ready](https://img.shields.io/badge/AI_Agents-MCP_Ready-7c3aed?style=flat-square)](https://docs.classifyre.com/settings/mcp-server/)

</div>

---

![Classifyre enforced Data Products, masking, BI/ODBC, and MCP governance demo](.github/assets/demo.gif)

## Why Classifyre?

Most data catalogs sell passive metadata — YAML contracts and wiki pages that nobody enforces at query time — while teams still maintain brittle masked views or pay per-seat SaaS fees. Classifyre sits over the infrastructure you already run so analysts, BI tools, and AI agents query live tables and **enforced Data Products** under one set of runtime rules.

* **Enforced Data Products — Live query & externally built:** Package live cross-source SQL (joining up to 8 systems in place) alongside Gold tables already built in **dbt, Databricks, Snowflake, Spark, or Airflow** (zero pipeline rewrites) in one governed storefront (`products.<slug>.<port>`), with time-bound owner sign-off, zero-downtime v2 versioning, and self-policing Certification that auto-suspends when upstream data drifts or goes stale.
* **Unbreakable RLS, column masking & hard-blocked fields:** Enforce row filters, strict-floor column masks (redacted, last four, joinable salted hash, empty, hidden — never weakened downstream), and hard-blocked Restricted columns across 41 built-in sources + Custom Python SDK (42 source types) without copying or migrating data.
* **AI-ready by design (Personal-token MCP + Context Contracts):** Every Data Product ships with machine-readable business context, live health, and certification state in **Linux Foundation / Bitol ODPS v1.1 / ODCS v3.2** format so Claude, ChatGPT, Copilot, and Cursor query verified metrics via **13 personal-token MCP tools** (no shared static API keys) under the signed-in user's real Entra ID, Okta, Active Directory, or Keycloak permissions.
* **Live BI & spreadsheet access:** Connect Power BI, Excel, Tableau, Metabase, DBeaver, and standard ODBC/PostgreSQL clients directly to governed tables and Certified Data Products over personal, expiring TLS credentials without breaking analyst workflows.
* **Open standards & full control:** Native **Linux Foundation / Bitol ODPS v1.1.0** and **ODCS v3.2.0** import/export, 42 built-in PII types across 10 jurisdictions plus local secret/AI detection (regex, Python, local CPU AI, private LLMs), and 100% **Apache-2.0** self-hosted deployment on Docker, Kubernetes, or OpenShift — zero paywalled governance tiers. Built in Austria to European privacy and security standards (GDPR, EU AI Act Art. 10, EU Data Act, NIS2).

## How It Fits Into Your Stack

| Layer | Without Classifyre | With Classifyre |
| :--- | :--- | :--- |
| **Data Products & contracts** | Passive YAML catalogs, stale Certified badges, broken dashboards | Live query & dbt/Databricks tables enforced at runtime — Bitol ODPS v1.1 + ODCS v3.2, side-by-side v2 versioning, self-policing Certification |
| **BI & Excel access** | Duplicated masked views per database & role | Single policy layer served over PostgreSQL TLS / ODBC / Power BI (`products.<slug>.<port>`) |
| **AI agents (MCP)** | Over-privileged service accounts or hallucinated metrics | Per-user RLS & mask floor inherited via IdP + ODPS context & live health + unified read log |
| **PII & schema drift** | Manual scripts, external SaaS scanners, silent upstream breaks | Local CPU / Python / private LLM detectors + hourly external schema-drift & freshness checks |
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

* **Choose Microsoft Purview (and Microsoft Fabric) if** your organization is standardized on Microsoft 365, Azure, and Fabric and needs SaaS-managed DLP, document/email sensitivity labeling, and OneLake-native governance. *(Note: Microsoft announced the retirement of standalone Purview Data Governance — Unified Catalog and Data Map — with support ending 12 November 2027 and new accounts blocked now, while Microsoft 365 Purview Security & Compliance continues unaffected. See our [Microsoft Purview alternative comparison](https://www.classifyre.com/microsoft-purview-alternative/) for a Fabric-free exit ramp.)* Leaving the Purview catalog before it closes on 12 November 2027? See [Move from Purview](https://docs.classifyre.com/move-from-purview/) and the [checklist](https://docs.classifyre.com/move-from-purview/checklist/).
* **Choose Immuta if** most of your analytics live inside Snowflake, Databricks, or Starburst and engineers run heavy native notebooks or warehouse compute directly inside those platforms where native policy pushdown is mandatory — and you prefer a commercial vendor over self-hosted open source.
* **Choose Apache Ranger if** you already operate a Hadoop, Hive, Kafka, or Trino estate at cluster scale and want battle-tested, in-process engine plugins that cache policies locally without introducing a separate query layer.
* **Choose manual SQL views / DB RLS if** you run a single database (such as one PostgreSQL or Snowflake instance) with a small set of roles and static masking rules. Adding a governance platform for a single-DB setup is usually unnecessary overhead.

### Where Classifyre Fits — and Its Honest Trade-offs

Classifyre is built for teams spanning **heterogeneous or on-premises stacks** (PostgreSQL, MySQL, Oracle, MSSQL, Iceberg, Delta, Parquet, object stores, dbt/Databricks/Spark outputs, and SaaS sources) who want discovery, dynamic row/column masking, runtime-enforced **Bitol ODPS v1.1 Data Products** and **ODCS v3.2 data contracts**, Power BI/Excel/ODBC access, and user-scoped MCP agent access under one Apache-2.0 self-hosted deployment.

Known boundaries to weigh before adopting:

* **Query engine scale:** Live query Data Products and cross-source queries run in Classifyre's DuckDB query workers. They handle interactive BI, reporting, and AI analytical slices up to tens of millions of rows well, and workflows read and build tables of up to 5 GB each, but they are not designed to replace multi-terabyte batch ETL — run heavy compute in **dbt, Databricks, or Spark**, then bind the materialized output as an **External Data Product** (`Built elsewhere`).
* **Gateway enforcement vs. native pushdown:** Policies apply to queries routed through Classifyre (SQL workbench, Power BI/Excel/ODBC, Data Products, and MCP). Blocking an upstream table stops all reads through Classifyre immediately, while external pipelines keep running in their own compute engine until disconnected. In production, revoke direct analyst and shared BI logins on underlying databases and restrict network reachability to Classifyre's service principal; if users connect directly to a cloud warehouse outside Classifyre, native warehouse policies still govern those sessions.
* **Masking semantics:** Column masking provides join-safe GDPR pseudonymisation (redacted, last four, deterministic salted hash, empty, hidden) plus hard-blocked Restricted columns — not mathematical anonymisation against arbitrary external re-identification.
* **Ecosystem maturity:** Classifyre is a younger project than Apache Ranger or decade-old commercial vendors, with a smaller third-party partner and plugin ecosystem.

---

## What Classifyre Does

Classifyre integrates cleanly between your existing data estate and the tools your teams already use — without replacing your ETL, IAM, or BI stack:

| Capability | What it does | Docs |
| :--- | :--- | :--- |
| **Connect & detect** | Connect 41 built-in sources plus a custom connector SDK in place. Built-in PII & secret packs plus custom business detectors from regex and Python to local CPU AI extraction models and private LLMs. | [Sources](https://docs.classifyre.com/sources/) · [Detectors](https://docs.classifyre.com/detectors/) |
| **Govern by organisation** | Sync groups from Entra ID, Active Directory, Okta, or any OIDC/SAML directory. Assign owners, stewards, expiring grants, owner-approved access requests, and row-level filters per department or region. | [Access](https://docs.classifyre.com/access/) |
| **Unbreakable column & row protection** | Mask sensitive columns as redacted, last four, deterministic hashed pseudonymisation (joins and counts still work), empty, or hidden, and hard-block Restricted columns across SQL and lineage. Enforced inside the query engine on source tables and Data Products as a strict floor. Workspace admins read masked too, unless someone grants them more; only tenant admins, owners and stewards read in clear. | [Query data & masking](https://docs.classifyre.com/data-query/) |
| **Governed Data Products (Live query & External)** | Propose, build, and publish versioned Data Products (`products.<slug>.<port>`) from live cross-source SQL (up to 8 sources) or tables already built in dbt, Databricks, Spark, or Airflow — with time-bound owner sign-off, approve-by-exception governance, zero-downtime v2 promotion, and native **Bitol ODPS v1.1 + ODCS v3.2** contracts. | [Data Products](https://docs.classifyre.com/data-products/) · [ODPS & ODCS](https://docs.classifyre.com/data-products/odps-and-contracts/) |
| **Governed BI, SQL & AI agents (MCP)** | PostgreSQL-compatible TLS endpoint with personal, expiring, revocable connections for Power BI, Excel, Tableau, DBeaver, and ODBC clients, plus AI agents (Claude, ChatGPT, Copilot, Cursor) over MCP receiving ODPS business context and live health under the user's own permissions. | [SQL connections](https://docs.classifyre.com/sql-connections/) · [MCP server](https://docs.classifyre.com/settings/mcp-server/) · [Mask data for AI agents](https://docs.classifyre.com/data-query/mask-for-ai-agents/) |
| **Self-policing trust, quality & audit trail** | Scheduled quality, freshness, and external schema-drift checks auto-suspend Certified badges when upstream data breaks; live usage & blast-radius analytics by tool, policy diffs, and full verifiable read audit logs. | [Governance & Trust](https://docs.classifyre.com/data-products/governance-and-trust/) · [Deployment](https://docs.classifyre.com/deployment/) |

<details>
<summary><strong>Incidents: what is wrong, what it affects, how it was resolved</strong></summary>

<br />

When a scan, a workflow or a Data Product keeps failing, or sensitive data turns up where it should not be, one incident brings it together:

| Capability | What it means | Docs |
| :--- | :--- | :--- |
| **Automatic incidents** | Failing scans and workflows, unhealthy Data Products and sudden rises in findings open one incident, which resolves itself when everything works again. | [Automatic incidents](https://docs.classifyre.com/investigations/automatic/) |
| **Incident board** | Affected sources, workflows and Data Products with the evidence, competing explanations and the resolution on one canvas. | [Work an incident](https://docs.classifyre.com/investigations/cases/) |
| **Watches** | Saved questions that keep surfacing matching findings across scans, and can feed them into incidents. | [Watches](https://docs.classifyre.com/investigations/inquiry/) |
| **Duplicates** | The same file or entity in more than one system, found by itself after every scan. | [Duplicates](https://docs.classifyre.com/duplicates/) |
| **Autopilot** | Supervised agents that draft incident summaries between scans — logging every step. | [Agents](https://docs.classifyre.com/agents/) |

</details>

## How It Connects

```mermaid
flowchart LR
    O["Existing IAM<br/>Entra ID · AD · Okta · Keycloak"] --> P["Governance Layer<br/>owners · row filters · masks"]
    S["40+ & Custom Sources<br/>DBs · dbt · Databricks · Lakehouses"] --> C["Detectors<br/>PII · secrets · regex · local AI · LLM"]
    C --> P
    P --> D["Certified Data Products<br/>Live query & External · ODPS v1.1"]
    D --> T["Power BI · Excel · SQL · MCP AI"]
    T --> L["Self-Policing Trust & Audit"]
```

1. **Connect & detect.** Read 40+ existing sources in place and classify personal data, secrets, and column-level lineage.
2. **Govern.** Map directory groups to workspaces, sources, tables, owners, ODCS v3.2 contracts, and row-level filters.
3. **Protect.** Enforce strict-floor column masking and hard-blocked Restricted fields inside the query engine — never weakened downstream.
4. **Package Data Products.** Propose, approve (time-bound owner sign-off), and publish versioned live query or external dbt/Databricks/Spark Data Products (`products.<slug>.<port>`) with Bitol ODPS v1.1 contracts.
5. **Consume safely anywhere.** Connect Power BI, Excel, Tableau, ODBC clients, SQL workbench, or MCP AI agents over scoped personal credentials with live ODPS context.
6. **Self-policing trust & audit.** Monitor freshness, quality, and schema drift with auto-suspending Certification, blast-radius views, and one verifiable read log.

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
* **Support & Contact:** [classifyre.com/support](https://www.classifyre.com/support/) · [contact@classifyre.com](mailto:contact@classifyre.com)
