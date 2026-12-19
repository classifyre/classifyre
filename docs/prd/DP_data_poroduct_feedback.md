Classifyre Data Products: Target Design, Standards Alignment & Phased Delivery Plan

This document defines the target mental model, governance boundaries, Bitol standards alignment (ODPS v1.1.0 + ODCS v3.2.0), and phased development plan for evolving Classifyre Data Products—replacing Shared Datasets and retiring Data Requests in favor of a unified, design-first Data Product workflow.

1. Core Perception & Mental Model (Three Distinct Layers)

To prevent overlapping features and user confusion, Classifyre must draw a hard conceptual boundary between Catalog Assets, Governed Assets, and Data Products. Users should never wonder why they would wrap an already-governed table into a Data Product just to repeat the same metadata.

Layer	What it is in Classifyre	Primary Audience	Standard Representation	Purpose
1. Catalog Asset (Raw / Scanned)	Any table, view, file, or document discovered from a connected source. Queryable if the user has raw source access, protected by baseline masks.	Data engineers, admins, security teams	Internal catalog record	Inventory, discovery, PII detection, and baseline access enforcement.
2. Governed Asset (Contracted Source)	A catalog table elevated with an owner, steward, freshness target, quality rules, and granular column/row masking.	Data stewards, domain engineers, producers	Bitol ODCS v3.2.0 (standalone Data Contract)	A trustworthy, contract-backed upstream building block—not a consumer storefront product.
3. Data Product (Consumer Package)	A versioned, domain-owned analytical package containing transformation logic (live_sql today; dbt/Python/materialized pipelines tomorrow) that exposes one or more curated Output Ports under products.<slug>.<port>.	BI analysts, downstream teams, AI agents (MCP)	Bitol ODPS v1.1.0 + linked ODCS v3.2.0 contracts	Curated consumption: stable, versioned, certified interfaces decoupling consumers from raw database schemas.

Why governed_table Should Be Retired as a Standalone Port Type

Currently, Classifyre supports two Output Port types—live_sql and governed_table—and creates a separate 1:1 backing asset under sourceType = DATA_PRODUCT with its own classifications, masks, row filters, and data quality rules.

⚬ The problem: A Governed Asset already owns an ODCS v3.2 contract, steward, owner, freshness, masking, and quality rules. Wrapping it 1:1 as a governed_table Output Port duplicates governance ownership and blurs the line between catalog tables and Data Products.
⚬ The clean replacement: Retire governed_table as a separate port mode. Standardize Data Products around transformation-backed Output Ports starting with live_sql (and expanding later to materialized SQL, dbt, or Python pipelines).
⚬ Edge case handled naturally: If a domain team legitimately needs to bundle a single already-clean Governed Asset into a multi-port Data Product storefront (e.g., exposing a slimmed 10-column projection under products.finance.invoices), writing SELECT col1, col2 FROM source.invoices in live_sql handles it cleanly under one unified execution model—inheriting the upstream Governed Asset's strict-floor masks automatically without inventing a second governance paradigm.

2. Resolving the Core Design Questions (Industry-Standard Model)

A. Input Ports vs. Raw Dependencies: Should Users Select Them or Derive Them?

Answer: Both—depending on lifecycle stage. Auto-deriving from SQL is right for active products, while explicit selection is needed for design-first drafts.

In Bitol ODPS v1.1.0, inputPorts is an optional product-level array declaring upstream contract dependencies (name, version, contractId, deprecated), while outputPorts[].inputContracts records which specific upstream contracts feed each Output Port. Leading Bitol platforms (such as Entropy Data) treat Input Ports as the union of declared intent and governed access.

Classifyre should support two seamless modes under one unified Input Ports list:

1. Declared Input Ports (Design-First / proposed & draft): Before any SQL exists, the author (a PM, analyst, or engineer) selects candidate Catalog Assets or upstream Data Product Output Ports they want to combine. These appear as declared Input Ports (pointing to the upstream asset's ODCS contractId if governed, or flagged as "Ungoverned Source" if raw).
2. SQL-Derived Input Ports (Implementation / active): The moment a producer writes or edits a live_sql query, Classifyre's SQL parser automatically synchronizes the true Input Ports and populates outputPorts[].inputContracts per port. If the SQL drops a table that was declared in draft, it is cleanly reconciled; if it adds a new table, it triggers the upstream consent check below.

B. Upstream Owner Consent & Removing Data Requests

Answer: Yes—separate Input Port Lineage from Upstream Usage Consent, with policy-based auto-approval for same-group members. This eliminates the standalone Data Requests module completely.

Previously, Data Requests lived as a separate Cases workflow so users without raw-table access could sketch a visual join and route it to a publishing team. Replacing both Shared Datasets and Data Requests with Design-First Data Products + Input Port Consent collapses two heavy workflows into one standard pattern:

1. Anyone can propose a Data Product (status: proposed or draft): Any workspace user with view access can create a Draft Data Product, define its intended audience, sketch Placeholder Output Ports (expected columns and descriptions), and pick desired Input Assets (without ever seeing rows from tables they cannot query).
2. Any authorized producer can claim and build it: A producer assigns an Owning group and implements the live_sql behind the placeholder Output Ports.
3. Automated Upstream Consent Policy (at publish / SQL save time): For every Input Port referenced by the live_sql, Classifyre evaluates ownership and permissions:
  ⚬ Rule 1 — Same Owning Group (Auto-Approved): If the Data Product's Owning group is the same group that owns/stewards the upstream Governed Asset (or already holds an explicit "Auto-approve for Data Products" policy on that asset), the Input Port is automatically approved. Zero friction.
  ⚬ Rule 2 — Cross-Domain / External Owner (Consent Required): If the Data Product uses a Governed Asset owned by a different group (or an asset marked "Requires Owner Consent"), the Input Port enters pending_approval. A lightweight approval request appears directly on the upstream asset's Governance → Consuming Data Products tab (where the upstream owner already manages blocks and monitors 30-day read counts). Until approved, the downstream Output Port stays unpublishable (or Blocked if added in an edit).
  ⚬ Rule 3 — Ungoverned Raw Asset: Follows the Owning group's existing SQL read clearance (with an optional workspace policy toggle: "Allow Data Products to consume ungoverned assets" vs. "Require Governed Assets only for Certified products").
  ⚬ Rule 4 — Permanent Kill Switch: Even after approval, upstream owners retain the fail-closed Block button, immediately halting downstream queries across Browser SQL, SQL Gateway, and MCP.
  ⚬ Strict-Floor Guarantee: Consent grants the Data Product permission to project data through its Output Port under strict-floor mask inheritance—it never grants downstream consumers direct raw-table access.

C. Output Ports: Asset vs. Query Result vs. Interface?

Answer: In Bitol ODPS v1.1 + ODCS v3.2, one Output Port = One Logical Contracted Dataset exposed over One Delivery Protocol (Interface), bound 1:1 to an ODCS Contract.

To keep Classifyre completely aligned with the market without reinventing terminology, enforce these exact rules:

⚬ Output Port = Logical Dataset + Delivery Protocol (type):
  ⚬ Today in Classifyre, every Output Port has type: tables (exposed over the PostgreSQL SQL Gateway at products.<slug>.<port>).
  ⚬ Each Output Port is backed by one transformation (live_sql query today; materialized table/dbt model tomorrow) and governed by one ODCS v3.2 contract (contractId).
⚬ BI Tools, SQL Clients, and MCP Are Consumers—NOT Separate Output Ports:
  ⚬ Power BI, Tableau, DBeaver, psql, Browser SQL, and MCP AI Agents all consume the same tables Output Port. You do not create one Output Port for Power BI and a second Output Port for MCP.
  ⚬ Instead, MCP consumes the Output Port using the ODPS v1.1 / ODCS v3.2 context block (agent instructions, verified SQL examples, semantic business caveats) alongside the user's inherited RBAC and masks.
⚬ When Does One Data Product Have Multiple Output Ports?
  1. Multiple related datasets (queries) in one domain package: e.g., a Sales Data Product exposing orders_line_items (granular query) and orders_daily_summary (aggregated query) under products.sales.*.
  2. Multiple audiences / privacy tiers: e.g., customers_redacted (broad internal analytics) and customers_pii (restricted compliance group).
  3. Future — Multiple delivery protocols (polyglot): Exposing the same logical dataset as type: tables (SQL Gateway), type: files (Parquet/Delta Sharing), type: api (REST), or type: topics (Kafka). Each protocol gets its own Output Port entry pointing to an ODCS contract whose servers block specifies that protocol's endpoint.
⚬ Implementation Agnosticism (Virtual vs. Materialized): Whether an Output Port executes a live_sql view on the fly or reads a materialized table populated by dbt/Python/scheduled SQL is purely an internal execution detail (reflected as physicalType: view vs. table inside the port's ODCS v3.2 contract). The consumer endpoint products.<slug>.<port> stays identical.

3. Architecture & Lifecycle Diagrams

Conceptual Architecture & Bitol Standards Mapping

flowchart LR
    subgraph L1["Layer 1: Catalog & Governed Assets (Upstream Sources)"]
        RAW["Catalog Asset<br/>(Raw Table / Baseline Masks)"]
        GOV["Governed Asset<br/>(Owner, Steward, Freshness, Masks)<br/>ODCS v3.2 Contract"]
        UPDP["Upstream Data Product<br/>Output Port<br/>ODCS v3.2 Contract"]
    end

    subgraph L2["Layer 2: Classifyre Data Product (Bitol ODPS v1.1.0 Manifest)"]
        IP["Input Ports<br/>(Declared in Draft / Auto-Derived from SQL)<br/>+ Upstream Consent & Kill Switch"]
        TX["Internal Transformation Engine<br/>Phase 1-3: live_sql<br/>Phase 4: Materialized SQL / dbt / Python"]
        OP1["Output Port 1 (type: tables)<br/>products.slug.v1.main<br/>Bound to ODCS v3.2 contractId"]
        OP2["Output Port 2 (type: tables)<br/>products.slug.v1.summary<br/>Bound to ODCS v3.2 contractId"]
        MGMT["Management Ports & AI Context<br/>Discovery / Health / Control / MCP Context"]

        IP --> TX
        TX --> OP1
        TX --> OP2
    end

    subgraph L3["Layer 3: Consumption Clients"]
        BI["BI & SQL Clients<br/>(Power BI, Tableau, Excel, psql)"]
        MCP["AI Agents (MCP)<br/>(Reads ODPS/ODCS Context + Queries Port)"]
        DOWN["Downstream Data Product<br/>(Chained Input Port)"]
    end

    RAW -.->|"Reads (Strict-Floor)"| IP
    GOV -->|"contractId + Consent"| IP
    UPDP -->|"contractId + Transitive Floor"| IP

    OP1 --> BI
    OP1 --> MCP
    OP2 --> DOWN
    MGMT -.->|"Metadata & Guidance"| MCP


Design-First Lifecycle & Upstream Consent Flow (Replacing Data Requests)

stateDiagram-v2
    [*] --> Proposed: Any user creates Design-First Product<br/>(Placeholder Output Ports + Desired Inputs)
    Proposed --> Draft: Producer claims & assigns Owning Group<br/>(Writes live_sql + Draft ODCS)
    Draft --> PendingConsent: Cross-domain Governed Asset detected
    Draft --> Active: Same Owning Group / Auto-Approved<br/>(Publish v1.0.0)
    PendingConsent --> Active: Upstream Owner Approves Consent<br/>(Publish v1.0.0)
    PendingConsent --> Draft: Upstream Owner Rejects / Requests Changes
    Active --> Active: Minor/Patch update (v1.1.0) OR<br/>New Major Port Side-by-Side (v2.0.0)
    Active --> Deprecated: Sunset date set + Consumers notified
    Deprecated --> Retired: Zero active consumers / Sunset reached
    Retired --> [*]


4. Complete Gap & Defect Audit (Current State vs. Target State)

Every flaw and gap identified in the current Classifyre Data Products documentation is mapped below to its required resolution.

#	Area	Current State / Defect	Target Standard / Fix
1	Strict Bitol ODPS / ODCS Separation	Docs state ODPS v1.0 export embeds ODCS schema contracts and PostgreSQL SQL Gateway coordinates (products.<slug>.<port>) directly inside outputPorts. This fails strict Bitol JSON Schema validation.	Keep *.odps.yaml strictly schema-valid: outputPorts holds only port identity, type, version, contractId, inputContracts, context, and sbom. Place column schemas and PostgreSQL servers coordinates inside separate ODCS v3.2 files. Export as a ZIP bundle (product.odps.yaml + contracts/<port>.odcs.yaml) or individual YAML downloads.
2	Standard Versions	Targets Bitol ODPS v1.0 and leaves the ODCS version unspecified in Data Products docs.	Upgrade to Bitol ODPS v1.1.0 and ODCS v3.2.0 (matching Classifyre's Governed Asset contracts), unlocking context, deprecated flags on ports, synonyms, sbom, and ${VAR} support.
3	Governed Table Redundancy	governed_table creates a separate 1:1 backing asset under sourceType = DATA_PRODUCT with duplicated governance metadata.	Retire governed_table as a separate port mode; unify around live_sql (with inherited strict-floor metadata and product-level additions only).
4	Input Port Contract Lineage	Auto-derives Input Ports from SQL/table refs, but export docs do not specify emitting upstream contractId on inputPorts or per-port outputPorts[].inputContracts.	Emit inputPorts[].contractId + version for every upstream Governed Asset or chained Output Port, and populate outputPorts[].inputContracts for exact port-to-port lineage. Preserve external/non-SQL inputPorts on ODPS import.
5	Breaking Changes Break Live Consumers	Major (2.0.0) breaking edits are detected and snapshotted, but endpoints use unversioned products.<slug>.<port>, breaking connected BI dashboards and chained live_sql products immediately.	Support coexisting major versions per Output Port (e.g., products.<slug>.<port>_v1 and products.<slug>.<port>_v2, or versioned alias routing where products.<slug>.<port> points to the current default while pinned consumers query _v1).
6	Design-First / Placeholder Ports	Data Requests require publishing a live Data Product or live Output Port, which immediately makes the port queryable and creates a backing asset.	Remove Data Requests; introduce proposed and draft statuses with Placeholder Output Ports (expected schema/description only, no SQL or backing asset until implemented).
7	Upstream Owner Consent	Upstream owners can only Block an Input Port after a Data Product already consumes it.	Add pre-publish Input Port Consent for cross-domain Governed Assets, with automatic approval for same-owning-group assets. Keep the fail-closed Block kill switch.
8	Missing ODPS Blocks (managementPorts & context)	ODPS export includes inputPorts, outputPorts, team, and support, omitting managementPorts and context.	Emit managementPorts (discoverability, observability, control URLs pointing to Classifyre storefront, health API, and governance UI) and context (AI/MCP usage instructions, verified SQL examples, caveats).
9	SLA / Freshness in Health Rollup	SLAs appear under Patch version changes, but Health Rollup only checks lifecycle (retired), blocked inputs, lost upstream access/invalid definitions, and data quality rules.	Wire ODCS v3.2 SLA/freshness checks (including inherited upstream freshness breaches) into Health Rollup (Degraded on SLA breach).
10	Certification Decay	Certification Gate checks are defined to earn the Certified badge, but no rule handles subsequent edits, breaking changes, or health degradation.	Automatically transition Certified to Certification Suspended / Stale if a gate invariant fails (Blocked, Unavailable, Degraded) or a Major (2.0.0) breaking edit is published, requiring re-verification.
11	Producer Blast-Radius & Deprecation	Upstream owners see consuming products, and lifecycle mentions active and retired, but producers lack a unified consumer impact view and a deprecated transition state.	Add a Consumers & Blast-Radius tab on every Data Product (listing chained Data Products, active product-scoped SQL connections, and MCP usage) plus a deprecated state with sunset date and consumer warnings.
12	GitOps / CI Validation	Supports UI/API export and dry-run import (POST /data-products/import-odps?dryRun=true), but lacks bundled ODCS validation and CLI/CI workflow guidance.	Validate exports/imports against official Bitol ODPS v1.1.0 & ODCS v3.2.0 JSON Schemas; expose a CI-friendly bundle dry-run endpoint returning structured schema + security diff reports.
13	Execution & Protocol Extensibility	Limited to live_sql (and governed_table) over PostgreSQL SQL Gateway. Deep chained live_sql products will eventually hit query latency/source load ceilings.	Design the Output Port execution abstraction cleanly now (engine: live_sql) so Phase 4 can plug in materialized_sql, external_dbt, or python (recording ODPS sbom provenance) and non-SQL delivery types (api, files, topics) without changing the ODPS model.

5. Target Bitol Standards Blueprint (ODPS v1.1.0 + ODCS v3.2.0)

Development should treat this pair as the canonical export/import contract. Notice the strict boundary: ODPS owns product identity, ports, lineage, management links, and product-level AI context; ODCS owns physical servers, column schemas, quality, SLAs, and access roles.

File 1: customer-orders.odps.yaml (Bitol ODPS v1.1.0)

apiVersion: v1.1.0
kind: DataProduct
id: 7a9c2e10-4b8d-4f1a-9e2b-1c3d4e5f6a7b
name: Customer Orders
version: 1.0.0
status: active # proposed | draft | active | deprecated | retired
domain: sales
tenant: acme-corp

description:
  purpose: Unified customer order analytics combining CRM accounts and ERP order headers.
  limitations: Excludes cancelled sandbox orders. PII columns follow strict-floor masking.
  usage: Query via SQL Gateway (products.customer_orders.main) or Classifyre MCP.

inputPorts:
  - id: ip-orders
    name: erp_orders
    version: 2.1.0
    contractId: 11111111-aaaa-4bbb-cccc-000000000001 # Upstream Governed Asset ODCS ID
  - id: ip-customers
    name: crm_customers
    version: 1.4.0
    contractId: 22222222-aaaa-4bbb-cccc-000000000002 # Upstream Governed Asset ODCS ID

outputPorts:
  - id: op-main-v1
    name: main
    version: 1.0.0
    type: tables
    deprecated: false
    description: Enriched order-level dataset with customer segment and region.
    contractId: 99999999-ffff-4eee-dddd-000000000001 # Points to File 2 (ODCS v3.2.0)
    synonyms:
      - customer_orders_main
      - sales_orders
    inputContracts:
      - id: 11111111-aaaa-4bbb-cccc-000000000001
        version: 2.1.0
      - id: 22222222-aaaa-4bbb-cccc-000000000002
        version: 1.4.0
    context:
      instructions: Always filter by order_date for aggregations; revenue_eur is net of VAT.
    customProperties:
      - property: classifyre.executionEngine
        value: live_sql
      - property: classifyre.certificationBadge
        value: certified

managementPorts:
  - name: storefront
    content: discoverability
    type: rest
    url: https://classifyre.internal/data-products/customer-orders
  - name: health
    content: observability
    type: rest
    url: https://classifyre.internal/api/data-products/7a9c2e10-4b8d-4f1a-9e2b-1c3d4e5f6a7b/health
  - name: governance
    content: control
    type: rest
    url: https://classifyre.internal/data-products/customer-orders/governance

context:
  instructions: Authoritative sales product for BI dashboards and AI agents. Do not join raw ERP tables directly.

team:
  name: Revenue Data Team
  members:
    - username: anna.mueller@acme.com
      role: owner

support:
  - channel: "#revenue-data"
    url: https://slack.acme.com/archives/C123456


File 2: contracts/main.odcs.yaml (Bitol ODCS v3.2.0 — Linked via contractId)

apiVersion: v3.2.0
kind: DataContract
id: 99999999-ffff-4eee-dddd-000000000001
name: Customer Orders - main
version: 1.0.0
status: active
domain: sales

servers:
  - server: classifyre-sql-gateway
    type: postgres
    host: sql.classifyre.internal
    port: 5433
    database: products
    schema: customer_orders
    description: Product-scoped PostgreSQL SQL Gateway endpoint (products.customer_orders.main)

schema:
  - name: main
    physicalName: products.customer_orders.main
    physicalType: view # Changes to 'table' when materialized in Phase 4
    properties:
      - name: order_id
        logicalType: string
        primaryKey: true
        required: true
      - name: customer_email
        logicalType: string
        classification: pii # Strict-floor inherited from crm_customers
      - name: revenue_eur
        logicalType: number
        description: Net order value in EUR excluding VAT.

slaProperties:
  - property: freshness
    value: 24
    unit: hours

quality:
  - type: sql
    description: Revenue must never be negative.
    query: SELECT COUNT(*) FROM products.customer_orders.main WHERE revenue_eur < 0
    mustBe: 0


6. Phased Development Roadmap & Engineering Instructions

Phase 1: Mental Model Cleanup & Strict Bitol v1.1 / v3.2 Compliance

Goal: Eliminate overlapping product concepts (Shared Datasets and governed_table), lock in the three-layer architecture, and make Classifyre 100% schema-valid against Bitol ODPS v1.1.0 + ODCS v3.2.0.

Instructions for the Development Team:

1. Migrate & Retire Shared Datasets:
  ⚬ Migrate existing Shared Datasets into single-port (main) live_sql Data Products preserving owning group, audience access grants, strict-floor masks, and audit lineage.
  ⚬ Remove "Shared Datasets" navigation/terminology across UI, API docs, and MCP tool descriptions so users encounter only Assets (Catalog / Governed) and Data Products.
2. Retire governed_table Output Port Type:
  ⚬ Remove the Governed Table creation option from Output Ports → Add Output Port.
  ⚬ Convert any existing governed_table ports seamlessly into equivalent live_sql column-projection queries (SELECT <selected_cols> FROM <catalog_table>) so existing consumers at products.<slug>.<port> experience zero downtime.
  ⚬ Keep governance inheritance strictly additive: Output Ports inherit classifications, masks, and glossary terms from upstream sources as a floor, allowing only stricter overrides or product-specific quality/SLA/context additions.
3. Upgrade ODPS / ODCS Serializer & Validator:
  ⚬ Upgrade ODPS export/import from v1.0.0 to apiVersion: v1.1.0, and align linked port contracts explicitly to ODCS v3.2.0.
  ⚬ Strip non-standard embedded schemas and SQL Gateway coordinates out of ODPS outputPorts; move them into the linked ODCS v3.2 schema and servers blocks. Place any Classifyre-specific flags inside customProperties.
  ⚬ Add Bundle Export (GET /data-products/:id/odps?format=bundle returning a ZIP with product.odps.yaml + contracts/<port>.odcs.yaml) alongside standalone ODPS and standalone ODCS downloads.
  ⚬ Emit inputPorts[].contractId + version, outputPorts[].inputContracts, managementPorts (discoverability, observability, control), and product/port context blocks.
  ⚬ Run automated CI validation of Classifyre's exporter against the official Bitol ODPS v1.1.0 and ODCS v3.2.0 JSON Schemas on every build.
4. Wire AI context into MCP:
  ⚬ Add a simple AI & Consumer Context editor (instructions, verified sample queries, business caveats) on the Data Product and each Output Port.
  ⚬ Return this context block in get_data_product and list_data_products MCP tool responses so AI agents stop hallucinating column logic or filters.

Phase 1 Acceptance Criteria:

⚬ Zero references to "Shared Datasets" or governed_table in user-facing UI/docs.
⚬ Every exported ODPS YAML passes official Bitol v1.1.0 JSON Schema validation with zero warnings; every linked contract passes ODCS v3.2.0 validation.
⚬ MCP tools expose context instructions alongside port schemas.

Phase 2: Design-First Data Products, Placeholder Ports & Upstream Consent (Retiring Data Requests)

Goal: Remove the separate Data Requests subsystem completely by allowing anyone to initiate a Design-First Data Product with Placeholder Output Ports, backed by automated or owner-approved Input Port Consent.

Instructions for the Development Team:

1. Implement Full Bitol Lifecycle State Machine:
  ⚬ Support all five Bitol ODPS status values: proposed, draft, active, deprecated, retired.
  ⚬ Display proposed and draft products in a dedicated "In Design / Proposed" storefront filter so producers and domain teams can discover open demand and claim ownership.
2. Build Placeholder Output Ports (Contract-First Mode):
  ⚬ Allow any user with data_product.view (not just data_product.publish) to create a proposed Data Product containing:
    ⚬ Name, Domain, Description (purpose, intended audience, limitations).
    ⚬ Desired Input Ports: Pick from visible Catalog Assets / Governed Assets / existing Data Products (metadata-only picker; never exposes sample rows for tables the user cannot query).
    ⚬ Placeholder Output Ports: Port name, description, and optional target column list (draft ODCS schema) with no SQL query and no backing SQL endpoint yet.
  ⚬ Add a Claim & Build action for users holding data_product.publish: assigns an Owning group, transitions status to draft, and lets the producer attach live_sql (reusing Classifyre's existing visual join canvas or SQL Workbench!) to fulfill each placeholder port.
  ⚬ On publish (draft → active), placeholder ports materialize as queryable endpoints under products.<slug>.<port>, and auto-derived SQL Input Ports replace/reconcile the draft declared list.
3. Build the Input Port Consent Engine:
  ⚬ Add an approval state on each Input Port edge: auto_approved, pending_approval, approved, rejected, or blocked.
  ⚬ Evaluation rules on save/publish:
    ⚬ Upstream asset has no owner/not governed: evaluate owning group's standard table read permission (no owner approval needed unless workspace policy enforces governed-only inputs).
    ⚬ Upstream Governed Asset (or upstream Data Product) owned by the same Owning group (or configured with "Auto-approve internal products"): mark auto_approved.
    ⚬ Upstream Governed Asset (or upstream Data Product) owned by a different group: mark pending_approval and dispatch a Governance notification to the upstream asset's Owner/Steward group.
  ⚬ Extend the upstream asset's Governance → Consuming Data Products card with Approve / Reject actions for pending_approval inputs alongside the existing fail-closed Block button.
  ⚬ Block publishing an Output Port to active while any of its required Input Ports is pending_approval or rejected (allow dry-run SQL preview only for members who already hold read access to those tables).
4. Retire Data Requests:
  ⚬ Deprecate and remove the Data Requests case flow (and *_data_request MCP tools), migrating any open requests into proposed Data Products.
  ⚬ Update MCP tools (create_data_product, add_data_product_output_port) so AI agents can create proposed Data Products with placeholder ports on behalf of business users.

Phase 2 Acceptance Criteria:

⚬ A non-publisher user can propose a Data Product with placeholder Output Ports and locked upstream Governed Assets without seeing any restricted rows.
⚬ Same-group publishing succeeds in one step (auto_approved); cross-domain publishing pauses at pending_approval until the upstream Owner/Steward clicks Approve.
⚬ The standalone Data Requests subsystem is completely removed.

Phase 3: Production Resilience, Safe Versioning & Governance Integrity

Goal: Make Data Products enterprise-safe in production so breaking schema edits never break live BI dashboards, certifications stay trustworthy, and freshness SLAs drive health.

Instructions for the Development Team:

1. Coexisting Major Port Versions:
  ⚬ Adopt Bitol's composite Output Port key (name + major version).
  ⚬ When a producer introduces a breaking change (2.0.0: column removed/renamed/retyped), do not overwrite the live v1 endpoint in place. Instead:
    ⚬ Expose versioned SQL Gateway endpoints side-by-side (e.g., products.<slug>.<port>_v1 and products.<slug>.<port>_v2, while keeping products.<slug>.<port> as a configurable alias pointing to the active default major version).
    ⚬ Mark v1 as deprecated: true (native Bitol ODPS v1.1.0 field) with a sunset date while consumers migrate to v2.
2. Producer Blast-Radius & Consumer Registry:
  ⚬ Add a Consumers tab on every Data Product showing:
    ⚬ All downstream chained live_sql Data Products (direct and transitive).
    ⚬ All active product-scoped SQL Gateway connections and their 30-day query activity.
    ⚬ Recent MCP agent consumption.
  ⚬ Surface a Blast-Radius Warning Modal before publishing a Major (2.0.0) change, deprecating a port, or retiring a product, with optional webhook/in-app notifications to affected consumer groups.
3. SLA / Freshness in Health Rollup:
  ⚬ Evaluate each Output Port's ODCS slaProperties (especially freshness), including transitive upstream Governed Asset freshness violations.
  ⚬ Update Health Rollup so an SLA/freshness breach transitions the port and product to Degraded (with a clear root-cause badge: "Upstream table erp_orders stale > 24h").
4. Certification Decay Rules:
  ⚬ Enforce continuous certification integrity: if a Certified Data Product drops to Blocked, Unavailable, or Degraded, or publishes a Major (2.0.0) breaking edit, automatically transition its badge to Certification Suspended (displaying the exact failed Certification Gate check) rather than showing a misleading green Certified badge.
  ⚬ Allow automatic recovery when transient health (Degraded/Blocked) clears, while requiring explicit re-certification by a data_product.certify holder after Major (2.0.0) schema changes.
5. GitOps / CI Contract Dry-Run:
  ⚬ Extend POST /data-products/import-odps?dryRun=true to accept a full ODPS v1.1 + ODCS v3.2 bundle and return machine-readable breaking-change diffs, strict-floor mask changes, and pending cross-domain consent requirements so engineering teams can wire it into GitHub Actions / GitLab CI.

Phase 3 Acceptance Criteria:

⚬ Publishing a 2.0.0 schema change keeps v1 BI queries and chained live_sql products running uninterrupted until the producer sunsets v1.
⚬ A stale upstream Governed Asset visibly degrades downstream Data Product health and suspends its Certified badge.

Phase 4: Materialized Execution Engines & Polyglot Output Ports (Future Expansion)

Goal: Remove live_sql performance ceilings on deep product chains and expand consumption beyond SQL without changing the Data Product mental model or Bitol YAML contract structure.

Instructions for the Development Team:

1. Pluggable Transformation / Execution Backends:
  ⚬ Keep the Output Port's consumer contract (products.<slug>.<port>) unchanged, while adding execution engine choices behind the port:
    ⚬ live_sql (virtual view — existing default, ODCS physicalType: view).
    ⚬ materialized_sql (Classifyre-managed scheduled refresh writing to governed storage/DuckLake/Iceberg, ODCS physicalType: table).
    ⚬ external_pipeline (populated externally by dbt, Python, or Spark into a registered target table; Classifyre binds the Output Port to that table, tracks upstream Input Ports + ODPS v1.1 sbom provenance links to the Git repo/dbt manifest, and enforces strict-floor masking and Health Rollup).
2. Polyglot Delivery Protocols (Non-SQL Output Ports):
  ⚬ Allow one logical transformed dataset to be exposed through additional standard ODPS type values where needed:
    ⚬ type: files (Delta Sharing bridge / Iceberg REST / Parquet exports for ML & external partners).
    ⚬ type: api (governed REST / GraphQL endpoint enforcing the same strict-floor masks and audit attribution).
    ⚬ type: topics (event streams for operational consumers).
  ⚬ Each protocol exposes its own Output Port entry and ODCS servers block while referencing the same upstream inputContracts and governance policies.

Summary of Immediate Alignment Rules for Product & Engineering

⚬ One Catalog, One Storefront: Raw & Governed Assets live in the Catalog (for engineers/stewards); Data Products live in the Storefront (for BI, downstream teams, and AI/MCP consumers).
⚬ No Redundant Table Wrappers: Governed Assets are inputs (with ODCS v3.2 contracts); Data Products are versioned transformation packages (ODPS v1.1 + linked ODCS v3.2).
⚬ No Separate Request Queue: Demand starts directly as a proposed Data Product with Placeholder Output Ports; cross-domain access is governed by Input Port Consent (auto-approved within the same Owning group).
⚬ Standards Strictness: Never embed non-standard keys inside ODPS outputPorts; validate every release against official Bitol ODPS v1.1.0 and ODCS v3.2.0 JSON Schemas.

Would you like me to draft the updated user-facing Classifyre documentation (index.md, odps-and-contracts.md, ports-and-governance.md) reflecting Phase 1 + Phase 2, or write a concrete database/API specification for the Input Port Consent & Placeholder Output Port states?
