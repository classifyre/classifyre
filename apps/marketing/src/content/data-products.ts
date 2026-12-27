import { localized } from "@site/src/content/localized";

import de from "@site/src/content/texts/de/data-products.json";
import es from "@site/src/content/texts/es/data-products.json";
import it from "@site/src/content/texts/it/data-products.json";
import fr from "@site/src/content/texts/fr/data-products.json";
import sv from "@site/src/content/texts/sv/data-products.json";
import pl from "@site/src/content/texts/pl/data-products.json";

/**
 * Schema-valid Bitol ODPS v1.1.0 Data Product manifest (validated against
 * `apps/api/src/standards/odps-v1.1.0.schema.json`).
 */
export const SAMPLE_ODPS_YAML = `apiVersion: v1.1.0
kind: DataProduct
id: urn:classifyre:data-product:customer_orders
name: Customer Orders
status: active
domain: Commerce
version: 1.0.0
description:
  purpose: Governed customer order metrics for Power BI dashboards, SQL analytics, and AI assistants.
  usage: Regional sales teams, finance analysts, and MCP AI assistants.
  limitations: Interactive BI and AI queries only; not for multi-terabyte batch ETL.
context:
  instructions: Use net_amount_eur for booked revenue. Filter status = 'paid' for settled totals.
  constraints:
    - constraint: Customer emails are deterministically hashed; national IDs are hard-blocked.
team:
  members:
    - username: anna.mueller
      name: Anna Mueller
      role: owner
inputPorts:
  - id: input-crm-customers
    name: crm.public.customers
    contractId: asset:crm-customers-id
  - id: input-erp-orders
    name: erp.public.orders
    contractId: asset:erp-orders-id
outputPorts:
  - id: port-main
    name: main
    type: sql
    version: 1.0.0
    contractId: asset:customer-orders-main-id
    inputContracts:
      - id: asset:crm-customers-id
        version: 1.0.0
      - id: asset:erp-orders-id
        version: 1.0.0
    customProperties:
      - property: classifyre.displayName
        value: Customer Orders
      - property: classifyre.sqlDefinition
        value: SELECT o.order_id, c.email, c.region, o.net_amount_eur, o.status FROM erp.public.orders o INNER JOIN crm.public.customers c ON c.id = o.customer_id
managementPorts:
  - name: catalog
    content: discoverability
    type: rest
  - name: health
    content: observability
    type: rest
  - name: access
    content: control
    type: rest
customProperties:
  - property: classifyre.slug
    value: customer_orders
  - property: classifyre.buildKind
    value: live_sql
  - property: classifyre.badge
    value: certified
  - property: classifyre.healthStatus
    value: healthy
  - property: classifyre.certificationState
    value: active`;

/**
 * Linked Bitol ODCS v3.2.0 Output Port data contract (validated against
 * `apps/api/src/standards/odcs-v3.2.0.schema.json`).
 */
export const SAMPLE_ODCS_YAML = `apiVersion: v3.2.0
kind: DataContract
id: asset:customer-orders-main-id
name: Customer Orders (main)
version: 1.0.0
status: active
domain: Commerce
description:
  purpose: Output port contract for products.commerce.customer_orders.
  usage: Served over Classifyre PostgreSQL TLS gateway and MCP.
servers:
  - server: classifyre
    type: postgresql
    environment: prod
    host: sql.classifyre.internal
    port: 5432
    database: revenue-analytics
    schema: products.commerce
team:
  members:
    - username: anna.mueller
      name: Anna Mueller
      role: owner
schema:
  - name: customer_orders
    physicalName: products.commerce.customer_orders
    physicalType: view
    properties:
      - name: order_id
        logicalType: integer
        physicalType: bigint
        required: true
      - name: email
        logicalType: string
        physicalType: text
        classification: personal
        customProperties:
          - property: access
            value: mask
          - property: maskKind
            value: hash
          - property: accessFrom
            value: classification
      - name: region
        logicalType: string
        physicalType: text
      - name: net_amount_eur
        logicalType: number
        physicalType: numeric
        quality:
          - type: library
            metric: nullValues
            mustBe: 0
      - name: status
        logicalType: string
        physicalType: text
slaProperties:
  - property: latency
    value: 24
    unit: h
    driver: operational`;

export const en = {
  meta: {
    title:
      "Open-Source Data Products Platform (Linux Foundation / Bitol ODPS v1.1 & ODCS v3.2)",
    description:
      "Turn live cross-source SQL and existing dbt, Databricks, or Snowflake Gold tables into versioned, owner-approved Data Products for Power BI, Excel, SQL, and personal-token MCP AI agents — 100% Apache-2.0, enforced at runtime.",
    keywords: [
      "open source data product platform",
      "data products platform",
      "self-hosted data products",
      "governed data products",
      "Linux Foundation Bitol ODPS v1.1",
      "ODCS v3.2 enforcement",
      "govern dbt models as data products",
      "Databricks Snowflake data products governance",
      "personal-token MCP server for data products",
      "AI-ready data products",
    ],
    breadcrumb: "Data Products",
  },
  hero: {
    eyebrow:
      "OPEN-STANDARD DATA PRODUCTS · LINUX FOUNDATION / BITOL ODPS v1.1 + ODCS v3.2",
    h1: "Data Products That Enforce Themselves.",
    lede: "Classifyre is the 100% Apache-2.0 open-source platform that turns both live cross-source SQL and existing dbt, Databricks, Snowflake, or Spark Gold marts into versioned, owner-approved Data Products — with zero pipeline rewrites, zero broken Power BI dashboards, and personal-token MCP for AI agents without copying your data.",
    ctaPrimary: "Deploy with Docker or Helm",
    ctaSecondary: "Read the Docs",
    ctaDemo: "See live demo below",
    ctaShowcase: "Open the live workspace",
    pillars: [
      "Enforced at query time",
      "Zero rewrites: dbt · Databricks · Snowflake",
      "Personal-token MCP (no static keys)",
      "100% Apache-2.0 · LF / Bitol ODPS v1.1",
    ],
  },
  problem: {
    marker: "Why most catalogs fail",
    title: "Passive metadata does not govern a single query.",
    lede: "Most data catalogs and governance vendors sell passive metadata — YAML files, glossary labels, and wiki pages nobody enforces at query time. Standards like ODCS v3.2 and ODPS v1.1 only pay off once the platform executes them live.",
    cards: [
      {
        num: "01",
        title: "Static contracts rot",
        body: "YAML contracts sitting in Git do not stop an analyst or AI agent from querying stale, unmasked, or unapproved data on Tuesday morning.",
      },
      {
        num: "02",
        title: "Siloed pipelines force rewrites",
        body: "Teams should never have to rewrite 500 existing dbt or Databricks Gold tables inside a governance tool just to list them in a storefront.",
      },
      {
        num: "03",
        title: "Fragile dashboards & lying badges",
        body: "One upstream column rename breaks ten executive Power BI dashboards, while stale or broken tables still wear green “Certified” checkmarks.",
      },
    ],
  },
  twoWays: {
    marker: "Build here or build elsewhere",
    title: "Two ways to build. One governed storefront.",
    lede: "Combine live cross-source SQL and externally materialized pipeline tables side by side under the exact same masking floor, owner sign-off, certification gates, and products.<slug>.<port> addressing.",
    liveSql: {
      badge: "BUILT IN CLASSIFYRE · LIVE QUERY",
      title: "Cross-source SQL & visual canvas — zero data movement",
      summary:
        "Join up to 8 databases, lakehouses, and CRMs live in DuckDB without copying data. Ideal for cross-domain analytics, rapid prototyping, and curated business views.",
      bullets: [
        "Visual ER & Result-table contract canvas with bidirectional SQL editing.",
        "Read-only in-app AI canvas chat with line-by-line diffs and reload-safe Undo.",
        "20-row live preview under your own permissions and masks before publishing.",
        "Chain one Data Product on top of another (including on top of External tables).",
      ],
    },
    external: {
      badge: "BUILT ELSEWHERE · DBT / DATABRICKS / SNOWFLAKE / SPARK / AIRFLOW",
      title: "Govern existing Gold marts with zero pipeline rewrites",
      summary:
        "Bind Gold tables already materialized by dbt, Databricks, Snowflake, Spark, or Airflow with explicit column selection (no SELECT *) and serve them through the exact same storefront.",
      bullets: [
        "Zero pipeline rewrites — keep heavy ETL in dbt, Databricks, or Snowflake.",
        "5-hop automatic column-level lineage traces back to upstream source tables and inherits PII masks and Restricted blocks.",
        "Hourly schema-drift checks flag dropped or retyped columns and mark ports Unavailable before Power BI dashboards break silently.",
        "Links straight to your dbt model, notebook, or Git repository via Linux Foundation / Bitol ODPS metadata.",
      ],
    },
    picture: {
      sources: "Your scanned sources",
      liveCore: "Live query",
      liveCoreSub: "Joins sources on every read, no copies",
      guardCore: "Classifyre",
      guardCoreSub: "Guards every read of your table",
      guardMasks: "Masks stay on",
      guardRows: "Row rules per group",
      guardLog: "Every read logged",
      readers: "Your teams' tools",
      readerWorkbench: "SQL workbench",
      readerAgents: "AI agents (MCP)",
      pipeline: "Your pipeline",
      pipelineTable: "Your Gold table",
      liveDescription:
        "Your scanned databases, lakehouses and CRMs are joined by a live query on every read, without copying data. Masks, row rules and the read log apply before anything reaches the SQL workbench, DBeaver, psql, Power BI, Excel, Tableau or AI agents.",
      externalDescription:
        "Your pipeline, such as dbt, Databricks, Spark or Airflow, keeps building its Gold table. Classifyre guards every read of that table with the same masks, row rules and read log, for the same tools.",
    },
    demoCaption:
      "Switch between Live query (visual join canvas) and Built Elsewhere (dbt / Databricks Gold table) — both enforce strict mask floors, block Restricted fields, capture owner sign-off, and publish under products.<slug>.<port>.",
  },
  guarantees: {
    marker: "The 5 production guarantees",
    title: "Governance that executes on every read.",
    lede: "Every guarantee below runs inside Classifyre's query engine, lineage graph, and MCP gateway — never as slideware or manual checklists.",
    jumpLabel: "On this page",
    items: [
      {
        id: "privacy",
        num: "01",
        short: "Unbreakable privacy",
        title: "Unbreakable mask floors & hard-blocked Restricted fields",
        summary:
          "Column masks inherit strictly from upstream sources and can never be weakened by any publisher or admin — and Restricted columns are refused everywhere across SQL and lineage.",
        bullets: [
          "Five join-safe masking modes (redacted, last-four, deterministic hashed pseudonymisation, empty, hidden) travel onto every downstream Data Product as a strict floor.",
          "Restricted columns (national IDs, secrets, regulated fields) are blocked across SELECT, SELECT *, WHERE, JOIN, GROUP BY, HAVING, ORDER BY, CTEs, and upstream lineage without leaking column names.",
          "External tables require explicit column ticks (no SELECT *), with inherited masks and Restricted locks shown right inside the designer.",
        ],
        kind: "screenshot" as const,
        imageSrc: "/marketing/data-products/external-product-designer.webp",
        imageAlt:
          "Classifyre External Data Product designer showing explicit column checkboxes, inherited Personal Data and Sensitive badges, and link to the dbt model",
        caption:
          "External Data Product designer: explicit column selection with inherited upstream classifications and locked sensitive fields.",
      },
      {
        id: "consent",
        num: "02",
        short: "Time-bound consent",
        title: "Transparent, time-bound owner sign-off & approve-by-exception",
        summary:
          "Before a Data Product reads a governed table, the upstream owner sees the exact columns, mask floor, owning team, and consumer groups — and decides with a hard expiry date.",
        bullets: [
          "Time-bound approvals (90 days, 180 days, 1 year, 2 years max, or until withdrawn) with automatic 7-day expiry reminders.",
          "Auto-renews on minor edits, automatically re-asks when new columns are added or when a Data Product moves to another owning team (pausing reads immediately until re-approved).",
          "Delegate routine masked approvals to the Data Product Consent Reviewer agent under 6 hard API guardrails, or pull the instant fail-closed Block switch at any time.",
        ],
        kind: "screenshot" as const,
        imageSrc: "/marketing/data-products/waiting-on-you-consent.webp",
        imageAlt:
          "Classifyre Consuming Data Products approval card showing Partner Deal Pipeline waiting for approval with exact columns used, inherited masks, owning team, and Approve or Reject controls",
        caption:
          "Upstream table owners see exact columns, mask floors, and owning team before approving — and can Block a consuming Data Product immediately.",
      },
      {
        id: "certification",
        num: "03",
        short: "Self-policing trust",
        title: "Self-policing health rollup & live Certification badges",
        summary:
          "Trust badges in Classifyre never lie: when upstream freshness fails or an external schema drifts, health degrades automatically and Certified badges suspend themselves until fixed.",
        bullets: [
          "Upstream freshness breaches or quality failures ripple transitively down chained Data Products with plain-English health causes.",
          "Temporary upstream failures flip Certified → Certified · suspended and auto-restore once healthy again.",
          "Promoting a breaking major version (v2.0.0) to Main — or adding an ungoverned input — flips Certified → Certified · needs review so a human steward must explicitly re-certify.",
        ],
        kind: "demo-plus-shot" as const,
        demoMode: "certification" as const,
        demoCaption:
          "Self-policing Certification: upstream freshness failures suspend the badge automatically (auto-recovering when fixed), while promoting breaking v2.0.0 to Main requires human re-certification.",
        imageSrc: "/marketing/data-products/product-certification-health.webp",
        imageAlt:
          "Classifyre Lifecycle and Certification dialog showing Active lifecycle state and Standard, Promoted, and Certified trust badges",
        caption:
          "Lifecycle & Certification dialog controlling Draft/Active/Deprecated/Retired states and Standard/Promoted/Certified badges.",
      },
      {
        id: "versioning",
        num: "04",
        short: "Zero-downtime v2",
        title: "Zero-downtime breaking changes & blast-radius view",
        summary:
          "Inspect every connected Power BI reader, downstream Data Product, and MCP agent before evolving a schema — then ship v2 side-by-side without breaking Monday-morning dashboards.",
        bullets: [
          "Who uses this blast-radius panel lists 30-day Power BI/SQL connections, MCP reads, and downstream Data Products before you touch a column.",
          "Publish v2.0.0 alongside Main at products.<slug>.<port>_v2_0_0 while existing readers stay safely on v1.0.0.",
          "Promote v2.0.0 to Main in one click when downstream teams are ready, and deprecate old versions with automated sunset warnings (up to 2 years) and scheduled retirement.",
        ],
        kind: "demo-plus-shot" as const,
        demoMode: "versioning" as const,
        demoCaption:
          "Zero-downtime v2 rollout: inspect 30-day blast radius, publish v2.0.0 side-by-side at _v2_0_0, promote to Main, and sunset v1.0.0 cleanly.",
        imageSrc: "/marketing/data-products/product-versions-blast-radius.webp",
        imageAlt:
          "Classifyre Data Product Versions tab showing v2.0.0 Main and v1.0.0 Available alongside the Who uses this 30-day blast-radius panel",
        caption:
          "Versions tab with Main and Available releases side by side plus the Who uses this 30-day consumer impact view.",
      },
      {
        id: "ai-mcp",
        num: "05",
        short: "Personal-token MCP",
        title:
          "AI-ready without static-key leaks: Personal-token MCP + ODPS Context Contracts",
        summary:
          "2026 security audits found 53% of MCP servers rely on static API keys or shared service credentials. Classifyre eliminates static-key MCP risk: every Data Product ships Linux Foundation / Bitol ODPS v1.1 business instructions, caveats, and live health to Claude, ChatGPT, Copilot, and Cursor strictly under the signed-in user's personal bearer token.",
        bullets: [
          "13 Data Products MCP tools (8 read, 5 write) let assistants discover certified products, read full context & caveats, preview queries, and check health/sunset banners automatically.",
          "Zero static API keys or shared service accounts: every assistant authenticates with the employee's personal bearer token and inherits their exact group permissions, row filters, and column masks.",
          "The same Connect a tool dialog issues personal TLS credentials for Power BI, Excel, Tableau, DBeaver, and psql alongside MCP under one audit log.",
        ],
        kind: "screenshot" as const,
        imageSrc: "/marketing/data-products/product-connect-dialog.webp",
        imageAlt:
          "Classifyre Connect a tool dialog showing SQL (psql, JDBC, ODBC, Power BI, URI) and AI agent (MCP) tabs for Regional Revenue",
        caption:
          "Connect a tool dialog: personal TLS credentials for Power BI, psql, JDBC/ODBC, and personal-token AI agents over MCP under one audit log.",
      },
    ],
  },
  lifecycle: {
    marker: "Design-first workflow",
    title: "From idea to Certified Data Product — in four steps.",
    lede: "Replace scattered request spreadsheets and ad-hoc ticket queues with one design-first workflow shared by business analysts, data engineers, and data owners.",
    steps: [
      {
        num: "01",
        title: "Propose",
        body: "Anyone sketches the Data Product they need (inputs + expected columns) on the canvas without seeing restricted rows.",
      },
      {
        num: "02",
        title: "Build & consent",
        body: "A data team claims it, connects a live query or a dbt/Databricks table, and secures time-bound owner sign-off (or auto-approval for safe masked use).",
      },
      {
        num: "03",
        title: "Certify & publish",
        body: "Automated quality, freshness, and lineage checks pass; the product goes live at products.<slug>.<port> with an ODPS v1.1 + ODCS v3.2 contract.",
      },
      {
        num: "04",
        title: "Consume anywhere",
        body: "Analysts connect Power BI, Excel, Tableau, or psql; AI assistants discover and query it via one governed MCP server.",
      },
    ],
    imageAlt:
      "Classifyre Data Products storefront showing Certified Live query products, Built elsewhere dbt tables, Proposed drafts, and Deprecated sunset banners",
    caption:
      "The Data Products storefront brings Proposed drafts, Certified Live query products, Built-elsewhere dbt marts, and sunset notices into one view.",
  },
  standards: {
    marker: "Open standards & zero lock-in",
    title:
      "Native Linux Foundation / Bitol ODPS v1.1.0 & ODCS v3.2.0 — 100% Apache-2.0.",
    lede: "No proprietary metadata jail and no enterprise paywall. Classifyre implements the Linux Foundation AI & Data (Bitol) Open Data Product Standard (ODPS v1.1.0 — distinct from the older Sitra ODPS spec) and Open Data Contract Standard (ODCS v3.2.0). Export full product manifests and linked port contracts as ZIP bundles, validate them in CI, or dry-run import across workspaces via UI, REST API, or MCP.",
    badge: "Validated against official Linux Foundation / Bitol JSON Schemas",
    proof: [
      {
        stat: "July 2026",
        label: "Linux Foundation AI & Data",
        detail:
          "Bitol graduated as a Linux Foundation project stewarding ODPS v1.1 and ODCS v3.2.",
      },
      {
        stat: "Adopt Ring",
        label: "Thoughtworks Tech Radar (Nov 2026)",
        detail:
          "ODCS placed in the Adopt ring (Vol. 35) as the industry standard for data contracts.",
      },
      {
        stat: "1,800+ Orgs",
        label: "82 Countries · Bitol Register",
        detail:
          "Verified cross-industry enterprise adoption across Europe, North America, and APAC.",
      },
    ],
    odpsTitle: "product.odps.yaml",
    odpsSummary:
      "Linux Foundation / Bitol ODPS v1.1.0 Data Product manifest (with AI context)",
    odcsTitle: "contracts/customer_orders.odcs.yaml",
    odcsSummary:
      "Linked Linux Foundation / Bitol ODCS v3.2.0 Output Port contract",
    highlights: [
      "100% Apache-2.0 open source — SSO, masking, Data Products, Bitol ODPS/ODCS, 13 MCP tools, and Kubernetes/OpenShift Helm chart included.",
      "Export single YAML files or full ZIP bundles (product.odps.yaml + contracts/<port>.odcs.yaml) from the UI, REST API, or MCP.",
      "Dry-run import (POST /data-products/import-odps) validates against official Linux Foundation / Bitol JSON Schemas and safely stages unapproved ports as drafts.",
    ],
    deployTitle: "Test locally in 2 minutes. Scale on Kubernetes or OpenShift.",
    deployCta: "Deployment guide",
    docsStandardsCta: "Read ODPS & ODCS docs",
  },
  comparison: {
    marker: "Runtime-enforced vs. metadata-only",
    title: "How Classifyre compares to Data Product & catalog platforms.",
    lede: "Passive metadata catalogs and pure Data Product orchestrators describe YAML contracts without sitting in the query path, while cloud-native silos stop at a single vendor's wall. Classifyre enforces Bitol ODPS v1.1 and ODCS v3.2 live on every SQL, BI, and MCP read.",
    columns: [
      "Platform / Category",
      "Open Source",
      "Bitol ODPS / ODCS",
      "Query-Time Masking",
      "External Binding",
      "Self-Policing & v2",
      "Personal-Token MCP",
    ],
    legend: {
      full: "Full native capability",
      partial: "Partial / cloud-locked / paywalled",
      missing: "Not included",
    },
    rows: [
      {
        vendor: "Classifyre",
        subtitle: "Self-hosted runtime Data Products",
        highlight: true,
        cells: [
          { level: "full" as const, label: "100% Apache-2.0" },
          { level: "full" as const, label: "ODPS 1.1 + ODCS 3.2" },
          { level: "full" as const, label: "Live query + External" },
          { level: "full" as const, label: "5-hop + hourly drift" },
          { level: "full" as const, label: "Auto-suspend + v2" },
          { level: "full" as const, label: "13 tools (user token)" },
        ],
      },
      {
        vendor: "Entropy Data · Witboost",
        subtitle: "Metadata-only Data Product orchestrators",
        highlight: false,
        cells: [
          { level: "partial" as const, label: "CLI-only / Closed" },
          { level: "full" as const, label: "ODPS / ODCS / DPDS" },
          { level: "missing" as const, label: "No query/mask engine" },
          { level: "partial" as const, label: "Metadata / templates" },
          { level: "partial" as const, label: "Scores / CI policies" },
          { level: "full" as const, label: "Remote / Market Plane" },
        ],
      },
      {
        vendor: "DataHub · OpenMetadata",
        subtitle: "Open-source metadata catalogs",
        highlight: false,
        cells: [
          { level: "partial" as const, label: "Core OSS + SaaS" },
          { level: "partial" as const, label: "1-way / partial ODCS" },
          { level: "missing" as const, label: "Passive catalog" },
          { level: "partial" as const, label: "Metadata only" },
          { level: "partial" as const, label: "Assertions only" },
          { level: "full" as const, label: "Catalog MCP" },
        ],
      },
      {
        vendor: "Collibra · Atlan · Alation",
        subtitle: "Enterprise SaaS catalogs",
        highlight: false,
        cells: [
          { level: "missing" as const, label: "Closed SaaS" },
          { level: "partial" as const, label: "Partial ODCS" },
          { level: "partial" as const, label: "Pushdown / extra SKU" },
          { level: "partial" as const, label: "Metadata only" },
          { level: "partial" as const, label: "Manual certs" },
          { level: "full" as const, label: "2026 MCP" },
        ],
      },
      {
        vendor: "Fabric OneLake · Unity Catalog",
        subtitle: "Cloud-native silos (Purview Gov. retiring Nov 2027)",
        highlight: false,
        cells: [
          { level: "partial" as const, label: "Closed / OSS subset" },
          { level: "partial" as const, label: "Proprietary / DQX" },
          { level: "partial" as const, label: "Single vendor wall" },
          { level: "partial" as const, label: "Single-cloud / fed." },
          { level: "partial" as const, label: "Preview / cloud-bound" },
          { level: "partial" as const, label: "Platform-native" },
        ],
      },
    ],
    footnote:
      "Based on public 2026 vendor documentation and independent ODCS/ODPS audits. Microsoft Purview Data Governance (Unified Catalog & Data Map) retires 12 November 2027.",
    links: [
      {
        label: "Microsoft Purview alternative (Nov 2027)",
        href: "/microsoft-purview-alternative/",
      },
      {
        label: "DataHub vs OpenMetadata vs Classifyre",
        href: "/datahub-openmetadata-comparison/",
      },
    ],
  },
  boundaries: {
    marker: "Honest boundaries",
    title: "What Classifyre Data Products do — and what they do not.",
    lede: "Clear architectural boundaries save weeks of POC guesswork. Here is exactly where Classifyre sits in your stack.",
    items: [
      {
        title: "Interactive BI, reporting & AI — not multi-TB batch ETL",
        body: "Live query Data Products run in stateless DuckDB workers for interactive BI, SQL, and AI queries. Keep heavy multi-terabyte batch ETL in dbt, Databricks, or Spark, then govern the materialized Gold output as an External Data Product.",
      },
      {
        title: "Fail-closed blocking governs reads through Classifyre",
        body: "Blocking an upstream table stops all reads through Classifyre immediately (Browser SQL, SQL Gateway, Power BI, and MCP), while external ETL pipelines continue running in their own compute engine until disconnected.",
      },
      {
        title:
          "Join-safe GDPR pseudonymisation, not mathematical anonymisation",
        body: "Deterministic hashed masking preserves joins and distinct counts without exposing raw PII, providing strong GDPR pseudonymisation — not formal k-anonymity or differential privacy.",
      },
      {
        title: "YAML imports never override live workspace security",
        body: "Importing an ODPS or ODCS manifest never grants reader access, weakens inherited column masks, bypasses row filters, or skips upstream owner consent. Security rules always come live from your workspace.",
      },
    ],
  },
  faq: {
    marker: "Buyer FAQ",
    title: "Direct answers for data leaders, architects, and DPOs.",
    lede: "",
    items: [
      {
        q: "What is the difference between a governed table and a Data Product in Classifyre?",
        a: "A governed table (Governed Asset) attaches ownership, classifications, row filters, column masks, and an ODCS v3.2 contract to a single raw source table. A Data Product packages one or more governed tables — either joined live in SQL or built externally in dbt/Databricks/Spark — into a versioned, business-named Output Port at products.<slug>.<port> with time-bound upstream owner consent, strict-floor mask inheritance, self-policing Certification, blast-radius tracking, and an ODPS v1.1 manifest with AI context.",
      },
      {
        q: "Do we have to migrate away from dbt, Databricks, Spark, or Airflow?",
        a: "No. Keep building heavy transformations in dbt, Databricks, Spark, or Airflow. Bind any scanned Gold table as an External Data Product ('Built elsewhere') with explicit column selection: Classifyre traces up to 5 hops of column-level lineage back to upstream sources, inherits masks and Restricted locks automatically, monitors hourly schema drift, and serves the table through the exact same storefront as Live query products.",
      },
      {
        q: "How does Classifyre enforce Bitol ODPS v1.1 and ODCS v3.2 at runtime?",
        a: "Instead of treating YAML as passive documentation, Classifyre generates every ODPS v1.1.0 product manifest and linked ODCS v3.2.0 Output Port contract directly from live workspace state — and executes the column masks, Restricted blocks, row filters, quality rules, and freshness targets inside its DuckDB query engine and MCP gateway on every read. Every export validates against the official Linux Foundation Bitol JSON Schemas.",
      },
      {
        q: "How do AI agents like Claude, ChatGPT, and Copilot query Data Products safely via MCP?",
        a: "Each user connects their AI assistant with a personal MCP bearer token (no shared service accounts). The assistant discovers certified Data Products via 13 built-in MCP tools, reads structured ODPS context instructions, caveats, live health, and certification status, and executes SQL strictly under that signed-in user's group permissions, row filters, and column masks — with every read logged under the MCP channel.",
      },
      {
        q: "What happens when upstream data goes stale or an external table changes schema?",
        a: "Health checks run after every scan, on steward mask changes, and hourly. If an upstream table fails a freshness or quality check, downstream Data Products automatically flip to Degraded and their Certified badge suspends itself to Certified · suspended (auto-recovering when fixed). If an external table drops or retypes a bound column, or traces to a newly Restricted column, the port flips to Unavailable until fixed or republished.",
      },
      {
        q: "How does safe versioning stop breaking changes from crashing Power BI dashboards?",
        a: "Before publishing a breaking change, publishers open the Who uses this blast-radius panel to inspect every Power BI/SQL connection, MCP reader, and downstream Data Product from the last 30 days. Publishing v2.0.0 leaves v1.0.0 as Main by default while serving v2 side-by-side at products.<slug>.<port>_v2_0_0. Once downstream teams validate v2, the publisher promotes it to Main in one click and schedules a deprecation sunset (up to 2 years) for v1.",
      },
      {
        q: "How does upstream owner consent scale without drowning data stewards in tickets?",
        a: "Upstream table owners see the exact requested columns, inherited mask floor, owning team, and consumer groups on a single card and approve with an expiry date (90 days to 2 years). Minor edits never re-ask — only new columns, expiry, or moving a product to a new owning team trigger re-approval. Routine masked-data consent requests can be delegated to the Data Product Consent Reviewer agent under 6 hard API guardrails, reserving human review for unmasked or sensitive exceptions.",
      },
      {
        q: "Is there an Enterprise paywall, or are all Data Product features open source?",
        a: "Every Data Product capability — Live query visual canvas, in-app AI canvas chat, External Data Products (dbt/Databricks/Spark), strict-floor masking, Restricted column blocking, owner consent, Approve-by-Exception agents, safe versioning, Bitol ODPS v1.1 & ODCS v3.2 export/import, SQL/BI gateway, MCP server, and Kubernetes/OpenShift Helm chart — is 100% Apache-2.0 open source with zero per-seat fees.",
      },
    ],
  },
  bottomCta: {
    marker: "Ready to run on your own infrastructure",
    title: "Govern Data Products where your data already lives.",
    lede: "Evaluate locally with one Docker command, read the full 7-page Data Products manual, or ask our engineers about your dbt, Databricks, Snowflake, Power BI, or MCP setup.",
    primary: "Deploy open source",
    secondary: "Read Data Products docs",
    tertiary: "Ask a question",
    showcase: "Open the live workspace",
    caseStudy: "Read the case study",
  },
} as const;

type GuaranteeItem =
  | {
      readonly id: string;
      readonly num: string;
      readonly short: string;
      readonly title: string;
      readonly summary: string;
      readonly bullets: readonly string[];
      readonly kind: "screenshot";
      readonly imageSrc: string;
      readonly imageAlt: string;
      readonly caption: string;
    }
  | {
      readonly id: string;
      readonly num: string;
      readonly short: string;
      readonly title: string;
      readonly summary: string;
      readonly bullets: readonly string[];
      readonly kind: "demo-plus-shot";
      readonly demoMode: "certification" | "versioning";
      readonly demoCaption: string;
      readonly imageSrc: string;
      readonly imageAlt: string;
      readonly caption: string;
    };

type ComparisonCellLevel = "full" | "partial" | "missing";

type ComparisonRow = {
  readonly vendor: string;
  readonly subtitle: string;
  readonly highlight: boolean;
  readonly cells: readonly {
    readonly level: ComparisonCellLevel;
    readonly label: string;
  }[];
};

type Widen<T> = T extends string
  ? string
  : T extends readonly (infer U)[]
    ? readonly Widen<U>[]
    : T extends object
      ? { [K in keyof T]: Widen<T[K]> }
      : T;

export type DataProductsPageCopy = Omit<
  Widen<typeof en>,
  "guarantees" | "comparison"
> & {
  guarantees: Omit<Widen<typeof en.guarantees>, "items"> & {
    items: readonly GuaranteeItem[];
  };
  comparison: Omit<Widen<typeof en.comparison>, "rows"> & {
    rows: readonly ComparisonRow[];
  };
};

export const getDataProductsCopy = localized<DataProductsPageCopy>(en, {
  de,
  es,
  it,
  fr,
  sv,
  pl,
});
