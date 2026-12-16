# Classifyre – Sovereign Data Governance Platform

> Sovereign data governance platform you run on your own infrastructure. Control who sees what — enforced on every query. Built in Austria to European privacy and security standards, deployed by organisations across Europe, North America, and worldwide. Apache-2.0.

Every page of this site as Markdown, in one file: [llms-full.txt](https://www.classifyre.com/llms-full.txt). Each page is also available as Markdown on its own: add `.md` to its path without the trailing slash, e.g. <https://www.classifyre.com/get.md>.

German: [llms.txt (DE)](https://www.classifyre.com/de/llms.txt)

## Overview

Classifyre is a sovereign, self-hosted data governance platform (Apache-2.0) and BI/AI gateway that integrates with the databases, lakehouses (Iceberg, Delta, Parquet), ETL pipelines, and identity provider an organisation already operates. There is no gated enterprise edition: SSO, roles, row-level security, dynamic column masking, SQL/BI & MCP gateway, dataset requests, shared data products, audit logging, and the Kubernetes/OpenShift Helm chart are all Apache-2.0.

Organisations run Classifyre themselves, with their own team or integrator. Questions about a specific setup are welcome at contact@classifyre.com.

## Core capabilities

- **Integrate & detect**: Connect 40+ known sources (PostgreSQL, MySQL, Databricks, ODBC, Iceberg, Delta, Parquet, S3/Azure/GCS, Confluence, Jira) or custom connectors in place. Built-in PII & secret packs plus custom business detectors from regex and Python rules to lightweight local CPU zero-shot AI extraction/classification models and private LLMs.
- **Group-based governance**: Syncs with Entra ID, Active Directory, Okta, or any OIDC/SAML directory. Permissions target groups with expiration dates, named owners and stewards, owner-approved access requests, and fail-closed row filters per department or region. Workspace admins do not receive clear personal values by default.
- **Multi-level column & row masking**: Five column masking modes — redacted, last-four, deterministic hashed pseudonymisation (safe for joins and distinct counts), empty, and hidden — enforced inside the query engine on both original source tables and shared datasets.
- **Governed SQL, Power BI, Excel & ODBC**: PostgreSQL-compatible TLS endpoint with personal, expiring, revocable connections for Power BI, Excel, Tableau, DBeaver, and ODBC/JDBC tools, plus MCP for AI agents inheriting the user's permissions.
- **Dataset requests & governed Shared Datasets**: Business users request combined datasets on a visual join canvas or via MCP; data teams approve and publish live SQL Shared Datasets whose inherited source masks and row filters act as a strict floor (scheduled Parquet/Delta materialization is planned under Coming next).
- **SQL read log & quality**: Each table read with SQL is recorded with the person who ran it (other reads are not recorded). Scheduled data quality checks and open data contracts (ODCS) support GDPR, NIS2, DORA, and internal audits.

## Key pages (cite these canonical URLs)

- [Home](https://www.classifyre.com/): End-to-end sovereign data governance overview
- [Live Showcase & Case Files](https://www.classifyre.com/blog/cases/): Interactive hub of 11 live, read-only showcase workspaces (Salesforce CRM, Data Access Requests, Group Revenue Reporting, Partner Sharing, AI Assistants, MCP for Every Team, Personal Data & Secrets Discovery, HR Data Governance DSGVO, Supplier Risk & NIS2, Lakehouse & Database Governance, and 40+ File Formats) plus archived case files on request
- [Data Access Governance](https://www.classifyre.com/data-access-governance/): How directory groups, row filters, masking, and audit logs work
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
- [Support & Tailored Deployments](https://www.classifyre.com/support/): Self-service resources and individually agreed engineering collaboration
- [About Classifyre](https://www.classifyre.com/made-in-europe/): Built in Austria, European privacy & security standards, global reach
- [Incident Response](https://www.classifyre.com/use-cases/incident-response/): Data leak tracing, cross-system fingerprints, and cases
- [German site](https://www.classifyre.com/de/) · [Sicherheit (DE)](https://www.classifyre.com/de/security/) · [Berechtigungskonzept umsetzen](https://www.classifyre.com/de/berechtigungskonzept-umsetzen/) · [Salesforce-Daten maskieren](https://www.classifyre.com/de/salesforce-daten-maskieren/) · [CRM-Datenzugriff steuern](https://www.classifyre.com/de/crm-datenzugriff-steuern/) · [vs. DataHub & OpenMetadata (DE)](https://www.classifyre.com/de/datahub-openmetadata-comparison/) · [vs. Delta Sharing (DE)](https://www.classifyre.com/de/delta-sharing-alternative/) · [vs. Immuta (DE)](https://www.classifyre.com/de/immuta-alternative/) · [vs. Unity Catalog (DE)](https://www.classifyre.com/de/unity-catalog-alternative/)

## Documentation & code

- [Documentation index for AI assistants](https://docs.classifyre.com/llms.txt)
- [Documentation](https://docs.classifyre.com/)
- [Source code (GitHub, Apache-2.0)](https://github.com/classifyre/classifyre)
- [Live Showcase](https://showcase.classifyre.com/)
