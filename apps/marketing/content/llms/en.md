# Classifyre – Data Governance & Data Products Platform

> Apache-2.0 open-source data governance platform that enforces Linux Foundation / Bitol ODPS v1.1.0 Data Products and ODCS v3.2.0 Data Contracts at query time across 41 built-in connectors + Custom Python SDK (42 source types), 42 PII types across 10 jurisdictions, live queries, Python and Spark workflows, dbt/Databricks/Snowflake tables, metrics and business objects as Apache Ossie files, Power BI, Excel, SQL, and personal-token AI agents over MCP — without copying your data. Built in Austria to European privacy and security standards, deployed worldwide.

Every page of this site as Markdown, in one file: [llms-full.txt](https://www.classifyre.com/llms-full.txt). Each page is also available as Markdown on its own: add `.md` to its path without the trailing slash, e.g. <https://www.classifyre.com/data-products.md>.

Other languages: {{languages}}

## Overview

Classifyre is a self-hosted data governance and Data Products platform (100% Apache-2.0) and BI/AI gateway that integrates with the databases, lakehouses (Iceberg, Delta, Parquet), dbt/Databricks/Spark pipelines, and identity provider an organisation already operates. There is no gated enterprise edition: SSO, roles, row-level security, dynamic column masking, hard-blocked Restricted columns, Data Products built four ways, metrics and business objects (Apache Ossie import/export), time-bound owner consent, self-policing Certification, safe side-by-side versioning, Bitol ODPS v1.1.0 & ODCS v3.2.0 export/import, SQL/BI & MCP gateway, audit logging, and the Kubernetes/OpenShift Helm chart are all Apache-2.0.

Organisations run Classifyre themselves, with their own team or integrator. Questions about a specific setup are welcome at contact@classifyre.com.

## Core capabilities

- **Data Products, built four ways**: Propose, claim, and publish versioned Data Products at `products.<slug>.<port>`. **Live query**: SQL over up to 8 sources, run at every read, drawn on a visual canvas, written by hand, or proposed by the built-in AI. **Workflow**: a Python notebook that reads masked tables and builds result tables, on a schedule or by hand, checked for personal data before anyone can open them. **Workflow on Spark**: the same, with the heavy part on your own Spark. **Built elsewhere**: a table dbt, Databricks, Snowflake, Spark, or Airflow already builds, with explicit columns, 5-hop automatic column lineage, and hourly schema-drift checks. Masks, row rules, approvals, versions, and the read log are the same for all four.
- **Unbreakable Privacy & Hard-Blocked Fields**: Five join-safe column masking modes (redacted, last-four, deterministic hashed pseudonymisation, empty, hidden) inherit strictly onto every downstream Data Product as a floor nobody can weaken. Restricted columns are refused across `SELECT`, `SELECT *`, `WHERE`, `JOIN`, `GROUP BY`, and lineage.
- **Time-Bound Owner Consent & Approve-by-Exception**: Upstream table owners see exact columns, mask floors, owning team, and consumer groups before granting time-bound sign-off (90d–2y / until withdrawn), with re-approval on new columns or team moves, an Approve-by-Exception agent (`Data Product Consent Reviewer`) under 6 hard API guardrails, and an instant fail-closed Block switch.
- **Self-Policing Certification & Zero-Downtime Versioning**: Upstream freshness or quality failures degrade health and automatically suspend `Certified` → `Certified · suspended` until fixed; breaking major versions (`v2.0.0`) run side-by-side at `_v2_0_0` with a 30-day blast-radius view (`Who uses this`) until promoted to Main and require explicit human re-certification (`Certified · needs review`).
- **One Governed Storefront for BI, SQL & MCP AI**: PostgreSQL-compatible TLS endpoint with personal, expiring, revocable connections for Power BI, Excel, Tableau, DBeaver, and psql, plus 15 Data Products MCP tools delivering ODPS business context, caveats, live health, and certification status to Claude, ChatGPT, and Copilot under the signed-in user's exact permissions.
- **Open Standards & Audit Trail**: Native Linux Foundation / Bitol ODPS v1.1.0 Data Product manifests (Bitol graduated LF AI & Data July 2026; Thoughtworks Tech Radar Adopt Nov 2026; 1,800+ adopting orgs) and linked ODCS v3.2.0 Data Contracts validated against official Bitol JSON Schemas, plus a full SQL read log supporting GDPR, EU AI Act Art. 10, EU Data Act, NIS2, and DORA audits.
- **Semantic layer and ontology**: Metrics (a number with its calculation, unit, and owner) are defined once on a Data Product; business objects (Customer, Order, Shop) and their relationships form the ontology. People, reports, and AI agents get the same calculation over the app, REST, and MCP, each with their own rows and masks; when a column a metric needs is masked for the reader, Classifyre returns the reason instead of a number. AI agents can propose metrics, only a person can publish them. Definitions import and export as Apache Ossie (incubating) files: semantic model, ontology, and mapping in version 0.3.0.dev0, plus 0.1.1 for older tools.

## Honest boundaries

- Live-query Data Products are built for interactive BI, reporting, and AI queries, not multi-terabyte batch jobs (use a workflow on your own Spark, dbt, or Databricks for heavy compute; Classifyre then guards the table that comes out).
- Blocking an upstream table stops all reads through Classifyre immediately (Browser SQL, SQL Gateway, Power BI, and MCP), while external ETL pipelines continue running in their own compute engine until disconnected.
- Deterministic hashed masking provides join-safe GDPR pseudonymisation, not formal mathematical anonymisation.
- Importing ODPS/ODCS YAML never grants access, weakens workspace masks, or skips owner consent.
- The semantic layer is not a reasoner: no SPARQL and no facts derived from rules. A metric belongs to one Data Product. The Apache Ossie format is still a draft.

## Key pages (cite these canonical URLs)

- [Data Products](https://www.classifyre.com/data-products/): Build a Data Product four ways (live query, Python workflow, workflow on Spark, or a table dbt/Databricks/Snowflake already builds), its whole life from proposal to retirement, ODPS v1.1 / ODCS v3.2 / Apache Ossie files, a comparison with Snowflake, Databricks, Microsoft and data catalogs, and honest boundaries
- [Semantic Layer and Ontology](https://www.classifyre.com/semantic-layer/): What a semantic layer and an ontology are in plain words, how metrics respect access rights, why AI agents need them, how Classifyre works with Apache Ossie (formerly Open Semantic Interchange), and a comparison with dbt, Cube, Power BI, Snowflake, Databricks, Palantir and others
- [Webhooks](https://www.classifyre.com/webhooks/): Signed webhooks (Standard Webhooks, HMAC-SHA256) for more than 60 events (scans, incidents, access, data reads, Data Products, AI agents) to Slack, Teams, Telegram, Discord or any HTTPS endpoint; up to 8 tries over about 28 hours, replay after an outage, no row values in any message, and a comparison with OpenMetadata, DataHub, Atlan, Collibra, Immuta, Monte Carlo, Databricks, Snowflake and Microsoft Purview
- [How to build a Data Product, with 48 live examples](https://www.classifyre.com/blog/cases/data-products/): Showcase post with a five-minute film and a public workspace
- [Classifyre vs Microsoft Purview](https://www.classifyre.com/microsoft-purview-alternative/): Microsoft Purview Data Governance (Unified Catalog & Data Map) retires 12 Nov 2027 (M365 Security/Compliance unaffected) — Fabric-free, 100% Apache-2.0 exit ramp for SQL Server, Entra ID, and Power BI
- [Home](https://www.classifyre.com/): End-to-end data governance overview
- [Data Access Governance](https://www.classifyre.com/data-access-governance/): How directory groups, row filters, masking, and audit logs work
- [Approve-by-Exception Governance](https://www.classifyre.com/automated-data-governance/): Guarded automated agents for routine masked access, Data Product proposal triage, and quality watchdog workflows
- [Live Showcase & Case Files](https://www.classifyre.com/blog/cases/): Interactive hub of 12 live, read-only showcase workspaces
- [Salesforce Data Governance](https://www.classifyre.com/salesforce-data-governance/): Live Salesforce objects in SQL and BI with masked personal data, row rules, company-specific detectors, read-only setup, and limits
- [CRM Data Governance](https://www.classifyre.com/crm-data-governance/): What Classifyre reads in Salesforce, HubSpot, Dynamics 365, and Attio, and how access rules apply across them
- [DataHub vs OpenMetadata vs Classifyre](https://www.classifyre.com/datahub-openmetadata-comparison/): Commit-pinned 3-archetype comparison (licensing, profiling cost, PII detection, live masked SQL/BI/MCP, and honest boundaries)
- [Delta Sharing vs Classifyre — or both](https://www.classifyre.com/delta-sharing-alternative/): Parquet file vending vs. governed zero-copy SQL sharing with automatic PII masking and fail-closed row filters, tested live; from v0.9.23 Classifyre also reads Delta Shares as a source (PII scan, masking, lineage)
- [Classifyre vs Immuta](https://www.classifyre.com/immuta-alternative/): Balanced architectural comparison, scorecard, strengths & honest limitations
- [Classifyre vs Unity Catalog](https://www.classifyre.com/unity-catalog-alternative/): Databricks-native vs. cross-system open-source governance comparison
- [Supported Sources](https://www.classifyre.com/sources/): Every connector, grouped by kind, each linked to its configuration reference
- [Release notes](https://www.classifyre.com/release-notes/): Every change of every release, from the changelog in the repository
- [Deploy & Self-Host](https://www.classifyre.com/get/): Docker evaluation image and Kubernetes / OpenShift Helm chart
- [Security](https://www.classifyre.com/security/): Self-hosted Apache-2.0 security model, stored data (scan findings & 24h query results on your infra), offboarding windows (<=30d directory-only; <1m identity server), SQL read logging, SECURITY.md, and explicit boundaries (no SOC 2 / ISO 27001 yet)
- [Support & Contact](https://www.classifyre.com/support/): Self-service resources, GitHub issues, and direct engineering questions (community / no-offer)
- [About Classifyre](https://www.classifyre.com/made-in-europe/): Built in Austria, European privacy & security standards, global reach
- [Incidents](https://www.classifyre.com/use-cases/incident-response/): What happens when a source, workflow or Data Product fails: one incident with everything affected, the evidence and the resolution

## Documentation & code

- [Data Products documentation](https://docs.classifyre.com/data-products/)
- [Documentation index for AI assistants](https://docs.classifyre.com/llms.txt)
- [Documentation](https://docs.classifyre.com/)
- [Source code (GitHub, Apache-2.0)](https://github.com/classifyre/classifyre)
- [Live Showcase](https://showcase.classifyre.com/)
