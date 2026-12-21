# OpenMetadata Data Quality: Positioning, Evolution, OSS vs Collate, and Alternatives (outside view, as of 16 Dec 2026)

Scope note: this file is based on public web sources only (docs, release notes, vendor blogs, GitHub issues, third-party comparison sites). Vendor-authored claims are labelled "[vendor]"; third-party aggregator and review claims are labelled "[3rd-party]". Atlan, DataHub, Monte Carlo and Collate are all commercially interested parties.

## 1. Timeline: when were DQ features introduced (0.9 → 2.1.x)?

### Takeaway
Native tests have been in OpenMetadata since 0.9 (Mar 2022). The main DQ milestones after that were: Incident Manager in 1.3; data diff tests and the Collate anomaly detection launch in 1.5 (Aug–Sep 2024); data contracts in 1.8 (Jun 2025); contract SLAs in 1.10 (Oct 2025); DQ-as-Code (Python SDK) and dimensional tests in 1.11 (Dec 2025); Test Library, test import/export and ODCS 3.1 in 1.12 (Feb 2026); a "Data Quality Revamp" with dynamic sampling in 2.0 (Aug 2026); and DQ dimensions as first-class entities, failure thresholds and grouped incidents in 2.1 (Nov 2026). Several release lines are maintained in parallel: 1.13.x, 2.0.x and 2.1.x all shipped releases in Nov–Dec 2026.

### Cited Findings
**Release cadence and dates (official list, from 1.4 onward)**
- 1.4.0 21 May 2024; 1.5.0 26 Aug 2024; 1.6.0 10 Dec 2024; 1.7.0 15 Apr 2025; 1.8.0 22 Jun 2025; 1.9.0 8 Aug 2025; 1.10.0 8 Oct 2025; 1.11.0 3 Dec 2025; 1.12.1 24 Feb 2026; 1.13.0 8 Jun 2026; 2.0.0 24 Aug 2026; 2.1.0 23 Nov 2026; 2.1.1 25 Nov 2026; 2.0.11 11 Dec 2026 (the newest-dated release); 1.13.7 25 Nov 2026 — [OpenMetadata Product Updates](https://open-metadata.org/product-updates)
- Date discrepancy: the docs release notes give 1.12.1 as 22 Feb 2026, while the product-updates page gives 24 Feb 2026 — [All Releases (docs v2.1.x)](https://docs.open-metadata.org/v2.1.x/releases/all-releases); [Product Updates](https://open-metadata.org/product-updates)

**Pre-1.4 history (secondary source)**
- The first release (mid-2021) had few DQ features. 0.9.0 (March 2022) added the native ability to add tests. Profiling, column-level tests, freshness metrics, data lake tests and the Great Expectations integration followed later — [Atlan, "OpenMetadata Data Quality" (updated 2026-04-22) [3rd-party/competitor]](https://atlan.com/know/openmetadata/data-quality/)
- 1.3 introduced the Incident Manager, described as a place to track DQ incidents, assign tasks and resolve failed tests. It is the central place for handling the resolution flow of failed tests — [OpenMetadata Release 1.3 blog](https://open-metadata.org/blog/openmetadata-release-1-3); [Medium mirror](https://blog.open-metadata.org/openmetadata-release-1-3-ac801834ee80?gi=6f1b74139d67)

**1.5 (Aug 2024)**
- OSS OpenMetadata 1.5 includes "data diff" DQ tests. Collate 1.5, announced 3 Sep 2024, added the following on top:
  - "anomaly detection AI" that learns data patterns and flags spikes and drops;
  - a data freshness test;
  - a Data Quality Dashboard that groups tests by dimension.
  - Source: [Collate 1.5 announcement [vendor]](https://www.getcollate.io/blog/announcing-collate-15)
- Data diff compares two tables to verify that data moved without errors, and alerts can be set on mismatches — [Collate blog: Data Diff in OpenMetadata and Collate [vendor]](https://www.getcollate.io/blog/data-diff-in-openmetadata-and-collate)

**1.8 (22 Jun 2025): data contracts**
- Data contracts were introduced to formalize producer and consumer expectations, and are integrated with Test Suites and the Incident Manager — [Announcing OpenMetadata 1.8](https://open-metadata.org/blog/announcing-openmetadata-1-8)
- Public design discussion of the contract JSON schema — [GitHub issue #21078](https://github.com/open-metadata/OpenMetadata/issues/21078)

**1.10 (8 Oct 2025)**
- Contracts gained machine-readable SLAs, Terms of Service and Security sections. Contract status changed from Active to Approved, which is a breaking change — [Announcing OpenMetadata 1.10](https://blog.open-metadata.org/announcing-openmetadata-1-10-67250f268d3d?gi=a1fbcbfae0f0)

**1.11.0 (3 Dec 2025)**
- "Data Quality as Code": Python tests with two modes:
  - TestRunner, for tables that are already loaded;
  - DataFrameValidator, for checks inside ETL pipelines.
- Results sync to the DQ tab.
- "Data Quality Dimensionality": dimension-level test cases segment results by categorical columns. A Dimensionality tab shows a calendar heatmap, a summary table and impact scores.
- `table2.keyColumns` was added for table diff.
- Breaking change: creating test cases now requires a new `CreateTests` operation on the Table resource.
- Source: [1.11.0 release notes (newreleases mirror of GitHub)](https://newreleases.io/project/github/open-metadata/OpenMetadata/release/1.11.0-release)
- 1.11 notes also mention a badge showing the number of dimensions on a test case — [search result summary of 1.11 release notes; see GitHub releases](https://github.com/open-metadata/OpenMetadata/releases)

**1.12.1 (Feb 2026)**
- Data Quality Test Library: reusable, parameterized SQL test templates created from the UI.
- "Data Diff column and row analysis", labelled Collate.
- A Column Details Panel with a DQ section.
- Test case import/export for bulk operations.
- Timezone-aware freshness tests.
- Snowflake dynamic-table system metrics.
- Data contracts at data-product level, plus ODCS 3.1 import/export.
- MCP tooling for DQ test definitions, test case creation and Root Cause Analysis.
- Source: [All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases)

**1.13.0 (8 Jun 2026)**
- Profiler sampling moved to `profileSampleConfig`, with dynamic and static modes; old sampling fields were removed.
- Explicit metric selection.
- "Top-dimension" controls for dimensional tests.
- Bulk add to logical and bundle suites; the old logical-suite add endpoint is deprecated.
- DQ dashboard widgets and filters by data product, certification, incident status, tier and entity health.
- Data contract references across assets and services.
- Source: [All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases)

**2.0.0 (24 Aug 2026)**
- "Data Quality Revamp": the profiler defaults to Dynamic Sampling instead of 100% row scans, and cardinality distribution is no longer collected by default.
- Breaking: Great Expectations 0.x support was removed (migrate to `~=1.3`), and ingestion moved to Python 3.12.
- Source: [All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases)

**2.0.x patches (Sep–Dec 2026)**
- 2.0.1: "Dynamic Assertion control is hidden in OSS" (#31996).
- 2.0.2: soft delete and restore of test cases.
- 2.0.3: data diff memory bounded on large diffs (#33985); Incident Manager permissions decoupled from Test Case Edit (#32074).
- 2.0.4: a late older result could auto-resolve a newer failure's incident (fixed, #34285); upstream DQ-failure lineage check missed failures with >100 test cases (fixed, #34286).
- 2.0.6: runs no longer report success when tests never completed; ODCS quality rules are saved as linked test cases that run during contract validation.
- 2.0.8: tests can be attached to nested fields.
- 2.0.11: Test Library fixes on strictly typed engines (Athena, BigQuery, Trino).
- Source: [All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases)

**2.1.0 (23 Nov 2026)**
- Failure thresholds as a row count or percentage.
- DQ Dimensions as grouping entities with an API. Seven non-editable system dimensions: Accuracy, Completeness, Consistency, Integrity, SQL, Uniqueness, Validity.
- Run history with duration and errors.
- Grouped Incidents view.
- ODCS import report.
- Alert health status.
- ClickZetta connector supports profiling, DQ and data diff.
- Sources: [All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases); [DQ breaking changes doc](https://docs.open-metadata.org/v2.1.x/deployment/upgrade/breaking-changes/data-quality)
- The GitHub README describes ODCS 3.1 support (contract import/export, schema expectations, quality rules, SLAs) — [GitHub README](https://github.com/open-metadata/openmetadata)

### Inferences
- The DQ area changes quickly and breaks things in places. There were breaking changes in 1.10 (contract status), 1.11 (`CreateTests` permission), 1.13 (sampling config) and 2.0 (GX 0.x removal, sampling defaults). Anyone building on the DQ APIs should pin a version and read the upgrade notes.
- The 2.0.x patch stream contains many correctness fixes to DQ state:
  - aborted runs reported as success;
  - incident auto-resolution races;
  - lineage DQ checks capped at 100 test cases.
- This suggests the DQ, incident and contract integration is functional but was still maturing through late 2026.

### Gaps
- Exact release dates and DQ content of 1.0–1.3, 1.6, 1.7 and 1.9 were not retrieved; the official product-updates page starts at 1.4. The 1.3 release date is not confirmed here.
- When the DQ dashboard first appeared in OSS, as opposed to Collate 1.5, is not confirmed.
- The first appearance of failed-row sampling in OSS was not found.

## 2. What Collate adds on top of OSS for DQ

### Takeaway
The clearest documented Collate-only DQ capability is ML anomaly detection ("Dynamic Assertions"). Release notes show its UI control is hidden in OSS (2.0.1), and the Python dependencies ship as a `collate-ingestion` extra. Collate also markets the following, which are not in OSS:
- an AI "Data Quality Agent" that auto-generates and deploys tests;
- AskCollate, a natural-language interface for DQ status, test creation and RCA (also in Slack);
- "Data Diff column and row analysis";
- leadership dashboards and weekly health reports.

Collate's public pages are vague about the exact split. Its own developer docs say OSS and Collate share "the same core codebase and feature set". I found no public evidence for a Collate "Spark engine" for DQ or "DQ on BI".

### Cited Findings
- 2.0.1 release note: "Collate-only: The Dynamic Assertion control is hidden in OSS (#31996)" — [All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases)
- 1.12.1 release notes label "Data Diff column and row analysis" as Collate — [All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases)

**Anomaly detection / dynamic assertions (Collate docs)**
- Requires the `anomaly-detection` extra of `collate-ingestion`, which pulls in Prophet, scikit-learn, statsmodels, SciPy and cmdstanpy. Since Collate 2.1, self-built ingestion images must install it, or dynamic-assertion tests fail; in 2.0.x the libraries were always installed.
- The system learns from regular profiling ("for example, five weeks").
- The algorithm, minimum history and sensitivity controls are not documented on the setup page.
- Recommended for fluctuating data; manual thresholds are recommended for data with fixed bounds.
- Source: [Collate docs, Set Up Anomaly Detection [vendor]](https://docs.getcollate.io/ai-2-0/how-to-guides/data-quality-observability/anomaly-detection/setting-up)

**Collate DQ product page [vendor]**
- Capabilities listed:
  - AI Quality Agent that generates and deploys test cases from schema and semantic context;
  - Anomaly Detection with seasonality (learning takes "about five weeks");
  - Test Library, Data Diff and Incident Manager;
  - failed sample rows plus auto-generated inspection SQL;
  - lineage overlay of DQ results;
  - dbt and GX result ingestion;
  - AskCollate for DQ, including root cause and Slack;
  - leadership KPI dashboards and weekly health reports;
  - no-code, SQL, YAML and API tests.
- The page does not say which of these are also in OSS.
- Source: [getcollate.io/data-quality](https://www.getcollate.io/data-quality)

**Collate comparison page [vendor]**
- Lists "AI Agents (Documentation, Data Quality, Tier)" ("Auto-document, test, and tier assets, with human-in-the-loop review") under Collate's advanced features.
- Says features like "Conversational AI, AI Analytics, AI Studio" are not in OSS.
- Says OSS suits teams where "Discovery, lineage, and quality cover what you need, without needing automations or agents built on top".
- Source: [Collate vs OpenMetadata comparison [vendor]](https://www.getcollate.io/comparison.md)

**Other Collate statements**
- Collate developer docs: OSS and Collate "share the same core codebase and feature set"; Collate adds "agentic automation, AI analytics, and enterprise governance", plus SLA and support — [Collate comparison (search summary) [vendor]](https://getcollate.io/comparison)
- Collate's "enterprise ready" article: SOC 2 Type II, SCIM and SLAs are commercial guarantees, not OSS; test suites and data contracts are "native to the project" — [Collate learning center [vendor]](https://www.getcollate.io/learning-center/is-openmetadata-enterprise-ready)
- Collate 1.5 (Sep 2024) presented "anomaly detection AI", the freshness test and the DQ dashboard as Collate highlights, while noting that data diff is in OSS 1.5 — [Collate 1.5 [vendor]](https://www.getcollate.io/blog/announcing-collate-15)
- DQ-as-Code also appears in Collate docs, which describe dynamic test generation from metadata and publishing results back — [Collate docs: Data Quality as Code](https://docs.getcollate.io/how-to-guides/data-quality-observability/quality/data-quality-as-code). The same feature is listed in the OSS 1.11.0 release notes — [1.11.0 notes](https://newreleases.io/project/github/open-metadata/OpenMetadata/release/1.11.0-release)

**Third-party claims, which conflict**
- ML anomaly detection is not in OSS — [Data Stack Index [3rd-party]](https://datastackindex.com/data-observability/tools/openmetadata/)
- Learned detection is in Collate — [Bruin blog [3rd-party]](https://getbruin.com/blog/best-data-observability-tools-2026/)
- An OpenMetadata review page describes an anomaly detection system that learns variation and opens incidents, implying OSS — [toolsfordata OpenMetadata [3rd-party]](https://toolsfordata.com/tools/openmetadata/)
- Collate's Dynamic Assertions learn from profiling history; AskCollate can generate DQ tests from a prompt — [toolsfordata Collate [3rd-party]](https://toolsfordata.com/tools/collate/)

**Licensing (unverified)**
- One search-surfaced claim: since Sept 2024 the ingestion framework and connectors are under a "Collate Community License v1.0" rather than Apache 2.0 — [Data Stack Index governance page [3rd-party, unverified]](https://datastackindex.com/data-governance/tools/openmetadata/)

### Inferences
- The OSS/paid boundary for DQ is mostly AI and ML: anomaly detection, test-generation agents, conversational RCA, plus some diff analytics and exec reporting.
- Rule-based tests, test suites, the Test Library, DQ-as-Code, dimensional tests, data diff tests, the Incident Manager and data contracts all appear in OSS release notes.
- Third-party descriptions of OpenMetadata anomaly detection probably conflate Collate with OSS.

### Gaps
- No public row-by-row OSS vs Collate DQ matrix was retrievable: the comparison table uses image checkmarks.
- I found no public source for a Collate "Spark engine" for DQ or for "DQ on BI/dashboards"; these are unverified.
- Whether the Test Library and DQ dashboards are fully OSS or partly Collate is ambiguous. Release notes list the Test Library without a Collate label, but Collate markets it heavily.
- The licensing claim (Collate Community License on ingestion) needs verification against the repo LICENSE files. The source-code researcher should check this.

## 3. Documented ways to set up tests and best practices

### Takeaway
OpenMetadata documents several ways to create tests:
- no-code UI on the table's Data Quality / Profiler tab;
- REST API and Python SDK;
- "Data Quality as Code" (TestRunner and DataFrameValidator, from 1.11);
- the UI Test Library of parameterized SQL templates (1.12);
- CSV-style import/export (1.12);
- ODCS contract import, where quality rules become linked tests (2.0.6);
- ingestion of dbt test results and Great Expectations results (GX ≥1.3 from 2.0).

Documented best practices focus on sampling and partitioning for cost, and on choosing low-cardinality dimensions.

### Cited Findings
- UI path: table-level, column-level and data diff tests are created from the Profiler & DQ tab. Creating tests does not require YAML or JSON. API and Python SDK are available for custom test definitions, suites and cases. Logical suites group tests; executable suites are bound to one table. Tests run manually or via cron-scheduled pipelines — [Atlan [3rd-party]](https://atlan.com/know/openmetadata/data-quality/)
- DQ-as-Code modes (TestRunner, DataFrameValidator); results sync to the DQ tab; failures generate incidents — [1.11.0 notes](https://newreleases.io/project/github/open-metadata/OpenMetadata/release/1.11.0-release); [Collate docs DQ-as-Code advanced usage](https://docs.getcollate.io/how-to-guides/data-quality-observability/quality/data-quality-as-code/advanced-usage)
- Test Library (reusable SQL templates from the UI) and test case import/export — [All Releases, 1.12.1](https://docs.open-metadata.org/v2.1.x/releases/all-releases)
- ODCS quality rules are saved as linked test cases that run during contract validation (2.0.6) — [All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases)
- dbt: dbt test failure messages now populate test case results; dbt compiled-only test results were fixed in 1.13.0 — [All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases)
- dbt failed rows: failed-rows samples are not filled automatically for dbt tests, but can be pushed through the API (open docs issue) — [docs-om issue #873](https://github.com/open-metadata/docs-om/issues/873)
- Great Expectations: 0.x support was removed in 2.0.0; users must move to `~=1.3` — [All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases)

**Best practices from the dimensional validation docs**
- High-cardinality dimensions or large tables without sampling or partitioning make tests much slower, with an estimated 5–10x longer runtime than baseline tests.
- Enable sampling, partition so only recent data is tested, or choose lower-cardinality dimensions.
- Source: [Dimensional validation docs (v1.13.x)](https://docs.open-metadata.org/v1.13.x/how-to-guides/data-quality-observability/quality/dimensional-validation); see also [v2.1.x version](https://docs.open-metadata.org/v2.1.x/how-to-guides/data-quality-observability/quality/dimensional-validation)

**Defaults**
- Since 2.0 the profiler uses Dynamic Sampling by default. Workflows that need cardinality data must enable it explicitly — [All Releases, 2.0.0](https://docs.open-metadata.org/v2.1.x/releases/all-releases)

### Inferences
- In OpenMetadata, tests are metadata entities (definitions, cases, suites) that can be authored several ways and executed by OpenMetadata's own ingestion framework. This differs from DataHub Core, which mainly ingests external results (see section 5).
- Teams that standardize on dbt or GX can keep those tools and surface results in OpenMetadata, but they lose some features. Failed-row samples, for example, are not auto-populated for dbt.

### Gaps
- I did not retrieve the official YAML workflow-config docs for test suites, or the full list of built-in test definitions. Third parties claim "40+ test types" ([search summary of comparison sites](https://atlan.com/openmetadata-vs-datahub/)); this is unverified.
- I found no official "best practices" page beyond sampling and partitioning guidance.

## 4. Known limitations, open issues and complaints

### Takeaway
Public issues cluster around these areas:
- failed-row sample correctness (stale, missing or wrong);
- cost on large tables (table diff runs twice; dimensional tests take 5–10x longer);
- correctness of status and incident state (fixed during 2.0.x);
- per-engine SQL quirks (Trino, BigQuery, Athena, Oracle, MSSQL).

Third parties also note that the Incident Manager lacks MTTD/MTTR reporting.

### Cited Findings
**Failed-row samples**
- The failed-rows sample stays stale after a still-failing test is re-run — [Issue #35081](https://github.com/open-metadata/OpenMetadata/issues/35081)
- Alert notifications can carry the previous run's failed-rows sample and result, because of upload ordering — [Issue #34353](https://github.com/open-metadata/OpenMetadata/issues/34353)
- Test Library (SQL-expression) tests never store failed-rows samples, so the endpoint returns 404; the reporter has about 200 affected tests — [Issue #37594](https://github.com/open-metadata/OpenMetadata/issues/37594)
- A passing `tableCustomSQLQuery` with operator `==` and threshold 0 reports 100% failed rows — [Issue #38561](https://github.com/open-metadata/OpenMetadata/issues/38561)

**Large tables**
- When a table diff fails, the validator diffs the tables a second time to sample failing rows, which is close to a second full pass on large tables — [Issue #34399](https://github.com/open-metadata/OpenMetadata/issues/34399)
- Data diff memory was only bounded on large diffs in 2.0.3 (#33985) — [All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases)
- Dimensional tests take 5–10x longer — [Dimensional validation docs](https://docs.open-metadata.org/v1.13.x/how-to-guides/data-quality-observability/quality/dimensional-validation)

**Other issues and fixes**
- Open feature request to support DQ results and investigation across entity types beyond tables — [Issue #37604](https://github.com/open-metadata/OpenMetadata/issues/37604)
- Docs backlog for 2.1 DQ features (export, bulk edit, failed rows, Test Library, Table Diff) — [docs-om issue #712](https://github.com/open-metadata/docs-om/issues/712)
- Correctness fixes in release notes:
  - runs reported success when tests never completed (2.0.6);
  - a late result auto-resolved a newer incident (2.0.4);
  - lineage missed upstream DQ failures with >100 test cases (2.0.4);
  - a 0% sample silently discarded profiler settings (2.0.4);
  - Trino dimension test `EXPRESSION_NOT_AGGREGATE` error (1.12.3);
  - Test Library failures on Athena, BigQuery and Trino (2.0.11);
  - a custom SQL test ignored the passed/failed row count flag (1.13.0).
  - Source: [All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases)
- Incident Manager is said to lack MTTD/MTTR dashboards and resolution-rate reporting — [toolsfordata OpenMetadata review [3rd-party, unverified]](https://toolsfordata.com/tools/openmetadata/)

**Architecture and operations (vendor-acknowledged)**
- Self-hosting requires ops staffing.
- Pull-based, scheduled ingestion trades off near-real-time propagation.
- Source: [Collate learning center [vendor]](https://www.getcollate.io/learning-center/is-openmetadata-enterprise-ready)
- Active, warehouse-pushdown style DQ is per-connector. New connectors gain "profiling, data quality, and data diff" support release by release (for example ClickZetta in 2.1.0) — [All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases)

### Inferences
- Scheduled, pull-based execution through the ingestion framework (Airflow or the Collate runner) means OSS DQ is batch-oriented, not streaming or near-real-time.
- False-positive management in OSS relies on static thresholds plus the new 2.1 row-count and percentage failure thresholds. Adaptive thresholds (dynamic assertions) are Collate-only.

### Gaps
- No quantitative public benchmarks of DQ execution performance on large tables were found.
- I found no indexed Slack or community threads with user complaints. Public community discussion is thin or not indexed.
- The DQ connector support matrix was not retrieved.

## 5. Comparison with alternatives (DataHub, GX, Soda, dbt tests, Monte Carlo and Bigeye style tools)

### Takeaway
OpenMetadata's distinctive position is that OSS DQ execution (tests, profiler, scheduling), incidents, data contracts (ODCS 3.1), lineage-aware impact and ownership all live in one Apache-licensed platform:
- DataHub OSS mostly *displays* assertion results produced by dbt and GX; native execution, monitoring and anomaly detection are DataHub Cloud features.
- GX Core, Soda Core and dbt tests are validation engines without a catalog, incident manager or contract registry.
- Monte Carlo and Bigeye style tools lead on ML anomaly detection and automated monitors, but are commercial. In the OpenMetadata ecosystem, ML anomaly detection is Collate-only.

### Cited Findings
**DataHub**
- DataHub Cloud Observe runs Freshness, Volume, Custom SQL, Column and Schema assertions natively, and offers ML Anomaly Detection, Monitoring Rules and backfill.
- Active query is limited to Snowflake, Redshift, BigQuery and Databricks.
- Assertions can be ingested from dbt, GX, Snowflake DMFs, SQLMesh, Monte Carlo and ODCS.
- Source: [DataHub Cloud assertions docs [vendor]](https://docs.datahub.com/docs/managed-datahub/observe/assertions)
- OpenMetadata's own comparison claims:
  - DataHub Core imports dbt and GX results, but "execution and monitoring stay in Cloud";
  - DataHub Core contract enforcement, monitoring, circuit breakers and notifications are Cloud-only;
  - OpenMetadata OSS ships tests, profiling, freshness and volume checks, incidents and root-cause workflows, and ODCS 3.1 contracts.
  - Source: [OpenMetadata learning center: OpenMetadata vs DataHub [vendor]](https://open-metadata.org/learning-center/openmetadata-vs-datahub)
- Third-party comparisons disagree on DataHub. Some say assertions and the health dashboard are Cloud-only; others describe native assertions and contracts as core — [Atlan [competitor]](https://atlan.com/openmetadata-vs-datahub/); [Decube](https://www.decube.io/post/open-source-data-catalog-comparison); [fastero](https://fastero.com/blog/datahub-vs-openmetadata-open-source-data-catalogs); [modern-datatools](https://www.modern-datatools.com/compare/datahub-vs-openmetadata)

**Great Expectations, Soda, dbt, Monte Carlo**
- GX: an OSS framework for tailored expectation rules and validation in development workflows. Soda: focused on automated DQ, with AI anomaly detection in its paid tiers. Monte Carlo: commercial, with ML baseline monitors for freshness, volume and schema — [modern-datatools comparisons [3rd-party]](https://www.modern-datatools.com/compare/monte-carlo-vs-great-expectations-vs-soda); [modern-datatools OpenMetadata vs Soda](https://www.modern-datatools.com/compare/openmetadata-vs-soda)
- Monte Carlo argues that open-source observability's limitations "become more pronounced" as checks grow complex — [Monte Carlo blog (Oct 2023, older) [vendor]](https://montecarlodata.com/blog-open-source-data-observability)
- OpenMetadata is a broad platform (discovery, quality, observability, lineage, governance) whose quality checks run as workflows similar to ETL — [modern-datatools Monte Carlo vs OpenMetadata [3rd-party]](https://www.modern-datatools.com/compare/monte-carlo-vs-openmetadata)
- OpenMetadata integrates rather than replaces GX and dbt: it ingests their results and requires GX ≥1.3 from 2.0 — [All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases); [Collate DQ page](https://www.getcollate.io/data-quality)

### Inferences
- For an OSS-only stack, OpenMetadata is the only one of these catalogs that both executes tests and ties the results to incidents, contracts, lineage-based impact and owners without a paid tier.
- The trade-off is that OSS gets no ML or adaptive monitoring. Feature parity with Monte Carlo or DataHub Cloud Observe on automated anomaly detection requires Collate.
- dbt tests, GX and Soda remain useful as engines whose results flow into OpenMetadata. DataHub OSS plays a similar "results sink" role, but without native execution or an incident manager in Core (per OpenMetadata's vendor claim; verify against the DataHub OSS docs).

### Gaps
- No neutral, hands-on benchmark comparing OpenMetadata DQ with Soda, GX or Monte Carlo was found. Most comparisons are vendor or SEO aggregator content.
- The DataHub OSS (Core) assertion capabilities were not verified from DataHub's own OSS docs in this pass; only the Cloud page was read.
- No Bigeye-specific comparison was found.

## 6. Public adoption stories mentioning OpenMetadata DQ

### Takeaway
OpenMetadata's case studies mention DQ usage at VRT, Aspire (6,100+ tests), Carrefour Brazil, Gorgias (dbt-enforced metadata tests) and Intelligaia. All are vendor-published and self-reported.

### Cited Findings
- VRT (Flemish public broadcaster): a self-service DQ loop; a custom DQ alert takes "30 seconds" to set up — [VRT case study [vendor]](https://open-metadata.org/case-study/vrt)
- Aspire: 6,100+ DQ tests tracked in OpenMetadata — [Aspire case study [vendor]](https://open-metadata.org/case-study/aspire)
- Carrefour Brazil: quality seals; lineage used to trace quality upstream and downstream — [Carrefour Brazil [vendor]](https://open-metadata.org/case-study/carrefour-brazil)
- Gorgias: descriptions, tags and tiering enforced through tests in the dbt pipeline, blocking merges — [Gorgias [vendor]](https://open-metadata.org/case-study/gorgias)
- Case-study index (also lists Wix, Yelp, Rakuten, Loggi, Kansai Airports, Thndr); the site claims 3,000+ enterprise deployments — [Case studies index [vendor]](https://open-metadata.org/case-studies); [Collate case studies](https://www.getcollate.io/case-studies)
- Intelligaia credits OpenMetadata DQ with proactive monitoring and faster incident response — [case study index (search summary) [vendor]](https://open-metadata.org/case-studies.md)

### Inferences
- Published adoption evidence for OpenMetadata DQ specifically is thin and anecdotal. Most case studies emphasise discovery, lineage and governance, with DQ as a secondary benefit.

### Gaps
- No independent (non-vendor) adoption reports on OpenMetadata DQ at scale were found.
- No public data was found on how many deployments use DQ, or on OSS vs Collate DQ usage.
