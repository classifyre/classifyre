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
      "Open-Source Data Products Platform: Live Query, Python, Spark or dbt",
    description:
      "Build a Data Product as a live query, a Python workflow, on your own Spark, or from the dbt and Databricks tables you have. The same owners, masks and versions for all of them. Apache-2.0.",
    keywords: [
      "open source data product platform",
      "how to build a data product",
      "data product lifecycle",
      "self-hosted data products",
      "governed data products",
      "dbt models as data products",
      "data products with Apache Spark",
      "Python data product workflow",
      "MCP server for data products",
      "ODPS ODCS data product",
    ],
    breadcrumb: "Data Products",
  },
  hero: {
    h1: "Data Products That Enforce Themselves.",
    lede: "Classifyre is open-source software (Apache-2.0) that you run yourself. A Data Product can be a live query over your databases, a Python workflow, a workflow on your own Spark, or a table that dbt, Databricks or Snowflake already builds. Whatever fills it, the same owner approval, masks, row rules, versions and read log apply: in Power BI, in SQL and for AI agents.",
    ctaShowcase: "Open the live workspace",
    pillars: [
      "Rules apply on every read",
      "Four ways to build, one way to govern",
      "AI agents read with the rights of the person who asks",
      "Open formats: ODPS, ODCS and Apache Ossie",
    ],
  },
  ways: {
    title: "Four ways to build. One way to govern.",
    lede: "SQL if you can. Python when SQL is not enough. Spark when one machine is not enough. And the table you already have, if somebody builds it.",
    label: "Choose how it is built",
    sceneLabel:
      "Four ways to fill the same steel tin. A live query pulls it full through cables from three systems and empties it again. A workflow is a machine that runs Python and pushes the tin out. On Spark, the same machine runs on three spark plugs. A tin built elsewhere comes out of a container and gets its label here.",
    fresh: "How fresh",
    take: "Best for",
    example: "In the showcase",
    docs: "How it works",
    items: [
      {
        id: "live_sql",
        name: "Live query",
        sign: "New on every read",
        say: "SQL over your databases, lakehouses and CRMs. It runs each time somebody reads, and copies nothing. Draw the joins on a canvas, type the SQL or ask the built-in AI: canvas and SQL follow each other.",
        fresh: "As fresh as the sources.",
        take: "Joins and totals over data Classifyre already scans.",
        example:
          "Orders per month in euros, at the exchange rate of the day. Another one joins eight systems in one query.",
        path: "/data-product-examples/data-products?built=live_sql&sort=name",
        href: "https://docs.classifyre.com/data-products/visual-builder-and-ai/",
      },
      {
        id: "workflow",
        name: "Workflow",
        sign: "New after every run",
        say: "Python builds the table, on a schedule or when you start it. It reads your tables with the masks on, and the result is checked for personal data before anybody can open it.",
        fresh: "As fresh as the last run.",
        take: "Forecasts, simulations and plans: what SQL cannot do.",
        example:
          "Will the money last? The workflow plays 10,000 versions of the next 13 weeks. In 5.78 % of them the credit line is needed.",
        path: "/data-product-examples/data-products?built=workflow&sort=name",
        href: "https://docs.classifyre.com/data-products/workflow-data-products/",
      },
      {
        id: "workflow_spark",
        name: "Workflow on Spark",
        sign: "New after every run",
        say: "The same workflow, with the heavy part done by the Spark you already run. A large table goes in, a small one comes out, and you choose where it is kept.",
        fresh: "As fresh as the last run.",
        take: "Joins and totals over tables too large for one machine.",
        example:
          "Where do visitors give up? 95,000 clicks of a web shop become one small table: 30,000 visits, 6,754 with a cart, 2,508 that bought.",
        path: "/data-product-examples/data-products?built=workflow&sort=name",
        href: "https://docs.classifyre.com/data-products/workflow-data-products/",
      },
      {
        id: "external",
        name: "Built elsewhere",
        sign: "New when your pipeline ran",
        say: "dbt, Databricks, Snowflake, Airflow or a nightly file already builds the table? Keep it. You choose the columns readers get, and Classifyre guards every read. It follows columns back to their source and notices when one disappears.",
        fresh: "As fresh as your pipeline.",
        take: "Transforms you already have in dbt, Databricks or Snowflake.",
        example:
          "Spend per supplier and month: dbt keeps building the table, readers get it with an owner, a version and masks.",
        path: "/data-product-examples/data-products?built=external&sort=name",
        href: "https://docs.classifyre.com/data-products/external-data-products/",
      },
    ],
    film: "Watch all four in the film (5 minutes)",
    picture: {
      sources: "Your sources",
      liveCore: "Live query",
      liveCoreSub: "Joins your tables on every read",
      guardCore: "Classifyre",
      guardCoreSub: "Guards every read of the table",
      guardMasks: "Masks stay on",
      guardRows: "Row rules",
      guardLog: "Every read logged",
      readers: "Who reads it",
      readerWorkbench: "SQL workbench",
      readerAgents: "AI agents (MCP)",
      pipeline: "Your pipeline",
      pipelineTable: "The table it builds",
      liveDescription:
        "Your scanned sources are joined by the SQL on every read. Masks, row rules and the read log apply before anything reaches the SQL workbench, DBeaver, psql, Power BI, Excel, Tableau or AI agents.",
      externalDescription:
        "Your pipeline, such as dbt, Databricks, Snowflake, Spark or Airflow, builds one table on its own schedule. Classifyre guards every read of that table with masks, row rules and the read log, for the same readers.",
    },
    flow: {
      title: "Your workflow",
      read: "Reads, always masked",
      run: "Runs your Python",
      runSpark: "Runs on your Spark",
      check: "Checked for personal data",
      table: "The table it builds",
      description:
        "A workflow reads your sources with masks on, runs your Python and builds a table. The table is checked for personal data before anyone can open it. Classifyre guards every read of it, for the same readers.",
      sparkDescription:
        "A workflow reads your sources with masks on, runs on your own Spark and builds a table. The table is checked for personal data before anyone can open it. Classifyre guards every read of it, for the same readers.",
    },
  },
  lifecycle: {
    title: "From the first wish to the last day.",
    lede: "Publishing is only the middle. Somebody has to agree to a Data Product, somebody reads it, it changes, and one day it ends.",
    steps: [
      {
        num: "01",
        title: "Propose",
        body: "Anyone can sketch the table they need: where it comes from and which columns it has. A data team picks the proposal up.",
      },
      {
        num: "02",
        title: "Build and approve",
        body: "The team builds it in one of the four ways. The owner of every table in it sees which columns are used, and agrees for a limited time.",
      },
      {
        num: "03",
        title: "Check and certify",
        body: "Quality, freshness and origin are checked before it gets the certificate. When a rule fails later, the certificate suspends itself.",
      },
      {
        num: "04",
        title: "Read anywhere",
        body: "One address for Power BI, Excel, SQL and AI agents. Everybody gets the rows and masks that are meant for them, and every read is in the log.",
      },
      {
        num: "05",
        title: "Change",
        body: "Version 2.0 stands beside 1.0 until everybody has moved. Before you touch anything, you see who still reads the old one.",
      },
      {
        num: "06",
        title: "Retire",
        body: "The old one gets a last day and a successor. Its readers are told at once and again a week before. Then it closes by itself.",
      },
    ],
  },
  problem: {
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
  guarantees: {
    title: "Five questions a table cannot answer.",
    lede: "Whichever way it was built, a Data Product has an answer to each of them, and Classifyre applies it on every read.",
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
          "15 Data Products MCP tools (9 read, 6 write) let assistants discover certified products, read full context & caveats, preview queries, and check health/sunset banners automatically.",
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
  semantic: {
    title: "The same number in every report.",
    lede: "A Data Product can carry metrics. How the refund rate is calculated is written down once, next to the data. Reports, people and AI agents get the same answer, or an honest reason why there is none.",
    question: "Refund rate, from the same three tables",
    wrong: "14.9 %",
    wrongSay: "An order with three articles counts its refund three times.",
    right: "5.8 %",
    rightSay: "The metric counts every refund once.",
    cta: "Semantic layer and ontology",
    docs: "Metrics in the docs",
  },
  standards: {
    title: "Three open formats. Nothing to lock you in.",
    lede: "What you build can leave with you. The product, its contracts and its metrics are plain files in open formats, checked against the official schemas.",
    proof: [
      {
        stat: "ODPS 1.1",
        label: "The product.",
        detail:
          "Its owner, what goes in, what comes out, and how to use it. A Linux Foundation standard, kept by the Bitol project.",
      },
      {
        stat: "ODCS 3.2",
        label: "Its contracts.",
        detail:
          "Columns, quality and freshness of every table. In the Adopt ring of the Thoughtworks Technology Radar since November 2026.",
      },
      {
        stat: "Ossie 0.3",
        label: "Its metrics.",
        detail:
          "What the numbers mean and how they are calculated. Apache Ossie is incubating, and the format is still a draft.",
      },
    ],
    odpsTitle: "product.odps.yaml",
    odpsSummary:
      "Linux Foundation / Bitol ODPS v1.1.0 Data Product manifest (with AI context)",
    odcsTitle: "contracts/customer_orders.odcs.yaml",
    odcsSummary:
      "Linked Linux Foundation / Bitol ODCS v3.2.0 Output Port contract",
    highlights: [
      "Download one file or all of them as a ZIP: in the app, over REST or through an AI agent.",
      "Import a file as a trial first. You see what would change before anything does.",
      "An import never gives anybody access and never takes a mask off.",
    ],
    docsStandardsCta: "Read ODPS & ODCS docs",
  },
  comparison: {
    title: "Who does what.",
    lede: "Cloud platforms do most of this inside their own walls. Catalogs describe your data, but queries go past them. Classifyre builds, guards and serves, over the systems you already have.",
    columns: [
      "Platform",
      "Open source",
      "Builds the table",
      "Masks on every read",
      "From approval to last day",
      "Metrics",
      "Open formats",
    ],
    rows: [
      {
        vendor: "Classifyre",
        cells: [
          { level: "full" as const, label: "Apache-2.0, all of it" },
          { level: "full" as const, label: "SQL, Python, your Spark, dbt" },
          { level: "full" as const, label: "Across 40+ kinds of sources" },
          { level: "full" as const, label: "Approval, versions, end date" },
          { level: "full" as const, label: "Metrics and business objects" },
          { level: "full" as const, label: "ODPS, ODCS, Ossie" },
        ],
      },
      {
        vendor: "Snowflake",
        cells: [
          { level: "missing" as const, label: "Closed" },
          { level: "partial" as const, label: "Inside Snowflake" },
          { level: "partial" as const, label: "Inside Snowflake" },
          { level: "partial" as const, label: "Listings with access requests" },
          { level: "full" as const, label: "Semantic views" },
          { level: "partial" as const, label: "Reads Ossie 0.1.1" },
        ],
      },
      {
        vendor: "Databricks",
        cells: [
          { level: "partial" as const, label: "Parts of Unity Catalog" },
          { level: "partial" as const, label: "Inside Databricks" },
          { level: "partial" as const, label: "Through Databricks" },
          { level: "partial" as const, label: "Domains, certified tables" },
          { level: "full" as const, label: "Metric views" },
          { level: "partial" as const, label: "Ossie with a converter" },
        ],
      },
      {
        vendor: "Microsoft Fabric",
        cells: [
          { level: "missing" as const, label: "Closed" },
          { level: "partial" as const, label: "Inside Fabric" },
          { level: "partial" as const, label: "Inside OneLake" },
          { level: "partial" as const, label: "Domains, endorsed items" },
          { level: "full" as const, label: "Power BI semantic models" },
          { level: "partial" as const, label: "Ossie with a converter" },
        ],
      },
      {
        vendor: "DataHub · OpenMetadata",
        cells: [
          { level: "partial" as const, label: "Open core, paid cloud" },
          { level: "missing" as const, label: "Describe, do not build" },
          { level: "missing" as const, label: "Not in the way of a query" },
          { level: "partial" as const, label: "Owners, contracts, tests" },
          { level: "partial" as const, label: "Listed, not calculated" },
          { level: "partial" as const, label: "ODCS in part" },
        ],
      },
      {
        vendor: "Collibra · Atlan · Alation",
        cells: [
          { level: "missing" as const, label: "Closed" },
          { level: "missing" as const, label: "Describe, do not build" },
          { level: "partial" as const, label: "Hand rules to some warehouses" },
          { level: "partial" as const, label: "Approvals, manual badges" },
          { level: "partial" as const, label: "Listed, not calculated" },
          { level: "partial" as const, label: "ODCS in part" },
        ],
      },
      {
        vendor: "Entropy Data · Witboost",
        cells: [
          { level: "partial" as const, label: "An open command line tool" },
          { level: "partial" as const, label: "Templates for your platform" },
          { level: "missing" as const, label: "Not in the way of a query" },
          { level: "full" as const, label: "Contracts and approvals" },
          { level: "partial" as const, label: "Described in the contract" },
          { level: "full" as const, label: "ODPS and ODCS" },
        ],
      },
    ],
    footnote:
      "From the public documentation of the vendors, December 2026. Products change: check what matters to you. New Microsoft Purview data governance accounts can no longer be created, and it retires on 12 November 2027.",
    links: [
      {
        label: "Who defines metrics how",
        href: "/semantic-layer/#comparison",
      },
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
    title: "What Classifyre Data Products do — and what they do not.",
    lede: "Clear architectural boundaries save weeks of POC guesswork. Here is exactly where Classifyre sits in your stack.",
    items: [
      {
        title: "A live query is not a batch job",
        body: "It is made for reports, SQL and AI agents. Rebuilding terabytes every night belongs in a workflow on your own Spark, in dbt or in Databricks. Classifyre then guards the table that comes out.",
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
    title: "Direct answers for data leaders, architects, and DPOs.",
    lede: "",
    items: [
      {
        q: "Which of the four ways should we take?",
        a: "Take a live query if SQL can answer the question: it is always as fresh as the source and copies nothing. Take Built elsewhere if dbt, Databricks, Snowflake or another pipeline already builds the table. Take a workflow when SQL is not enough, for a forecast, a simulation or a plan. Take a workflow on Spark when the tables are too large for one machine. The choice is made once per Data Product, and one Data Product can be built on top of another.",
      },
      {
        q: "What is the difference between a Data Product and a semantic layer?",
        a: "A Data Product is the table people may use, with an owner, a contract and access rules. The semantic layer says what the numbers in it mean: how revenue is calculated, and what counts as a customer. In Classifyre, metrics sit directly on a Data Product, so the definition and the rules for reading it are in one place.",
      },
      {
        q: "What is the difference between a governed table and a Data Product in Classifyre?",
        a: "A governed table (Governed Asset) attaches ownership, classifications, row filters, column masks, and an ODCS v3.2 contract to a single raw source table. A Data Product packages one or more governed tables — filled by a live query, a Python workflow, your own Spark or a pipeline you already have — into a versioned, business-named Output Port at products.<slug>.<port> with time-bound upstream owner consent, strict-floor mask inheritance, self-policing Certification, blast-radius tracking, and an ODPS v1.1 manifest with AI context.",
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
        a: "Each user connects their AI assistant with a personal MCP bearer token (no shared service accounts). The assistant discovers certified Data Products via 15 built-in MCP tools, reads structured ODPS context instructions, caveats, live health, and certification status, and executes SQL strictly under that signed-in user's group permissions, row filters, and column masks — with every read logged under the MCP channel.",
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
        a: "Every Data Product capability — live queries, workflows in Python and on Spark, tables built elsewhere, the visual canvas and its AI chat, metrics and business objects, strict-floor masking, Restricted column blocking, owner consent, Approve-by-Exception agents, safe versioning, Bitol ODPS v1.1 & ODCS v3.2 export/import, SQL/BI gateway, MCP server, and Kubernetes/OpenShift Helm chart — is 100% Apache-2.0 open source with zero per-seat fees.",
      },
    ],
  },
  bottomCta: {
    title: "Govern Data Products where your data already lives.",
    secondary: "Read Data Products docs",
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
