import { docs } from "@site/src/lib/site";

import type { TopicChrome, TopicCopy, TopicId } from "./types";

export const enChrome: TopicChrome = {
  home: "Home",
  chip: "Data Governance Platform",
  marks: {
    points: "How it works",
    detail: "In practice",
    architecture: "Architecture comparison",
    scorecard: "Capability scorecard",
    tradeoffs: "Strengths & honest trade-offs",
    decision: "Decision guide",
    compare: "Detailed specification",
    notDo: "Scope & boundaries",
    run: "Deploy or collaborate",
    faq: "Common questions",
    related: "Explore further",
  },
  runTitle: "Deploy on your own infrastructure",
  runBody:
    "Evaluate locally with one Docker container or deploy to Kubernetes and OpenShift with Helm. 100% Apache-2.0 open source — your data stays inside your network.",
  runDocs: "Deployment guide",
  runKubernetes: "Kubernetes docs",
  runOpenshift: "OpenShift docs",
  tailoringTitle: "Questions about your setup?",
  tailoringBody:
    "If you're evaluating Classifyre and your sources, identity provider or infrastructure don't quite match what the docs cover, write to us. We're happy to answer questions and to hear about setups we haven't seen yet.",
  tailoringCta: "Get in touch",
  relatedTitle: "Related comparisons & guides",
  faqTitle: "Common questions",
  sourcesLabel: "Sources",
};

const accessGovernance: TopicCopy = {
  id: "data-access-governance",
  name: "Data access governance",
  metaTitle: "Data Access Governance, Self-Hosted",
  metaDescription:
    "Enforce who sees which tables, rows, and columns across 40+ systems: directory groups, multi-level masking, governed SQL/BI access, and verifiable audit logs under Apache-2.0.",
  keywords: [
    "data governance",
    "data governance platform",
    "data access governance",
    "governed data access",
    "role-based access control for data",
    "row-level security across sources",
    "dynamic data masking",
    "self-hosted data governance",
  ],
  h1: "Data access governance: your rules enforced on every query",
  lede: "Data access governance determines who may access which data and enforces that decision wherever data is queried. Classifyre integrates with your existing databases, lakehouses, and directory to enforce group permissions, row filters, and column masking across SQL, Power BI, Excel, ODBC, and governed data products.",
  demo: "access",
  demoCaption:
    "Directory groups mapped to table grants: regional teams get filtered rows, finance receives time-limited clear access.",
  mascot: "looking-at-you",
  mascotAlt: "Classifyre data access governance overview",
  pointsTitle: "How Classifyre enforces data access",
  points: [
    {
      title: "Groups synced from your directory",
      body: "Connect Entra ID, Active Directory, Okta, or any OIDC/SAML provider. Permissions always target groups — never individual overrides — so department changes propagate at next sign-in.",
      href: docs.directory,
      linkLabel: "Connect a company directory",
    },
    {
      title: "Row-level security per group",
      body: "Row filters restrict each group to the exact slice of rows its rule selects (such as a region or subsidiary), failing closed when no rule matches.",
      href: docs.rowFilters,
      linkLabel: "Filtered rows",
    },
    {
      title: "Multi-level column masking",
      body: "Mask personal and sensitive columns as redacted, last-four, deterministic hashed pseudonymisation, empty, or hidden — enforced inside the query engine on source tables and Data Products alike.",
      href: docs.masking,
      linkLabel: "Masked and hidden columns",
    },
    {
      title: "Verifiable SQL audit trail across tools",
      body: "Every table read with SQL records the signed-in person, table or Data Product, timestamp, and channel: SQL workbench, export, Power BI, Excel, ODBC, or AI agent over MCP.",
      href: docs.whoMayQuery,
      linkLabel: "Who may query what",
    },
  ],
  detail: {
    title: "Closing the gap between policy documents and live queries",
    paragraphs: [
      "Most organisations already maintain a formal access concept defining which departments may read which datasets and for what purpose. In practice, data sits across dozens of relational databases, Iceberg and Delta lakehouses, and file shares — each with separate credentials — so access degrades into manual tickets, untracked CSV exports, and shared BI service accounts.",
      "Classifyre closes that gap without forcing a platform migration. Directory groups remain in your existing identity provider, classification flags sensitive and business-specific columns in place, and every query runs through the same row filters, column masks, and SQL read log — whether consumed in Power BI, Excel, SQL, or as a published Data Product.",
      "This architecture directly supports GDPR principles of data minimisation, accountability (Art. 5), and data protection by design (Art. 25), as well as NIS2 and DORA governance expectations. No software makes an organisation compliant by itself, but technical enforcement and verifiable SQL read logs make compliance provable.",
    ],
    href: docs.maskForAgents,
    linkLabel: "Mask data before an AI agent reads it",
  },
  notDo: {
    title: "Scope, boundaries & production enforcement",
    body: "Classifyre enforces rules on reads routed through Classifyre (SQL workbench, Power BI/Excel/ODBC gateway, exports, Data Products, and MCP). In production, organisations prevent bypass by revoking direct analyst database credentials and restricting source read ports at the network/firewall layer to Classifyre's dedicated service account — so BI, SQL, and AI tools flow exclusively through Classifyre's TLS gateway. Classifyre does not replace your identity provider or ETL tools.",
  },
  faq: [
    {
      q: "What is data access governance?",
      a: "Data access governance is the practice of defining who may read or share specific data assets, enforcing those rules dynamically at query time (via group grants, row filters, and column masks), and retaining an auditable record of every table read with SQL and every approval.",
    },
    {
      q: "Does Classifyre support RBAC and ABAC?",
      a: "Yes. Permissions are assigned via directory groups and roles (RBAC), while row-level predicates and column classifications dynamically determine visible rows and masking modes (ABAC).",
    },
    {
      q: "Do we need to duplicate user management in Classifyre?",
      a: "No. Connect Entra ID, Active Directory, Okta, or any OIDC/SAML directory to sync groups automatically. When a user changes teams or leaves, their data access updates at next sign-in.",
    },
  ],
  related: [
    "automated-data-governance",
    "delta-sharing-alternative",
    "immuta-alternative",
  ],
};

const immuta: TopicCopy = {
  id: "immuta-alternative",
  name: "Classifyre vs Immuta",
  metaTitle: "Classifyre vs Immuta: Honest Open-Source Comparison (2026)",
  metaDescription:
    "An objective engineering comparison of Classifyre and Immuta: policy pushdown vs. cross-source query governance, open source vs. commercial licensing, strengths, limitations, and when to choose each.",
  keywords: [
    "Immuta alternative",
    "Classifyre vs Immuta",
    "open source Immuta alternative",
    "Immuta competitor",
    "open source data access governance",
    "dynamic data masking open source",
    "self-hosted data governance",
  ],
  h1: "Classifyre vs Immuta: an honest engineering comparison",
  lede: "Immuta is an established commercial platform built to push access policies natively into cloud data warehouses like Snowflake and Databricks. Classifyre is a 100% open-source (Apache-2.0), self-hosted governance platform that spans on-premises databases, lakehouses (Iceberg, Delta, Parquet), files, and BI tools in one layer. Both solve real governance problems — with fundamentally different architectures and trade-offs.",
  demo: "mask",
  demoCaption:
    "Classifyre classifies columns in place and applies row filters and multi-level masks dynamically per group.",
  mascot: "looking-at-you",
  mascotAlt: "Classifyre vs Immuta comparison overview",
  pointsTitle: "Core architectural differences",
  points: [
    {
      title: "Cross-source query layer vs. warehouse pushdown",
      body: "Immuta translates policies into native rules inside supported cloud platforms (Snowflake, Databricks, Redshift, BigQuery). Classifyre enforces row filters and column masks inside its own query layer across 40+ heterogeneous sources — including on-premises PostgreSQL, MySQL, ODBC databases, Parquet/Iceberg/Delta files, and Data Products.",
      href: docs.dataQuery,
      linkLabel: "How Classifyre queries work",
    },
    {
      title: "Integrated flexible detection vs. platform-scoped discovery",
      body: "Classifyre includes built-in PII and secret packs plus custom business detectors (regex, Python code, local CPU zero-shot AI models, and private LLMs) across both structured tables and unstructured wikis, tickets, and files — feeding column masks automatically.",
      href: docs.detectors,
      linkLabel: "Explore detectors",
    },
    {
      title: "100% Apache-2.0 open source vs. commercial SaaS licensing",
      body: "Every Classifyre feature — SSO, roles, row filters, dynamic masking, SQL/BI gateway, Live query and External Data Products (Bitol ODPS v1.1 & ODCS v3.2), and audit logging — is Apache-2.0 with zero per-seat fees. Immuta requires a commercial enterprise contract.",
      href: docs.deployment,
      linkLabel: "Self-hosted deployment",
    },
    {
      title: "Built-in BI gateway & governed Data Products",
      body: "Classifyre gives analysts personal, expiring PostgreSQL/ODBC connections for Power BI, Excel, and Tableau, plus a plain-language workflow for business users to request and publish governed Delta or live data products.",
      href: docs.sqlConnections,
      linkLabel: "SQL & BI connections",
    },
  ],
  detail: {
    title:
      "The fundamental trade-off: native cloud pushdown vs. universal self-hosted layer",
    paragraphs: [
      "Choosing between Immuta and Classifyre comes down to where your data actually lives and how your users query it. Immuta's greatest strength is deep native integration with major cloud data platforms: if 95% of your analytical estate sits inside Snowflake and Databricks and data scientists run heavy Spark or SQL workloads directly inside those platforms, Immuta's native policy pushdown enforces rules without inserting an extra query hop.",
      "Classifyre is built for the reality most mid-sized and large organisations face: data spread across on-premises databases (PostgreSQL, MySQL, SQL Server, Oracle), S3/Azure/GCS buckets with Parquet, Iceberg, and Delta tables, Databricks, plus documents and collaboration tools — often with strict data residency, Kubernetes/OpenShift, or open-source procurement requirements. Classifyre gives all of those systems one consistent governance layer, one masking engine, and one BI/SQL access gateway.",
      "Neither approach is magic. Because Classifyre does not push policies into Snowflake or Databricks internal compute, users who connect directly to Snowflake or Databricks notebooks with their own credentials are governed by those platforms, not Classifyre. Conversely, Immuta cannot unify governance across on-premises databases, object-storage Parquet files, unstructured wikis, and air-gapped environments under an open-source licence.",
    ],
  },
  comparison: {
    title: "Classifyre vs Immuta: technical comparison",
    asOf: "Based on public vendor documentation as of November 2026.",
    columns: { aspect: "Capability", them: "Immuta", us: "Classifyre" },
    architecture: {
      title: "How enforcement works under the hood",
      lede: "Immuta pushes policies down into supported cloud warehouses. Classifyre enforces policies inside a self-hosted governance and query layer spanning your entire data estate.",
      them: {
        name: "Immuta",
        badge: "Native cloud pushdown · Commercial",
        flow: [
          {
            step: "01 · Policy authoring",
            detail:
              "ABAC/RBAC policies authored centrally in Immuta SaaS or self-managed control plane",
          },
          {
            step: "02 · Native translation",
            detail:
              "Policies compiled and pushed down into Snowflake, Databricks, Redshift, or BigQuery",
          },
          {
            step: "03 · Warehouse execution",
            detail:
              "Users query the cloud warehouse directly; warehouse enforces translated masks & filters",
          },
        ],
        takeaway:
          "Best when workloads run natively inside supported cloud warehouses (Snowflake, Databricks) with zero extra query hop.",
      },
      us: {
        name: "Classifyre",
        badge: "Cross-source governance layer · Apache-2.0",
        flow: [
          {
            step: "01 · Connect & classify",
            detail:
              "Scans 40+ on-prem DBs, Iceberg/Delta/Parquet lakes, buckets, and custom sources in place",
          },
          {
            step: "02 · Group rules & masks",
            detail:
              "Directory groups (Entra ID, AD, Okta) control row filters, multi-level column masks, and data products",
          },
          {
            step: "03 · Governed consumption",
            detail:
              "Users query via SQL, Power BI, Excel, ODBC, MCP, or governed Data Products with every SQL table read logged",
          },
        ],
        takeaway:
          "Best when data spans heterogeneous on-prem + cloud sources, requires open source / self-hosting, or needs unified BI & data-product governance.",
      },
    },
    scorecard: {
      title: "Capability scorecard at a glance",
      lede: "An objective view across eight practical architecture dimensions — including areas where Immuta is stronger.",
      items: [
        {
          dimension: "Open-source transparency & zero licence lock-in",
          them: { level: "none", label: "Closed source · commercial" },
          us: { level: "native", label: "100% Apache-2.0" },
        },
        {
          dimension:
            "Native policy pushdown inside Snowflake / Databricks compute",
          them: { level: "native", label: "Native pushdown" },
          us: { level: "none", label: "Governs Classifyre access only" },
        },
        {
          dimension:
            "Heterogeneous & on-prem sources (Postgres, MySQL, ODBC, Iceberg, files)",
          them: { level: "partial", label: "Cloud-warehouse focused" },
          us: { level: "native", label: "40+ & custom connectors" },
        },
        {
          dimension: "Dynamic column masking & row-level security",
          them: { level: "native", label: "Mature ABAC & masking" },
          us: { level: "native", label: "5 mask modes + row filters" },
        },
        {
          dimension:
            "Built-in + custom AI/ML/regex/Python detectors (tables & documents)",
          them: { level: "supported", label: "Cloud-platform discovery" },
          us: { level: "native", label: "PII, secrets, local AI & LLM" },
        },
        {
          dimension:
            "Governed Power BI, Excel & ODBC gateway (no shared passwords)",
          them: { level: "partial", label: "Via underlying warehouse" },
          us: { level: "native", label: "Personal expiring TLS endpoint" },
        },
        {
          dimension:
            "Design-first proposals & governed Data Products (ODPS v1.1 + ODCS v3.2)",
          them: {
            level: "supported",
            label: "Data marketplace / access workflows",
          },
          us: { level: "native", label: "Proposals + enforced Data Products" },
        },
        {
          dimension:
            "Air-gapped, on-prem & OpenShift / Kubernetes self-hosting",
          them: {
            level: "partial",
            label: "SaaS-first, enterprise self-managed",
          },
          us: { level: "native", label: "Docker, K8s & OpenShift offline" },
        },
      ],
    },
    tradeoffs: {
      title: "Strengths and honest limitations — both sides",
      lede: "Real architectural decisions require seeing both what each platform does well and where its boundaries lie.",
      themPros: {
        heading: "Where Immuta excels",
        items: [
          "Deep native policy pushdown inside Snowflake, Databricks, Redshift, Starburst, and BigQuery — enforcing rules even for direct notebooks and warehouse queries.",
          "Years of enterprise ABAC policy maturity, purpose-based access controls, and large-scale cloud data-platform deployments.",
          "Managed SaaS option removes infrastructure operations for teams already standardized on US cloud data platforms.",
        ],
      },
      themCons: {
        heading: "Where Immuta falls short",
        items: [
          "Proprietary, closed-source licensing with significant commercial cost and vendor lock-in.",
          "Narrowly optimized for major cloud data platforms; less suited for heterogeneous on-premises databases, raw bucket Parquet/Iceberg files, wikis, or air-gapped networks.",
          "Does not provide a unified cross-source SQL/BI gateway or custom local CPU AI / Python detector pipeline for unstructured and structured estates alike.",
        ],
      },
      usPros: {
        heading: "Where Classifyre excels",
        items: [
          "100% open source under Apache-2.0 — full code auditability, zero per-seat licensing, and no gated enterprise tiers.",
          "Unifies 40+ heterogeneous sources (on-prem DBs, Iceberg, Delta, Parquet, Databricks, S3/Azure/GCS, wikis, custom sources) under one masking, row-filter, and audit layer.",
          "Combines built-in PII/secret packs with custom business detectors (regex, Python, local CPU AI extraction, private LLMs), personal Power BI/Excel/ODBC connections, and plain-language data product requests.",
          "Runs anywhere — Docker, Kubernetes, OpenShift, air-gapped on-premises, or your own cloud — with full control over your data.",
        ],
      },
      usCons: {
        heading: "Honest limitations of Classifyre",
        items: [
          "Does not push masking policies down into Snowflake or Databricks internal compute; direct queries bypassing Classifyre follow the underlying platform's own permissions.",
          "Cross-source SQL runs in Classifyre's query workers (DuckDB), which handles tens of millions of rows well but is not intended to replace petabyte-scale Spark or Snowflake ETL compute.",
          "Newer project with a smaller third-party partner ecosystem than a decade-old commercial vendor.",
        ],
      },
    },
    chooseWhen: {
      title: "How to decide between Immuta and Classifyre",
      them: {
        heading: "Choose Immuta if…",
        items: [
          "Nearly all of your analytical data already lives in Snowflake, Databricks, or BigQuery.",
          "Users must run heavy native notebooks or warehouse compute directly inside those platforms under centralized policy pushdown.",
          "You prefer a commercial SaaS vendor with established enterprise cloud partnerships over self-hosted open source.",
        ],
      },
      us: {
        heading: "Choose Classifyre if…",
        items: [
          "Your data spans on-premises databases, Iceberg/Delta/Parquet lakes, object storage, and SaaS tools rather than one cloud warehouse.",
          "You need 100% open-source software (Apache-2.0), zero per-seat fees, or strict data residency on Kubernetes/OpenShift or air-gapped servers.",
          "You want discovery, custom business detectors, multi-level masking, personal Power BI/Excel/ODBC access, and governed Data Products (Live query + dbt/Databricks) in one self-hosted platform.",
        ],
      },
    },
    rows: [
      {
        aspect: "Licence",
        them: "Commercial proprietary",
        us: "Apache-2.0 open source (every feature included)",
      },
      {
        aspect: "Deployment model",
        them: "Immuta SaaS or commercial self-managed",
        us: "Self-hosted on Docker, Kubernetes & OpenShift — on-prem, private cloud, or AWS/Azure/GCP; offline-ready",
      },
      {
        aspect: "Enforcement mechanism",
        them: "Native policy pushdown into Snowflake, Databricks, Redshift, BigQuery, Starburst",
        us: "Query-time enforcement in Classifyre across databases, Iceberg, Delta, Parquet, ODBC, and Data Products",
      },
      {
        aspect: "Supported sources",
        them: "Major cloud data warehouses & lakehouses",
        us: "40+ structured & unstructured sources (PostgreSQL, MySQL, Databricks, ODBC, Iceberg, Delta, S3/Azure/GCS, wikis, tickets) + custom plugins",
      },
      {
        aspect: "Sensitive & custom detection",
        them: "Sensitive data discovery on connected cloud platforms",
        us: "Built-in PII & secret packs + custom regex, Python, local CPU AI extraction, text/image classifiers, and private LLMs",
      },
      {
        aspect: "Masking & row security",
        them: "Dynamic masking, differential privacy, ABAC row filtering",
        us: "5 column mask modes (redacted, last-four, deterministic hash, empty, hidden) + fail-closed group row filters",
      },
      {
        aspect: "BI & SQL access",
        them: "Connect BI tools to the underlying cloud warehouse",
        us: "Built-in PostgreSQL/ODBC TLS gateway with personal, expiring connections for Power BI, Excel, Tableau & MCP agents",
      },
      {
        aspect: "Data products & sharing",
        them: "Data marketplace access workflows over connected platforms",
        us: "Design-first proposals, time-bound owner sign-off, and live & external Data Products with unbreakable mask floors",
      },
      {
        aspect: "Licensing & cost",
        them: "Commercial enterprise subscription",
        us: "100% Apache-2.0, no per-seat licences and no locked tiers; self-hosted by your own team or integrator, with community support on GitHub",
      },
    ],
    note: "Vendor capabilities evolve frequently; verify current Immuta specifications in their official documentation. Factual corrections are always welcome at contact@classifyre.com.",
    sources: [
      {
        label: "Immuta: deployment options",
        href: "https://documentation.immuta.com/configure-integration/deployment-options/",
      },
      {
        label: "Immuta: supported data platforms",
        href: "https://documentation.immuta.com/configure-integration/data-platforms/",
      },
      {
        label: "Classifyre: SQL, masking & Data Products",
        href: docs.dataQuery,
      },
      {
        label: "Classifyre: detectors reference",
        href: docs.detectors,
      },
    ],
  },
  notDo: {
    title: "What Classifyre does not do — and how production prevents bypass",
    body: "Classifyre does not rewrite or push masking policies into Snowflake, Redshift, or Databricks internal compute engines. In production, organisations enforce non-bypass on analytical reads by revoking direct analyst database credentials and restricting source network access to Classifyre's service principal so Power BI, Excel, SQL, and MCP agents route exclusively through Classifyre's TLS gateway.",
  },
  faq: [
    {
      q: "Can Classifyre replace Immuta if we run on-premises PostgreSQL, Iceberg, and Power BI?",
      a: "Yes — that is Classifyre's core strength. Classifyre connects directly to on-premises databases, Iceberg/Delta/Parquet storage, and your directory (Entra ID / AD / Okta), enforces row filters and multi-level column masking in place, and serves Power BI and Excel over personal expiring connections without commercial licence fees.",
    },
    {
      q: "What if we already use Snowflake or Databricks heavily for notebooks?",
      a: "If your main requirement is enforcing policies inside direct Snowflake worksheets or Databricks Spark notebooks, Immuta's native warehouse pushdown is purpose-built for that. Classifyre is a stronger fit when you need open-source governance spanning heterogeneous sources, on-premises data, custom detectors, and governed BI/data-product access.",
    },
    {
      q: "Can we migrate existing policies from Immuta?",
      a: "Not via an automated one-click converter. In practice, teams start by scanning sources with Classifyre's built-in and custom detectors (which mask sensitive columns by default), mapping directory groups, and configuring row filters and clear-read grants. Our team can assist with architecture mapping on an individually agreed basis.",
    },
    {
      q: "How does total cost compare at 500+ users?",
      a: "The Classifyre core platform is 100% Apache-2.0 open source with zero per-seat licensing fees. Your cost is the infrastructure it runs on and the time your team or integrator spends operating it. Immuta is licensed commercially per platform/scale.",
    },
  ],
  related: [
    "automated-data-governance",
    "data-access-governance",
    "unity-catalog-alternative",
  ],
};

const unity: TopicCopy = {
  id: "unity-catalog-alternative",
  name: "Classifyre vs Unity Catalog",
  metaTitle: "Classifyre vs Unity Catalog: Honest Governance Comparison (2026)",
  metaDescription:
    "An objective engineering comparison of Classifyre and Databricks Unity Catalog: Databricks-native lakehouse governance vs. cross-system data governance across databases, Iceberg, Delta, and BI tools.",
  keywords: [
    "Unity Catalog alternative",
    "Classifyre vs Unity Catalog",
    "open source Unity Catalog alternative",
    "data governance beyond Databricks",
    "lakehouse governance open source",
    "Iceberg Delta governance",
    "column masking across sources",
  ],
  h1: "Classifyre vs Unity Catalog: governance inside Databricks vs. across your whole estate",
  lede: "Databricks Unity Catalog is the natural, deeply integrated governance layer for teams working inside the Databricks Lakehouse. Classifyre is an open-source (Apache-2.0), vendor-neutral governance platform that governs everything around and alongside Databricks — on-premises databases, Iceberg, Delta, Parquet, cloud storage, wikis, and BI tools — from one self-hosted control plane.",
  demo: "query",
  demoCaption:
    "A Databricks Delta table joined live with an on-premises PostgreSQL database under unified group masks.",
  mascot: "looking-around",
  mascotAlt: "Classifyre vs Unity Catalog comparison overview",
  pointsTitle: "Where the two platforms diverge",
  points: [
    {
      title: "Whole-estate governance vs. Databricks-centric scope",
      body: "Unity Catalog excels inside Databricks (and engines adopting its catalog APIs). Classifyre governs 40+ source types — relational databases, ODBC systems, Iceberg REST catalogs, raw Parquet/Delta buckets, Databricks Delta tables, and collaboration platforms — under one set of group rules and audit logs.",
      href: docs.lakehouse,
      linkLabel: "Lakehouse & multi-source docs",
    },
    {
      title: "Classification-driven masking vs. per-column SQL UDFs",
      body: "In Classifyre, column masks (redacted, last-four, deterministic hash, empty, hidden) follow detected classifications automatically or can be adjusted in a dialog — without maintaining custom SQL masking functions across dozens of tables.",
      href: docs.masking,
      linkLabel: "How masking works",
    },
    {
      title: "100% open source vs. commercial platform + OSS subset",
      body: "Databricks open-sourced a Unity Catalog server under LF AI & Data, while full enterprise capabilities (managed UI, automated classification, lineage, system audit tables, serverless compute governance) live in commercial Databricks. Classifyre ships every governance feature under Apache-2.0.",
      href: docs.deployment,
      linkLabel: "Open-source deployment",
    },
    {
      title: "Complementary — not strictly either/or",
      body: "Classifyre can read Databricks Delta tables via Unity Catalog external data access and scan Iceberg REST catalogs, making it practical to keep Unity Catalog for Databricks notebooks while using Classifyre for cross-source BI, masking, and non-Databricks systems.",
      href: docs.dataQuery,
      linkLabel: "Databricks integration docs",
    },
  ],
  detail: {
    title: "Single-lakehouse mastery vs. vendor-neutral governance",
    paragraphs: [
      "Unity Catalog is genuinely excellent when your entire data platform runs on Databricks. It governs Delta tables, Spark and Python notebooks, MLflow models, volumes, and SQL warehouses natively with zero extra latency, rich automatic lineage, and Delta Sharing built straight into the cloud workspace.",
      "The friction appears when an organisation's data does not live solely in Databricks — which is true for almost every European and North American enterprise and public-sector body. Operational PostgreSQL, MySQL, Oracle, and SQL Server databases, Iceberg tables on S3 or on-premises MinIO, departmental file shares, Confluence wikis, and Excel/Power BI users all sit outside Databricks compute.",
      "Classifyre solves that wider problem without asking you to migrate everything into one commercial cloud. It connects to your existing databases, buckets, Iceberg catalogs, and Databricks Delta tables in place, classifies sensitive and business-specific data automatically, enforces group-based row filters and column masks across cross-source SQL and BI tools, and lets teams propose and publish versioned Data Products (Live query or dbt/Databricks Gold tables) — all running on your own Docker, Kubernetes, or OpenShift infrastructure.",
    ],
  },
  comparison: {
    title: "Classifyre vs Unity Catalog: technical comparison",
    asOf: "Based on public documentation from Databricks and LF AI & Data Unity Catalog as of November 2026.",
    columns: {
      aspect: "Capability",
      them: "Unity Catalog (Databricks)",
      us: "Classifyre",
    },
    architecture: {
      title: "How each governance layer sits in your stack",
      lede: "Unity Catalog is the native metastore and security engine inside Databricks. Classifyre is an independent, self-hosted governance layer spanning databases, lakehouses, and BI tools.",
      them: {
        name: "Unity Catalog",
        badge: "Databricks-native metastore · Cloud + OSS server",
        flow: [
          {
            step: "01 · Metastore & catalog",
            detail:
              "Catalogs, schemas, tables, volumes, and AI/ML models registered inside Unity Catalog",
          },
          {
            step: "02 · SQL functions & ABAC",
            detail:
              "Grants, SQL row-filter functions, column-mask UDFs, or tag-based policies defined per catalog",
          },
          {
            step: "03 · Databricks compute",
            detail:
              "Enforced natively across Spark clusters, Databricks notebooks, SQL Warehouses, and Delta Sharing",
          },
        ],
        takeaway:
          "Best when your data, pipelines, notebooks, and ML workloads live primarily inside the Databricks Lakehouse.",
      },
      us: {
        name: "Classifyre",
        badge: "Vendor-neutral governance layer · Apache-2.0",
        flow: [
          {
            step: "01 · 40+ & custom sources",
            detail:
              "Connects Postgres, MySQL, ODBC, Iceberg, Databricks Delta, Parquet buckets, wikis, and custom systems in place",
          },
          {
            step: "02 · Detectors & group rules",
            detail:
              "Automatic PII/secret & custom AI/regex classification drives 5 masking modes and fail-closed row filters",
          },
          {
            step: "03 · Governed SQL, BI & shares",
            detail:
              "Personal Power BI, Excel, ODBC, and SQL connections plus governed Live query & External Data Products (ODPS v1.1)",
          },
        ],
        takeaway:
          "Best when your estate extends beyond Databricks, requires on-prem / OpenShift / Kubernetes deployment, or needs full open-source governance.",
      },
    },
    scorecard: {
      title: "Capability scorecard at a glance",
      lede: "An honest breakdown of where Unity Catalog wins and where Classifyre is the stronger fit.",
      items: [
        {
          dimension:
            "Native Databricks notebooks, Spark ETL & ML model governance",
          them: { level: "native", label: "Deeply integrated" },
          us: { level: "none", label: "Outside Classifyre scope" },
        },
        {
          dimension:
            "Cross-system governance (on-prem DBs, ODBC, Iceberg, files, SaaS)",
          them: { level: "partial", label: "Via Lakehouse Federation" },
          us: { level: "native", label: "40+ & custom connectors" },
        },
        {
          dimension:
            "Full-featured open source (UI, masking, SSO, audit, lineage)",
          them: { level: "partial", label: "OSS server is a subset" },
          us: { level: "native", label: "100% Apache-2.0" },
        },
        {
          dimension:
            "Zero-code column masking (redact, last-4, hash, empty, hide)",
          them: { level: "supported", label: "SQL UDFs / tag ABAC" },
          us: { level: "native", label: "Classification-driven UI" },
        },
        {
          dimension:
            "Built-in + custom AI/ML/regex/Python detectors (tables & docs)",
          them: {
            level: "supported",
            label: "Databricks table classification",
          },
          us: { level: "native", label: "PII, secrets, local AI & LLM" },
        },
        {
          dimension:
            "Power BI, Excel & ODBC access without cloud warehouse spend",
          them: { level: "supported", label: "Via Databricks SQL Warehouse" },
          us: { level: "native", label: "Built-in TLS Postgres gateway" },
        },
        {
          dimension: "Design-first proposals & governed Data Products",
          them: { level: "native", label: "Access requests & Delta Sharing" },
          us: { level: "native", label: "Plain-language requests & shares" },
        },
        {
          dimension:
            "On-premises, air-gapped & Kubernetes / OpenShift self-hosting",
          them: { level: "partial", label: "Full UI/features cloud-only" },
          us: { level: "native", label: "Full stack on K8s & OpenShift" },
        },
      ],
    },
    tradeoffs: {
      title: "Strengths and honest limitations — both sides",
      lede: "Understanding both platforms' boundaries avoids costly rework later.",
      themPros: {
        heading: "Where Unity Catalog excels",
        items: [
          "Seamless, zero-hop governance inside Databricks Spark jobs, Python/SQL notebooks, SQL Warehouses, and Mosaic AI / MLflow models.",
          "Petabyte-scale native execution with built-in Delta Sharing and automatic column-level lineage across Databricks pipelines.",
          "Open-source Unity Catalog server (LF AI & Data) provides open API interoperability for lakehouse engines.",
        ],
      },
      themCons: {
        heading: "Where Unity Catalog falls short",
        items: [
          "Full governance capabilities (managed UI, automated classification, system audit tables, rich lineage) require commercial Databricks cloud rather than the OSS server alone.",
          "Tied architecturally to the Databricks ecosystem — governing on-premises databases, non-Databricks files, wikis, or air-gapped environments adds friction and cloud spend.",
          "Column masking and row filtering typically require authoring and managing SQL UDFs or Databricks-specific ABAC tags.",
        ],
      },
      usPros: {
        heading: "Where Classifyre excels",
        items: [
          "Vendor-neutral and 100% Apache-2.0 open source: full UI, SSO, roles, masking, SQL/BI gateway, Data Products (ODPS v1.1 + ODCS v3.2), and audit logs included with no commercial lock-in.",
          "Governs 40+ heterogeneous sources — on-prem PostgreSQL/MySQL/ODBC, Iceberg, Delta, Parquet, Databricks, cloud buckets, and unstructured wikis/documents — in one place.",
          "Built-in PII and secret packs plus custom business detectors (regex, Python, local CPU AI extraction, private LLMs) automatically drive multi-level column masking.",
          "Self-hosted on Docker, Kubernetes, or OpenShift — including completely offline environments in Europe or North America.",
        ],
      },
      usCons: {
        heading: "Honest limitations of Classifyre",
        items: [
          "Does not govern Databricks notebooks, Spark ETL clusters, or MLflow model registries running directly inside Databricks compute.",
          "Reads Databricks Delta tables via Unity Catalog external data access (tables only, not Databricks SQL views).",
          "Does not replace a distributed petabyte-scale Spark engine for heavy data engineering transformations.",
        ],
      },
    },
    chooseWhen: {
      title: "How to decide between Unity Catalog and Classifyre",
      them: {
        heading: "Choose Unity Catalog if…",
        items: [
          "Your organisation has standardized on Databricks as its primary cloud data and AI platform.",
          "You need native governance over Spark notebooks, ML models, and petabyte-scale Databricks pipelines.",
          "Running in Databricks' cloud environment fits your budget and data residency rules.",
        ],
      },
      us: {
        heading: "Choose Classifyre if…",
        items: [
          "Your data spans on-premises databases, Iceberg/Delta/Parquet storage, SaaS tools, and possibly Databricks side by side.",
          "You want a 100% open-source, self-hosted governance platform on Kubernetes, OpenShift, or on-premises hardware with no cloud vendor lock-in.",
          "You need automatic detection + zero-code column masking, personal Power BI/Excel/ODBC connections, and plain-language data product requests across all your sources.",
        ],
      },
    },
    rows: [
      {
        aspect: "Licence & open-source scope",
        them: "Commercial Databricks platform; LF AI & Data OSS server covers a core catalog subset",
        us: "100% Apache-2.0 open source — complete UI, SSO, masking, row filters, gateway, and audit",
      },
      {
        aspect: "Data estate scope",
        them: "Databricks Lakehouse, Delta/Iceberg via UniForm, and Lakehouse Federation",
        us: "40+ heterogeneous sources (on-prem DBs, ODBC, Iceberg, Delta, Parquet, Databricks, buckets, wikis) + custom plugins",
      },
      {
        aspect: "Column masking",
        them: "SQL masking functions per column or tag-based ABAC policies",
        us: "Classification-driven or per-column dialog: redacted, last-four, deterministic hash, empty, hidden",
      },
      {
        aspect: "Row-level security",
        them: "SQL row-filter functions per table or ABAC policies",
        us: "Fail-closed group row filters applied identically across SQL, BI, exports, and Data Products",
      },
      {
        aspect: "Detection & classification",
        them: "Data classification for Databricks tables (commercial platform)",
        us: "Built-in PII & secrets + custom regex, Python, local CPU AI extraction, and private LLM detectors across tables and documents",
      },
      {
        aspect: "Notebooks & ML governance",
        them: "Native Spark notebooks, volumes, feature stores, and MLflow models",
        us: "Not governed inside Databricks compute; governs SQL, BI, MCP agents, and Data Products",
      },
      {
        aspect: "Deployment & data control",
        them: "Databricks cloud control plane (AWS, Azure, GCP); minimal OSS server self-hostable",
        us: "Full platform self-hosted on Docker, Kubernetes & OpenShift — on-prem, private cloud, or public cloud; runs offline",
      },
    ],
    note: "Databricks and the LF AI & Data Unity Catalog project ship updates regularly; verify current details in their official documentation. Corrections welcome at contact@classifyre.com.",
    sources: [
      {
        label: "Databricks: row filters and column masks",
        href: "https://docs.databricks.com/en/data-governance/unity-catalog/filters-and-masks/",
      },
      {
        label: "Unity Catalog open-source repository (LF AI & Data)",
        href: "https://github.com/unitycatalog/unitycatalog",
      },
      {
        label: "Classifyre: lakehouse & Databricks sources",
        href: docs.lakehouse,
      },
      {
        label: "Classifyre: SQL, masking & Data Products",
        href: docs.dataQuery,
      },
    ],
  },
  notDo: {
    title: "What Classifyre does not do — and how hybrid enforcement works",
    body: "Classifyre does not enforce masks inside Databricks compute clusters or replace Unity Catalog for Databricks notebooks and Spark jobs. In hybrid deployments, Unity Catalog governs Databricks engineering compute while organisations revoke direct analyst DB logins on PostgreSQL, Oracle, ODBC, and storage sources so BI, SQL, and MCP AI access flows exclusively through Classifyre's TLS gateway.",
  },
  faq: [
    {
      q: "Can Classifyre work alongside Unity Catalog instead of replacing it?",
      a: "Yes — many hybrid teams run both. Keep Unity Catalog for Spark pipelines and notebooks inside Databricks, and connect Databricks Delta tables (via external data access) alongside PostgreSQL, Iceberg, Parquet, and ODBC sources in Classifyre to give business teams unified Power BI/Excel access, masking, and audit logging.",
    },
    {
      q: "Can Classifyre read Unity Catalog Delta and Iceberg tables?",
      a: "Yes. Classifyre queries Databricks Unity Catalog Delta tables (with external data access enabled) and scans Iceberg REST catalogs including Unity Catalog's Iceberg REST endpoint. Databricks SQL views are listed but cannot be queried directly because they have no underlying files.",
    },
    {
      q: "How does Classifyre compare to the open-source Unity Catalog server?",
      a: "The open-source Unity Catalog server focuses on open catalog APIs and interoperability across engines, whereas enterprise governance UI, automated classification, and full audit features sit in commercial Databricks. Classifyre ships the complete governance platform — web UI, SSO, detectors, masking, row filters, BI gateway, Data Products, and audit logs — under Apache-2.0.",
    },
  ],
  related: [
    "delta-sharing-alternative",
    "data-access-governance",
    "immuta-alternative",
  ],
};

const salesforce: TopicCopy = {
  id: "salesforce-data-governance",
  name: "Salesforce data governance",
  metaTitle: "Salesforce Data in SQL and BI, with Masking",
  metaDescription:
    "Query live Salesforce data with SQL and BI tools. Mask personal data, limit rows by team and record every table read with SQL. Open source, self-hosted.",
  keywords: [
    "Salesforce data governance",
    "Salesforce data masking",
    "Salesforce SQL query",
    "Salesforce Power BI access control",
    "Salesforce PII detection",
    "join Salesforce with PostgreSQL",
    "Salesforce object relationships",
    "Salesforce schema diagram",
    "Salesforce Data Product",
  ],
  h1: "Use Salesforce data in SQL and BI, with personal data masked",
  lede: "Analysts need Salesforce next to product and billing data. Exporting it makes another copy of every name, phone number and support case, outside Salesforce's permissions. Classifyre reads Salesforce objects live, joins them with your databases and lakehouse, and applies your masks and row rules to each query it runs.",
  demo: "crm",
  demoCaption:
    "Two people run the same SQL. The revenue operations analyst gets every region with email and phone masked. The West account executive gets West only, in clear.",
  mascot: "looking-at-you",
  mascotAlt: "The Classifyre mascot looks straight at you",
  pointsTitle: "From an exported spreadsheet to one governed query",
  points: [
    {
      title: "Ask one question across three systems",
      body: "Which renewals are at risk? In our demo workspace, Quillmere Payroll, one query joins live Salesforce deals and cases with product use in PostgreSQL and invoices in Iceberg. It finds renewals closing within 90 days where use has dropped, an invoice is overdue and at least three cases are open.",
      href: docs.dataQuery,
      linkLabel: "How queries work",
    },
    {
      title: "Protect what only your company recognises",
      body: "Built-in detectors look for common personal data and secrets, such as email addresses and pasted keys. For the rest, add your own. In the demo, a pattern finds the codes customers use to change their payroll bank account. Set that detector to Sensitive, and the columns with those findings are masked without another scan. AI detectors and tags can set a level too, for a whole table or only the columns you choose. Built-in detectors for personal data and secrets label columns automatically.",
      href: docs.columnSensitivity,
      linkLabel: "Column sensitivity",
    },
    {
      title: "See how your Salesforce objects connect",
      body: "Visual Schema draws your Salesforce objects and the lookup fields that link them. In the demo, it shows five objects and eight links, including the three that tie a converted lead to its account, contact and opportunity. Choose columns and it writes the SQL. Masked columns are marked. Hidden ones are counted, but never named.",
      href: docs.visualSchema,
      linkLabel: "Visual Schema",
    },
    {
      title: "Propose a Data Product from a table you cannot open",
      body: "In the demo, a West salesperson cannot open the support cases, but can see which columns they have. They pick the ones they need, join them to accounts and propose a Data Product. A data team claims it and publishes it with 51 West cases. The case text was wanted too, but Classifyre had found AWS keys in it, so that column stays hidden.",
      href: docs.dataProducts,
      linkLabel: "Data Products",
    },
    {
      title: "Find the copies inside Salesforce",
      body: "A case can also show its contact's email and phone numbers, and people paste anything into its description. Classifyre labels each column where it finds sensitive data and shows how that column is masked. A steward then checks the labels, corrects mistakes and adds what detection missed.",
      href: docs.masking,
      linkLabel: "Masked and hidden columns",
    },
    {
      title: "Keep the same rules in every tool",
      body: "The same access rules apply in the SQL editor, in Power BI or Excel through a personal SQL connection, and when an AI agent uses that person's token. Every table read with SQL is recorded, with who read it and whether it came from the app, a connection or an agent.",
      href: docs.sqlConnections,
      linkLabel: "SQL and BI connections",
    },
  ],
  detail: {
    title: "Who sees what",
    paragraphs: [
      "The revenue operations analyst sees every region. Contact names show as ****, email addresses as a hash that still joins with billing, and phone numbers as their last four digits. Case text is redacted. Discount floors and bank-change codes are left out completely.",
      "The account executive needs to call customers, so they see contacts and deals in clear, but only for the West. Bank-change codes are Restricted, so they stay hidden even from people who can read the table in clear. The executive has no access to the case, invoice or product use tables. Through a Data Product they proposed, they can see the number, status and priority of West cases, but not the case text. The data owner and stewards see the original values in every row.",
      "Each column has one mask for everyone who cannot read it in clear. What changes from person to person is which tables and rows they get, and whether they read them in clear. Admins must follow row rules too: without a rule for one of their groups, they see no rows.",
      "Connect with a Salesforce user that can only read. Salesforce applies that user's object, field and, in most cases, sharing permissions, so they set the most anyone can read through Classifyre. When it is safe, Classifyre sends filters to Salesforce so it returns fewer records. It never sends a filter on a column that is masked for the person asking.",
    ],
    href: docs.salesforce,
    linkLabel: "Set up a read-only Salesforce user",
  },
  notDo: {
    title: "Limits to plan for",
    body: "Classifyre's rules cover reads that go through Classifyre. They do not change what people see in Salesforce, so also remove any direct API, report or export access people no longer need. Scans and queries use your org's Salesforce API allowance. Salesforce returns only some of the rows in a large report, so query the objects when you need them all. Detection does not find everything: in the demo, a steward had to label surnames, bank account numbers and routing numbers. The mask that removes identifiers from text does not recognise your own codes, so redact or hide the whole column instead. Hashing is pseudonymisation, not anonymisation. Classifyre is not affiliated with or endorsed by Salesforce.",
  },
  faq: [
    {
      q: "Do we need to copy Salesforce data into a warehouse first?",
      a: "No. Queries read Salesforce objects when they run. Classifyre does store some data: scan findings, which can include the values they found, and query results, which expire after 24 hours. People with export rights can also save copies, with the same masks and row rules applied.",
    },
    {
      q: "What access does Classifyre need in Salesforce?",
      a: "It needs a user with API access that can read only the objects and fields you choose. To include reports, also allow that user to run them. Do not use an administrator or the Standard User profile, because both can change records. The setup guide lists each permission.",
    },
    {
      q: "Do Salesforce permissions still apply?",
      a: "Yes, but only for the one user Classifyre signs in as. Salesforce checks that user's object and field permissions, and usually its sharing rules. View All Records and View All Data let it read beyond its sharing rules. Because everyone's queries use this one login, Classifyre's rules decide what each person sees.",
    },
    {
      q: "Can I see how Salesforce objects are related?",
      a: "Yes. Visual Schema shows the objects Classifyre has scanned and the lookup fields that link them. You can place tables from other sources beside them, draw your own joins and open the generated SQL. You can also export the diagram as an image, SVG, JSON or DBML. The links come from your latest scan, so scan again after changing lookup fields.",
    },
    {
      q: "Which detectors can label a column as sensitive?",
      a: "Built-in detectors for personal data and secrets do it automatically. You can also set a level on regex, GLiNER, code, AI, decision and text classification detectors, and on tags. A finding that names its column, such as a regex match, labels that column. A finding about a whole table, such as an AI answer or a tag, labels every column or only the ones you list. The strictest level wins, and a steward's own setting overrides it.",
    },
    {
      q: "How do people get data from a table they cannot open?",
      a: "They can request access to the table, or propose a Data Product with only the columns they need. A publishing team claims the proposal and publishes the Data Product, and the owners of the governed tables it reads grant time-bound approval. It runs under strict-floor mask inheritance, checked on every read. A column can be stricter than in the table it comes from, but can never show more. The readers get no access to the underlying tables themselves.",
    },
    {
      q: "Can AI agents query Salesforce through Classifyre?",
      a: "Yes, using a signed-in person's token over MCP. The agent gets that person's tables, rows and masks, and its reads are recorded. Agents do not have their own identity. If an agent uses an outside AI model, the results it gets may be sent to that provider.",
    },
  ],
  related: ["crm-data-governance", "data-access-governance"],
};

const crm: TopicCopy = {
  id: "crm-data-governance",
  name: "CRM data governance",
  metaTitle: "CRM Data Governance Across CRMs and Databases",
  metaDescription:
    "Apply the same kinds of access rules to Salesforce, HubSpot, Dynamics 365, Attio and your databases: grants, masks and row rules. Open source, self-hosted.",
  keywords: [
    "CRM data governance",
    "CRM data access control",
    "CRM data masking",
    "query multiple CRMs",
    "HubSpot data governance",
    "Dynamics 365 data governance",
  ],
  h1: "One set of access rules across your CRMs and databases",
  lede: "After a merger, a regional rollout or a change of tools, the same customer can end up in several CRMs and databases. Teams then export each system to a spreadsheet to compare them. With Classifyre, you can query them together and manage access in one place, with the same kinds of grants, masks and row rules.",
  demo: "query",
  demoCaption:
    "One query joins customers with their orders in another system. Their email addresses stay hashed.",
  mascot: "looking-around",
  mascotAlt: "The Classifyre mascot looks around",
  pointsTitle: "What Classifyre reads in each CRM",
  points: [
    {
      title: "Salesforce: objects, reports and dashboards",
      body: "Query standard and custom objects live, as well as saved reports. Scans also cover dashboards and show how objects feed into reports, and reports into dashboards. Classifyre connects through an app that runs as one Salesforce user, which should be read-only.",
      href: docs.salesforce,
      linkLabel: "Connect Salesforce",
    },
    {
      title: "HubSpot: objects and lists",
      body: "Query contacts, companies, deals, tickets, custom objects and the lists built from them. Connect with a private app token limited to read access, or with OAuth. For accounts hosted in the EU, you can set HubSpot's EU address.",
      href: docs.hubspot,
      linkLabel: "Connect HubSpot",
    },
    {
      title: "Dynamics 365: tables and saved views",
      body: "Query standard and custom tables in Dataverse, plus its public saved views, which keep the filters they were saved with. We recommend connecting through a read-only application user, registered in Entra ID.",
      href: docs.dynamics365,
      linkLabel: "Connect Dynamics 365",
    },
    {
      title: "Attio: objects and workflow lists",
      body: "Query standard and custom objects, plus the workflow lists built on them, including fields with more than one value. Classifyre connects with an API token limited to read access.",
      href: docs.attio,
      linkLabel: "Connect Attio",
    },
  ],
  detail: {
    title: "Different CRMs, the same way to decide",
    paragraphs: [
      "Each CRM has its own field names, permissions and login. If you manage each one separately, you have to make the same decisions again in every system: is this an email address, who needs it, and for which region? Classifyre gives you one way to record the answers: label the column, choose a mask, and give access to a group from your company directory.",
      "Mask email addresses as hashes, and the same address gets the same hash across the workspace, even if its capitalisation differs. An analyst can match a contact in one CRM with a customer in another, or count people once, without seeing an address. This matches addresses, not people: someone who uses two addresses counts twice.",
      "You still set the rules for each table, because field names differ. A row rule could use a region in one CRM and a brand in another. Built-in detectors suggest labels, and you can add your own detectors for internal codes. A steward checks the labels and adds anything the detectors missed.",
      "Every CRM has its own API limits and supports different filters. When it is safe, Classifyre sends a filter to the CRM, but never one on a column that is masked for the person asking. Otherwise, it reads the records and applies the filter itself, which means reading more data. One query can use up to eight sources, so it can also include a database or lakehouse.",
    ],
  },
  notDo: {
    title: "What it does not replace",
    body: "Classifyre reads data from your CRMs. It does not merge, clean up or update records, and it does not replace your CRM or a migration. Its rules cover reads that go through Classifyre and do not change what people see in each CRM, so also remove direct logins and exports people no longer need. Scans and queries use each CRM's API allowance, and each connection has its own limits, listed in its guide. Detection does not find everything, owners and stewards see original values, and hashing is pseudonymisation, not anonymisation. Classifyre is not affiliated with or endorsed by any of these vendors.",
  },
  faq: [
    {
      q: "Can one query join two CRMs?",
      a: "Yes. If you can read both tables, you can join them in one SQL query. You can add databases and lakehouse tables too, up to eight sources in total. Your masks and row rules apply to each table before the join.",
    },
    {
      q: "Do we need to move to one CRM first?",
      a: "No. You can query your CRMs where they are while you decide whether to combine them. Classifyre can help you see which customers they share, but it does not move the data.",
    },
    {
      q: "Can different people see different masks?",
      a: "Each column has one mask for everyone who cannot read it in clear. Some groups can be allowed to read it in clear, and row rules can differ for each group. You can also restrict a column so that only the data owner and stewards see it.",
    },
    {
      q: "Which access should each CRM login have?",
      a: "Use a separate login for Classifyre, with read access to only the data you want to include. Nobody can read more through Classifyre than that login can. Each CRM's guide lists what it needs.",
    },
  ],
  related: ["salesforce-data-governance", "data-access-governance"],
};

const datahubOpenmetadata: TopicCopy = {
  id: "datahub-openmetadata-comparison",
  name: "DataHub vs OpenMetadata vs Classifyre",
  metaTitle:
    "DataHub vs OpenMetadata vs Classifyre: Open-Source Comparison (Dec 2026)",
  metaDescription:
    "DataHub vs OpenMetadata vs Classifyre, compared on the same data in a live test (Dec 2026) and in the source code: queries per table, sample values, PII and secrets, lineage, profiling cost, and live masked SQL/BI/MCP.",
  keywords: [
    "DataHub vs OpenMetadata",
    "open source data catalog comparison",
    "DataHub alternative",
    "OpenMetadata alternative",
    "OpenMetadata Collate Community License",
    "DataHub Great Expectations removed",
    "open source data governance platform",
    "governed SQL data access",
    "DataHub vs OpenMetadata vs Classifyre",
    "data profiling cost Snowflake",
  ],
  h1: "DataHub vs OpenMetadata vs Classifyre: three open-source architectures compared",
  lede: "Evaluating DataHub vs OpenMetadata in late 2026 is really a three-archetype architectural decision. DataHub is a stream-first Apache-2.0 metadata graph; OpenMetadata pairs a catalog with open-source data quality (with Collate Community License 1.0 on ingestion); Classifyre is a 100% Apache-2.0 platform that goes beyond metadata into multi-engine detection, deep SQL and CRM column lineage, and live masked SQL, BI, and MCP access.",
  demo: "query",
  demoCaption:
    "Live governed SQL joining tables in place with column masks applied across WHERE, JOIN, and GROUP BY — where pure metadata catalogs stop.",
  mascot: "looking-around",
  mascotAlt: "Comparing DataHub, OpenMetadata, and Classifyre architectures",
  pointsTitle: "Where the three architectures diverge",
  points: [
    {
      title: "Metadata catalog previews vs. governed live payload access",
      body: "DataHub copies 20 non-null sample values per column into Elasticsearch by default (no read-time masking), and OpenMetadata stores up to 50 sample rows in JSON via auto-classification (with UI-level PIIMasker). Neither governs downstream SQL or BI. Classifyre reads tables in place via short-lived DuckDB workers and enforces column masks and fail-closed row filters across SQL, PostgreSQL-compatible BI connections, and MCP.",
      href: docs.dataQuery,
      linkLabel: "Governed SQL & masking docs",
    },
    {
      title:
        "100% Apache-2.0 end to end vs. mixed commercial/community licensing",
      body: "DataHub is Apache-2.0 across its OSS codebase (with Observe/assertions in DataHub Cloud). OpenMetadata's server and UI are Apache-2.0, while openmetadata-ingestion uses Collate Community License 1.0 (barring competing SaaS) and ~30 connector schemas are Collate-only. Classifyre is 100% Apache-2.0 across every feature and Helm chart, with no paid tier and no SaaS.",
      href: docs.deployment,
      linkLabel: "Apache-2.0 Docker & Helm deployment",
    },
    {
      title:
        "Operational footprint: one container or Helm chart vs. multi-service stacks",
      body: "DataHub runs Kafka, Elasticsearch/OpenSearch, and an RDBMS. OpenMetadata drops Kafka for RDBMS, Elasticsearch/OpenSearch, and Airflow or OMJob. Classifyre starts with one Docker image (4 GB min) and scales on Kubernetes 1.28+ or OpenShift 4.15+ with PostgreSQL and ephemeral scan and query Jobs that scale to zero between runs.",
      href: docs.kubernetes,
      linkLabel: "Kubernetes & OpenShift guide",
    },
    {
      title: "Runtime Python connectors, augmentation, and CRM column lineage",
      body: "Instead of packaging custom plugins and rebuilding ingestion images, Classifyre offers versioned in-app Python notebooks (with tables() + scan() for live SQL over bespoke APIs) and additive-only source augmentation, plus column-level lineage across SQL views and CRMs (Salesforce, HubSpot, Dynamics 365, Attio).",
      href: "/blog/articles/datahub-openmetadata-source-code-audit/",
      linkLabel: "Read the Dec 2026 source code audit",
    },
  ],
  detail: {
    title: "Choose the layer your team actually needs to fix",
    paragraphs: [
      "Most DataHub vs OpenMetadata comparisons still repeat facts from 2023 that no longer match the repositories. Static inspection of DataHub master@a627803 (4 December 2026) and OpenMetadata main@156ea637 (5 December 2026) shows that DataHub removed Great Expectations in v1.8.0 (replaced by its own SQLAlchemy profiler with a greenlet query combiner) and removed its built-in PII classifier, while OpenMetadata's ingestion framework is licensed under Collate Community License 1.0 and runs sequential table profiling without a query combiner (~1 + 3x columns queries per table).",
      "Both remain strong open-source metadata platforms with 100+ connectors. DataHub leads on broad connector coverage (125 plugins including Iceberg and Delta), Kafka metadata streams, and cost-conscious warehouse profiling. OpenMetadata leads on built-in open-source data-quality test suites, Presidio + spaCy PII tagging, and catalog-UI masking.",
      "Classifyre is built for the adjacent problem most mid-sized and regulated teams hit right after standing up a catalog: turning sensitivity findings into live column masking and row filters across PostgreSQL, MySQL, SQL Server, S3/Azure/GCS Delta and Iceberg tables, CRMs, BI tools, and AI agents over MCP — without operating Kafka, Elasticsearch, or Airflow.",
    ],
    href: "/blog/articles/datahub-openmetadata-source-code-audit/",
    linkLabel: "Full commit-pinned code audit (Dec 2026)",
  },
  comparison: {
    title: "Metadata catalogs (DataHub / OpenMetadata) vs. Classifyre",
    asOf: "Based on static code inspection of DataHub master@a627803 (2026-12-04), OpenMetadata main@156ea637 (2026-12-05), and Classifyre v0.9.20, plus a live run of all three on the same data on 6 December 2026.",
    columns: {
      aspect: "Dimension",
      them: "DataHub & OpenMetadata",
      us: "Classifyre (v0.9.20)",
    },
    liveTest: {
      mark: "Live test · 6 Dec 2026",
      title: "We ran all three on the same data",
      lede: "Same Postgres database, Salesforce org, Databricks workspace and storage bucket. Default settings, one read-only login per tool, and Postgres logged every query. DataHub v1.9.1 quickstart, OpenMetadata 2.1.1, Classifyre 0.9.18 with fixes. One run each on one laptop: a rough guide, not a benchmark.",
      columns: ["What we checked", "DataHub", "OpenMetadata", "Classifyre"],
      rows: [
        {
          aspect: "Queries on the shop database (first run)",
          cells: ["234", "8,327", "83"],
        },
        {
          aspect: "Queries to one 13-column customer table",
          cells: ["14", "39", "1"],
        },
        {
          aspect: "Queries per extra column",
          cells: ["+1", "+3", "+0: one read of the table"],
        },
        {
          aspect: "Values kept",
          cells: [
            "20 clear values per column, for anyone who opens the table",
            "No sample rows by default",
            "What it found, shown by role",
          ],
        },
        {
          aspect: "AWS key pasted into support ticket 418",
          cells: [
            "Not found (no tags)",
            "Whole ticket column tagged PII.Sensitive",
            "Found: AWS Access Key, critical",
          ],
        },
        {
          aspect: "How lifetime_value is made",
          cells: ["Column edges", "Column edges", "CASE → SUM → ROUND"],
        },
        {
          aspect: "Delta and Iceberg in a bucket",
          cells: [
            "Delta through a separate source",
            "27 log and data files listed",
            "3 tables you can query",
          ],
        },
        {
          aspect: "Serves the data",
          cells: [
            "No",
            "No",
            "Yes: LIKE 'anna%' on a masked email returns 0 (real: 19)",
          ],
        },
        {
          aspect: "Idle memory, one machine",
          cells: [
            "~4.7 GB, 6 containers",
            "~5.7 GB, 4 containers",
            "~1.95 GB, 1 container",
          ],
        },
      ],
      figures: [
        {
          src: "/blog/assets/images/datahub-openmetadata-live-scorecard.webp",
          alt: "Scorecard from the live test: queries to crm.customers 14, 39 and 1; queries per extra column +1, +3 and +0; values kept; the AWS key in ticket 418; how a value is made; Delta and Iceberg in a bucket; and whether each tool serves the data.",
          caption:
            "The scorecard from the video. Every cell is a result of the live run.",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-profiling-price.webp",
          alt: "OpenMetadata's profiler sent three queries for each of the 13 columns of crm.customers, 39 in total. On Snowflake, BigQuery or Databricks each query uses compute you pay for.",
          caption:
            "Profiling has a price: 3 queries per column on one table, and on a cloud warehouse every query is billed.",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-classifyre-checks.webp",
          alt: "Classifyre: detectors work on one read (Regex, GLiNER2 on your CPU, AI detector, Decision, text and image models, Python checks); quality rules compile into one query per table; source augmentation adds your own Python step to any source.",
          caption:
            "Classifyre's checks: detectors on one read, quality rules as one query per table, and augmentation where you need more.",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-datahub-sample-values.webp",
          alt: "DataHub's Sample Values drawer for the email column of crm.customers, with the stored values blurred.",
          caption:
            "DataHub stores 20 clear sample values per column by default (blurred here).",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-openmetadata-suggested-tags.webp",
          alt: "OpenMetadata's column list for crm.customers with suggested PII.Sensitive tags on email, first_name, last_name and iban.",
          caption:
            "OpenMetadata's auto-classification suggests PII tags per column.",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-classifyre-aws-key-finding.webp",
          alt: "Classifyre finding details: AWS Access Key in fernhollow.support.tickets, critical, 95% confidence.",
          caption:
            "Classifyre names the AWS key in ticket 418 as a critical finding.",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-classifyre-masked-query.webp",
          alt: "Classifyre Query data: a marketing user's query on vip_mailing_list returns full_name and email masked as ****.",
          caption:
            "The read itself: masked columns, and a filter on them cannot be used to guess values.",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-classifyre-column-lineage.webp",
          alt: "Classifyre column lineage canvas: lifetime_value traced through CASE, SUM and ROUND to its source columns.",
          caption:
            "Column lineage with the transformation chain, not only an edge.",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-openmetadata-bucket-files.webp",
          alt: "OpenMetadata lists Delta log JSON files and Parquet part files from the bucket as separate tables.",
          caption:
            "OpenMetadata on the bucket: 40 entries, 27 of them lakehouse log and data files.",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-classifyre-delta-table.webp",
          alt: "Classifyre queries the Delta table in the bucket and returns 4 rows: the row deleted in a later Delta commit is gone.",
          caption:
            "Classifyre reads the Delta table as a table, and honours a later delete.",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-classifyre-kubernetes-parts.webp",
          alt: "Classifyre on Kubernetes with the Helm chart: API, worker, web, query worker, SQL gateway, Keycloak and PostgreSQL with their memory, about 3.1 GiB in total; scan jobs use nothing when idle.",
          caption:
            "Classifyre on Kubernetes (live showcase, chart 0.9.20, data loaded): ~3.1 GiB over 7 parts; scans run as Jobs.",
        },
      ],
      note: "Fernhollow Outfitters is a reference setup modelled on situations we have seen. Query counts come from the Postgres statement log, per login; memory from docker stats and kubectl top.",
      href: "/blog/articles/datahub-openmetadata-source-code-audit/",
      linkLabel: "Read the full write-up with the source-code audit",
    },
    architecture: {
      title: "Metadata graph vs. governed live payload access",
      lede: "DataHub and OpenMetadata index metadata, profile columns and copy static sample rows into search or JSON stores. Classifyre reads a bounded sample once per scan and pairs it with live governed query workers.",
      them: {
        name: "DataHub / OpenMetadata",
        badge: "Metadata catalogs · Kafka/ES/Airflow stacks",
        flow: [
          {
            step: "01 · Metadata & profiling pipelines",
            detail:
              "125 OSS plugins (DataHub) or 106 OSS + ~30 Collate schemas (OpenMetadata) index schemas and stats",
          },
          {
            step: "02 · Static sample copies",
            detail:
              "20 values/col in ES (DataHub default) or up to 50 rows in DB JSON (OpenMetadata auto-classification)",
          },
          {
            step: "03 · Catalog discovery & DQ",
            detail:
              "Browse glossary, lineage, and OSS DQ tests (OpenMetadata); downstream SQL/BI queries stay outside",
          },
        ],
        takeaway:
          "Best when your primary goal is a wide enterprise metadata graph across 100+ tools or OSS data-quality test suites.",
      },
      us: {
        name: "Classifyre",
        badge: "Detection + governed access · 100% Apache-2.0",
        flow: [
          {
            step: "01 · One bounded read per scan",
            detail:
              "Latest (100 newest rows by default), Random or All + pre-built PII/Secrets/YARA packs & custom Regex/GLiNER2/LLM/Python detectors",
          },
          {
            step: "02 · Classification-driven policies",
            detail:
              "Findings automatically drive column masking & hiding alongside directory groups and fail-closed row filters",
          },
          {
            step: "03 · Live masked SQL, BI & MCP",
            detail:
              "Short-lived DuckDB workers enforce masks before WHERE/JOIN/GROUP BY across SQL, BI over PG TLS, and MCP",
          },
        ],
        takeaway:
          "Best when you need PII/secret detection wired straight into live masked SQL, BI, and MCP with a simple Docker or K8s/OpenShift footprint.",
      },
    },
    scorecard: {
      title: "Capability scorecard at a glance",
      lede: "Where DataHub and OpenMetadata lead, and where Classifyre is the stronger fit.",
      items: [
        {
          dimension: "Breadth of built-in metadata connectors (100+ tools)",
          them: { level: "native", label: "125 (DataHub) / 106 (OM)" },
          us: { level: "partial", label: "~40+ plus in-app Python notebooks" },
        },
        {
          dimension: "Live masked SQL, BI (PG TLS), and MCP access enforcement",
          them: { level: "none", label: "Catalog previews only" },
          us: { level: "native", label: "Masks before WHERE/JOIN/GROUP BY" },
        },
        {
          dimension: "Built-in PII & secret detection without plugins",
          them: { level: "partial", label: "OM Presidio; DataHub removed" },
          us: { level: "native", label: "Pre-built packs + local GLiNER2/LLM" },
        },
        {
          dimension: "100% Apache-2.0 across ingestion, features, and Helm",
          them: {
            level: "partial",
            label: "DataHub OSS yes; OM ingestion Collate 1.0",
          },
          us: { level: "native", label: "100% Apache-2.0, no paid tier" },
        },
        {
          dimension: "Operational simplicity (no Kafka, ES, or Airflow)",
          them: { level: "none", label: "Multi-service stacks" },
          us: { level: "native", label: "1 Docker or K8s/OpenShift Helm" },
        },
        {
          dimension: "Checks without per-column profiling queries",
          them: {
            level: "partial",
            label: "Profiling: +1 (DataHub) / +3 (OM) queries per column",
          },
          us: {
            level: "native",
            label: "1 read; quality rules = 1 query per table",
          },
        },
        {
          dimension: "Column-level lineage across SQL views & CRMs",
          them: { level: "supported", label: "Strong warehouse/dbt SQL" },
          us: {
            level: "native",
            label: "SQL chains + Salesforce/HubSpot/Dynamics",
          },
        },
      ],
    },
    tradeoffs: {
      title: "Honest strengths and trade-offs",
      lede: "Every open-source governance platform makes architectural trade-offs. Know them before running a POC.",
      themPros: {
        heading: "Where DataHub & OpenMetadata lead",
        items: [
          "125 OSS plugins (DataHub) and 106 OSS connectors (OpenMetadata) across warehouses, orchestrators, and BI",
          "DataHub's greenlet query combiner and approximate distincts keep cloud-warehouse profiling cheap",
          "OpenMetadata includes open-source data-quality test suites and relational DB profile history",
          "Mature query-log and dbt lineage coverage across large analytics estates",
        ],
      },
      themCons: {
        heading: "Where DataHub & OpenMetadata fall short",
        items: [
          "Neither enforces dynamic column masking or row filters on live SQL, BI, or MCP queries",
          "DataHub removed its built-in PII classifier and copies 20 sample values/col to ES by default",
          "OpenMetadata's ingestion package uses Collate Community License 1.0 and sends ~1 + 3x columns SQL queries per table",
          "Heavier operational stacks (Kafka, Elasticsearch/OpenSearch, Airflow/OMJob)",
        ],
      },
      usPros: {
        heading: "Where Classifyre leads",
        items: [
          "100% Apache-2.0 across every feature and Helm chart, self-hosted with no paid tier or SaaS",
          "Live governed SQL, PostgreSQL TLS BI gateway, and MCP (inheriting the signed-in person's token) with masks applied before WHERE",
          "Simple stack: one Docker image (4 GB min) or one OCI Helm chart for Kubernetes 1.28+ and OpenShift 4.15+",
          "In-app Python custom connectors (including live SQL via tables()/scan()) and additive-only source augmentation",
          "No per-column profiling bill: detectors run on one bounded read, and ODCS quality rules (empty, missing, invalid, duplicate values, row count, freshness, your own SQL) compile into one query per table",
        ],
      },
      usCons: {
        heading: "Classifyre's honest boundaries",
        items: [
          "Narrower built-in metadata connector count (~40+ vs. 100+)",
          "Lighter column profiling (no histograms or percentile statistics) and fewer ready-made data-quality test types than OpenMetadata",
          "Interactive SQL caps (default 10,000 rows, 32 MB, 120 s; 1,000,000-row live-read cap) — not a bulk ETL engine",
          "SQL queries on Snowflake, BigQuery, and Redshift are off-by-default previews; no governed SQL on Athena, Trino, Dremio, Hive, ES, OpenSearch, or Kafka",
          "Stores scan findings (which can include found values) and query results for 24 h; owners/stewards see clear values; direct DB logins must be revoked",
        ],
      },
    },
    chooseWhen: {
      title: "Which one should you shortlist?",
      them: {
        heading: "Choose DataHub or OpenMetadata when",
        items: [
          "You need passive metadata discovery and query-log lineage across 100+ tools right away (DataHub)",
          "You want turnkey open-source data-quality test suites and catalog-level PII tagging (OpenMetadata)",
          "You already enforce row/column access elsewhere and do not need a governed SQL/BI/MCP gateway",
        ],
      },
      us: {
        heading: "Choose Classifyre when",
        items: [
          "You need PII and secret detection connected directly to live masked SQL, BI tools, and MCP agents",
          "You want 100% Apache-2.0 licensing end to end with no paid enterprise edition",
          "You want to run on Docker, Kubernetes, or OpenShift without maintaining Kafka, Elasticsearch, or Airflow",
        ],
      },
    },
    rows: [
      {
        aspect: "Ingestion licence",
        them: "DataHub: Apache-2.0 (Cloud adds Observe) · OpenMetadata: Collate Community License 1.0 (server/UI Apache-2.0)",
        us: "100% Apache-2.0 across every feature, connector, and Helm chart; no paid tier",
      },
      {
        aspect: "Runtime infrastructure",
        them: "DataHub: Kafka + ES + RDBMS · OpenMetadata: RDBMS + ES + Airflow/OMJob",
        us: "Single Docker image (4 GB min) or K8s 1.28+ / OpenShift 4.15+ Helm (PostgreSQL + ephemeral Jobs)",
      },
      {
        aspect: "Profiling & scanning",
        them: "DataHub: in-house SQLAlchemy (GX removed v1.8.0) + combiner · OpenMetadata: sequential, ~1+3x cols, exact distincts",
        us: "Latest (default, 100 newest rows), Random or All sampling; 1 query to a 13-column table in the live test; ODCS quality rules compiled into one query per table",
      },
      {
        aspect: "PII & secret detection",
        them: "DataHub: built-in classifier removed · OpenMetadata: Presidio + spaCy (50–1,000 rows)",
        us: "Pre-built packs (PII, Secrets, YARA, Broken Links, Code Security) + Regex, local CPU GLiNER2, LLM",
      },
      {
        aspect: "Live SQL, BI & MCP access",
        them: "Not supported (metadata previews only)",
        us: "Short-lived DuckDB workers, PostgreSQL TLS BI connections, MCP as signed-in person; masks before WHERE",
      },
      {
        aspect: "Audit log scope",
        them: "Catalog activity & profile history",
        us: "Each table read with SQL recorded with the person who ran it (other reads are not recorded)",
      },
    ],
    note: "Architecture and licence facts come from static inspection of public commits a627803 and 156ea637. Runtime numbers come from one live run on 6 December 2026 (DataHub v1.9.1, OpenMetadata 2.1.1, default settings). Classifyre facts match release v0.9.20.",
    sources: [
      {
        label: "DataHub repository (commit a627803)",
        href: "https://github.com/datahub-project/datahub",
      },
      {
        label: "OpenMetadata repository & ingestion/LICENSE (156ea637)",
        href: "https://github.com/open-metadata/OpenMetadata/blob/156ea637/ingestion/LICENSE",
      },
      {
        label: "DataHub SQL profiling docs",
        href: "https://docs.datahub.com/docs/metadata-ingestion/docs/dev_guides/sql_profiles",
      },
      {
        label: "OpenMetadata profiler workflow docs",
        href: "https://docs.open-metadata.org/latest/how-to-guides/data-quality-observability/profiler/profiler-workflow",
      },
      {
        label: "Classifyre Dec 2026 source code audit",
        href: "/blog/articles/datahub-openmetadata-source-code-audit/",
      },
    ],
  },
  notDo: {
    title: "What Classifyre does not replace",
    body: "Classifyre does not replace a bulk ETL engine (SQL results cap at 10,000 rows / 32 MB / 120 s by default, with a 1,000,000-row live-read cap) or a 125-plugin pure metadata graph if your goal is cataloging dozens of niche orchestrators without live access control. SQL queries on Snowflake, BigQuery, and Redshift are off-by-default previews (scanning Snowflake is separate), and Athena, Trino, Dremio, Hive, Elasticsearch, OpenSearch, and Kafka have no governed SQL. Only table rows read with SQL are recorded in the read log, scan findings and 24-hour query results are stored, owners and stewards see original values, and direct database logins must be revoked to prevent bypass.",
  },
  faq: [
    {
      q: "Does DataHub still use Great Expectations for SQL profiling?",
      a: "No. DataHub removed Great Expectations in v1.8.0 and replaced it with its own SQLAlchemy profiler and greenlet query combiner. File profiling on S3, GCS, and Azure Blob now uses PyArrow and Apache DataSketches.",
    },
    {
      q: "Is OpenMetadata 100% Apache-2.0 licensed?",
      a: "OpenMetadata's server and UI are Apache-2.0, while openmetadata-ingestion (ingestion/LICENSE) is licensed under the Collate Community License 1.0, which allows internal use and modification but prohibits offering a competing SaaS.",
    },
    {
      q: "Does Classifyre profile every column like OpenMetadata?",
      a: "No, on purpose. In our live test OpenMetadata's profiler sent 3 queries per column (39 for a 13-column table) and DataHub 1 per column; on Snowflake, BigQuery or Databricks each of those queries uses compute you pay for. Classifyre reads a bounded sample once per scan and runs its detectors on it (Regex, GLiNER2 on your own CPU, AI detectors, Python checks). Where you need quality checks, you add ODCS rules to a table and they run as one query, after a scan or on a schedule. Source augmentation adds your own Python step to any source to read more, tag assets or add lineage where needed.",
    },
    {
      q: "Can Classifyre run alongside DataHub or OpenMetadata?",
      a: "Yes. Some organisations keep a broad metadata graph for passive cataloging across 100+ systems while running Classifyre as the 100% Apache-2.0 detection and live masked SQL, BI, and MCP access layer.",
    },
  ],
  related: [
    "automated-data-governance",
    "delta-sharing-alternative",
    "data-access-governance",
  ],
};

const deltaSharing: TopicCopy = {
  id: "delta-sharing-alternative",
  name: "Delta Sharing vs Classifyre — or both",
  metaTitle: "Delta Sharing vs Classifyre — or Both? Tested Comparison (2026)",
  metaDescription:
    "Delta Sharing sends files; Classifyre sends governed answers. Tested side by side on the same Delta tables — and from v0.9.23 Classifyre also reads Delta Shares as a source, with PII scans, masking and lineage. 100% Apache-2.0.",
  keywords: [
    "Delta Sharing alternative",
    "Classifyre vs Delta Sharing",
    "Delta Sharing without Databricks",
    "self hosted Delta Sharing",
    "OpenSharing server alternative",
    "Delta Sharing row level security",
    "Delta Sharing column masking",
    "governed zero-copy data sharing open source",
    "OpenSharing 0.1.1 audit",
    "Delta Sharing source",
    "query Delta Sharing tables with SQL",
    "mask Delta Sharing data",
    "scan Delta Sharing for PII",
    "Delta Sharing lineage",
    "Delta Sharing and Classifyre together",
  ],
  h1: "Delta Sharing vs Classifyre — or both? Files, governed answers, and how they work together",
  lede: "Delta Sharing (and its open-source successor OpenSharing, being submitted to LF AI & Data) is a strong open protocol for bulk, zero-copy file transfer from object storage to Spark or Python clients. Classifyre solves the other half of zero-copy sharing: governed live SQL and Data Products across Delta, Iceberg, Parquet, Databricks Delta, PostgreSQL, SQL Server, and CRMs — with automatic PII masking, fail-closed row filters, BI/Excel/ODBC connections, MCP AI agents, and per-table SQL read logging, 100% Apache-2.0 on your own infrastructure. It is not only versus: from v0.9.23 Classifyre reads Delta Shares as a source too, so a recipient can scan, mask, query and trace what a partner shares.",
  demo: "share",
  demoCaption:
    "A business user proposes a join of CRM customers with lakehouse orders without seeing raw rows; the data team publishes a governed Data Product whose inherited masking floor cannot be weakened.",
  mascot: "looking-around",
  mascotAlt: "Classifyre vs Delta Sharing architectural comparison",
  pointsTitle: "Where Delta Sharing and Classifyre solve different problems",
  points: [
    {
      title: "Use both: read a Delta Share as a Classifyre source",
      body: "From v0.9.23, paste the endpoint and bearer token from a profile file and Classifyre lists the shared tables, scans them for personal data and secrets, masks the columns it finds, and lets your people query the share live with SQL under your own row filters, Data Products and SQL connections. When the sharing server reports where a table is stored (OpenSharing does), the shared table is linked in lineage to the Delta table in your bucket. Tested end to end with OpenSharing and the official delta-sharing client.",
      href: docs.deltaSharingSource,
      linkLabel: "Delta Sharing as a source",
    },
    {
      title: "Row filters & column masking built into every read",
      body: "Delta Sharing has no row- or column-level security in its protocol; Databricks refuses to share tables with row filters or column masks directly and requires provider-paid dynamic views. Classifyre enforces automatic PII and secret masking (redacted, last four, deterministic hash, NULL, or free-text identifier scrubbing) and fail-closed row filters inside the query engine — and Data Products inherit them as a strict floor that not even a tenant admin can weaken.",
      href: docs.dataProducts,
      linkLabel: "How Data Products work",
    },
    {
      title: "Self-hosted Apache-2.0 ready today — not a demo YAML server",
      body: "Static inspection of delta-io/delta-sharing (commit e65eb45) and OpenSharing (commit f8287e3) shows the legacy reference server is deprecated (unauthenticated by default, 2010–2021 dependencies such as Jackson 2.6.7 and slf4j 1.6.1) while OpenSharing Server 0.1.1 ships only a demo YAML catalog, Delta-only serving, no TLS, and prefix-wide SAS/OAuth URLs on Azure and GCS. Classifyre ships its complete UI, directory sync, masking, SQL gateway, and Kubernetes/OpenShift Helm chart under Apache-2.0.",
      href: "/blog/articles/delta-sharing-opensharing-source-code-audit/",
      linkLabel: "Read the Dec 2026 code audit",
    },
    {
      title:
        "Zero-copy across databases, lakehouses, and CRMs — not just Delta",
      body: "Classifyre reads tables where they live without copying them first and joins up to eight sources in one live query: Delta and Iceberg tables on S3/MinIO/R2/Azure/GCS, Iceberg REST catalogs, Databricks Unity Catalog Delta tables, Parquet/CSV/JSON/Avro, PostgreSQL, MySQL, SQL Server, Salesforce, HubSpot, Dynamics 365, Attio, ODBC, and custom Python connectors.",
      href: docs.dataQuery,
      linkLabel: "Queryable sources & SQL",
    },
    {
      title: "Selective SQL results instead of whole-file downloads",
      body: "Delta Sharing filters are file-pruning hints only — recipients download whole Parquet files and filter locally, which drives cross-region or cross-cloud egress. Classifyre reads only the needed Parquet columns and row groups, filters and aggregates inside your infrastructure, and sends only the masked result over TLS to Power BI, Excel, Tableau, DBeaver, ODBC, or MCP AI agents.",
      href: docs.sqlConnections,
      linkLabel: "SQL connections for BI tools",
    },
  ],
  detail: {
    title: "Out-of-data-path file vending vs. in-data-path governed queries",
    paragraphs: [
      "Every strength and limitation of both tools comes from one architectural choice. Delta Sharing keeps the server out of the data path: the server checks a bearer token, reads the Delta log, and hands back pre-signed URLs or temporary storage credentials so the recipient downloads Parquet files straight from S3, ADLS, or GCS. That makes Delta Sharing ideal when an external Spark cluster needs to ingest tens of gigabytes or terabytes and pay for its own compute.",
      "That same design creates hard governance walls for everyday analytical, BI, and cross-departmental sharing. Because the sharing server never sees the rows, it cannot mask personal columns, cannot enforce row filters without maintaining separate tables or provider-paid dynamic views, cannot join a Delta table with PostgreSQL or Salesforce, and cannot see which files a recipient actually downloaded from object storage. In open source, the legacy reference server is deprecated and OpenSharing Server 0.1.1 is still early-stage and Delta-only — so production Delta Sharing governance remains tied to commercial Databricks Unity Catalog.",
      "Classifyre sits in the data path on purpose. Each query runs in its own short-lived DuckDB worker on your infrastructure, reading tables where they live without copying them first. Column masks and row filters apply across WHERE, JOIN, and GROUP BY, conditions on masked columns never reach the source system, and every table read with SQL is recorded with who ran it and through which tool. Underlying table owners grant time-bound approval when a Data Product reads their table and can block it in one click.",
    ],
    href: "/blog/articles/delta-sharing-opensharing-source-code-audit/",
    linkLabel: "Read the commit-pinned Delta Sharing & OpenSharing code audit",
  },
  comparison: {
    title: "Classifyre vs Delta Sharing / OpenSharing: technical comparison",
    asOf: "Based on static inspection of delta-io/delta-sharing (1.5.0, commit e65eb45), OpenSharing Server (0.1.1, commit f8287e3), Databricks public documentation, and Classifyre v0.9.21 as of December 2026.",
    columns: {
      aspect: "Capability",
      them: "Delta Sharing / OpenSharing",
      us: "Classifyre (v0.9.21)",
    },
    liveTest: {
      mark: "Live test · 8 Dec 2026",
      title: "We ran OpenSharing and Classifyre on the same Delta tables",
      lede: "A very common setup: a retailer shares orders and customers with its delivery partner. The same Delta tables on S3, served once by the open-source OpenSharing server and once by Classifyre, with default settings. The partner read both with the tools each one expects. One run on one laptop: a rough guide, not a benchmark.",
      columns: ["What we checked", "OpenSharing (Delta Sharing)", "Classifyre"],
      rows: [
        {
          aspect: "Who the partner is",
          cells: [
            "Whoever holds the bearer token in the profile file",
            "A named person, signed in through the identity server",
          ],
        },
        {
          aspect: "What one login reads",
          cells: [
            "The whole share: 2,400 customers, 8 columns, 2,400 e-mails and 2,027 IBANs in clear",
            "One Data Product; the tables behind it answer table_not_available",
          ],
        },
        {
          aspect: "EU rows only",
          cells: [
            "Not in the protocol. A JSON hint on the partition column pruned to one file; the SQL hint sent all three",
            "Row filter in the engine: EU 248,763 orders, UK and US never visible",
          ],
        },
        {
          aspect: "Customer e-mail",
          cells: [
            "In clear",
            "Deterministic hash, still joinable; WHERE email LIKE '%@%' returns 0",
          ],
        },
        {
          aspect: "Bytes to answer a 24-row EU monthly total",
          cells: ["2,901,179 to 4,436,497 bytes of Parquet", "760 bytes"],
        },
        {
          aspect: "Transport",
          cells: [
            "Plain HTTP; TLS is yours to add in front",
            "TLS 1.3; plain connections refused",
          ],
        },
        {
          aspect: "After access is revoked",
          cells: [
            "Protocol answers 404, but a file link already handed out still downloads (links last about an hour)",
            "The next query is refused",
          ],
        },
        {
          aspect: "Record of reads",
          cells: [
            "No request log; files are downloaded from S3, past the server",
            "Every table read with SQL, with the person and the dataset it went through",
          ],
        },
        {
          aspect: "Bulk, time travel, change data feed",
          cells: [
            "Yes: scales with object storage, the recipient pays compute",
            "No: 10,000 rows / 32 MB / 120 s per query by default",
          ],
        },
        {
          aspect: "Used together",
          cells: [
            "Serves the share",
            "Reads it as a source: 1,496 findings, masks set on the first scan, live SQL in about 2 s",
          ],
        },
      ],
      figures: [
        {
          src: "/blog/assets/images/delta-sharing-live-egress.webp",
          alt: "Same question, monthly EU revenue: Delta Sharing downloaded 2,901,179 bytes of Parquet in the best case; Classifyre sent the partner 760 bytes, the 24 result rows.",
          caption:
            "Files vs answers: the same 24-row question, measured on the wire.",
        },
        {
          src: "/blog/assets/images/delta-sharing-live-tradeoffs.webp",
          alt: "Different jobs. Delta Sharing gives the partner whole tables, the partner computes at any scale, with a bearer token and no rows or masks in the protocol. Classifyre gives answers, computed on your side within default limits, to a person in a group until a date, with masks inside the query engine.",
          caption: "Files for bulk, answers for control.",
        },
        {
          src: "/blog/assets/images/delta-sharing-live-source-findings.webp",
          alt: "Classifyre findings page for the partner's workspace: 1,496 findings from the first scan of a Delta Share, 421 critical, 771 high, 304 medium.",
          caption:
            "Using both: the share read as a Classifyre source, 1,496 findings on the first scan.",
        },
        {
          src: "/blog/assets/images/delta-sharing-live-lineage.webp",
          alt: "Classifyre lineage view: partner_share.sales.customers, the shared table, linked by a VIEW OF edge to the customers Delta table in the retailer's S3 lake.",
          caption:
            "Where a shared table comes from: lineage from the share back to the Delta table in the bucket.",
        },
      ],
      note: "Every cell is a result of the live run (OpenSharing 0.1.1, delta-sharing Python client 1.5.0, Classifyre on this release's code). The partner and retailer follow a typical setup; servers, queries and screens are real.",
      href: "/blog/articles/delta-sharing-opensharing-source-code-audit/",
      linkLabel: "The code audit behind the static findings",
    },
    architecture: {
      title: "How data reaches the consumer",
      lede: "Delta Sharing vends storage URLs to whole files; Classifyre evaluates governed SQL in place and returns only masked, filtered rows.",
      them: {
        name: "Delta Sharing / OpenSharing",
        badge: "Out of data path · File vending",
        flow: [
          {
            step: "1. Authenticate",
            detail:
              "Recipient presents a share-wide bearer token (profile.json) or Databricks OIDC token.",
          },
          {
            step: "2. List & sign files",
            detail:
              "Server replays the Delta log, applies best-effort partition hints, and signs Parquet URLs or vends prefix credentials.",
          },
          {
            step: "3. Direct storage download",
            detail:
              "Client downloads whole Parquet files straight from S3/ADLS/GCS (invisible to sharing-server logs) and re-filters locally.",
          },
        ],
        takeaway:
          "Recipient pays compute and scales with object storage — but no protocol-level masking, no row filters, and whole-file egress.",
      },
      us: {
        name: "Classifyre",
        badge: "In data path · Governed SQL broker",
        flow: [
          {
            step: "1. Sign in & authorize",
            detail:
              "Personal identity (OIDC/SAML/directory groups), personal TLS SQL connection, or signed-in user's MCP token.",
          },
          {
            step: "2. In-place DuckDB query",
            detail:
              "Short-lived worker reads only needed Parquet columns/row groups or live source rows across up to 8 sources, applying masks & row filters.",
          },
          {
            step: "3. Masked result & SQL audit",
            detail:
              "Compact filtered result returns to Web SQL, Power BI, Excel, Tableau, ODBC, or AI agent; table SQL read is recorded with user and tool.",
          },
        ],
        takeaway:
          "Enforces PII masking, strict-floor Data Products, cross-source joins, and SQL read logs — bounded for analytical/BI reads, not bulk ETL.",
      },
    },
    visualExhibits: {
      mark: "Code audit & measurements · Dec 2026",
      title:
        "Visual breakdown: architecture, OSS readiness, and in-place Parquet speed",
      lede: "Key findings from inspecting delta-io/delta-sharing (e65eb45) and OpenSharing (f8287e3) alongside Classifyre's measured in-place DuckDB query worker.",
      figures: [
        {
          src: "/blog/assets/images/delta-sharing-two-architectures.png",
          alt: "Two-column architecture diagram comparing Out-of-Data-Path file vending in Delta Sharing and OpenSharing against In-Data-Path governed SQL Data Products in Classifyre.",
          caption:
            "Where the server sits determines who pays compute — and whether row filters or masking can exist.",
        },
        {
          src: "/blog/assets/images/delta-sharing-oss-audit-matrix.png",
          alt: "Audit table comparing legacy delta-sharing-server (deprecated, unauthenticated by default, Jackson 2.6.7), OpenSharing Server 0.1.1 (Delta-only, demo YAML, no TLS, prefix-wide Azure/GCS URLs), and Classifyre v0.9.21 (100% Apache-2.0, TLS 1.3, 5 masking modes, 8-source joins).",
          caption:
            "Static source-code audit of self-hosted open-source readiness as of December 2026.",
        },
        {
          src: "/blog/assets/images/delta-sharing-parquet-worker-timings.png",
          alt: "Horizontal bar chart of Classifyre dev-stack DuckDB worker query timings on a 60-million-row 2.5 GB Parquet file: SELECT * (10k cap) 3 s, GROUP BY 2M groups 5 s, full COUNT and SUM 6 s, Top 20 7 s, GROUP BY 60M groups spilled to disk 51 s, zero OOMs.",
          caption:
            "In-place Parquet pruning on one 1-CPU / 2-GiB worker (dev-stack measurement, not a customer benchmark) — interactive analytical reads without whole-file client downloads.",
          fullWidth: true,
        },
      ],
      note: "Legacy server findings come from read-only static inspection. In December 2026 we also ran OpenSharing live next to Classifyre on the same Delta tables: plain HTTP without TLS, Delta-only serving, no read log, and signed file links that keep working after a revoke were all confirmed. Want the file paths, line numbers, and Python client audit?",
      href: "/blog/articles/delta-sharing-opensharing-source-code-audit/",
      linkLabel: "Read the full source code audit",
    },
    scorecard: {
      title: "Capability scorecard",
      lede: "Comparison reflects self-hosted open-source capabilities, noting where Delta Sharing relies on commercial Databricks Unity Catalog.",
      items: [
        {
          dimension: "Zero-copy (no table duplication)",
          them: { level: "native", label: "Direct object-store reads" },
          us: {
            level: "native",
            label: "In-place SQL & enforced Data Products",
          },
        },
        {
          dimension: "Row filters & column masking",
          them: { level: "none", label: "None in protocol (UC dynamic views)" },
          us: { level: "native", label: "Auto-masking, strict floor & RLS" },
        },
        {
          dimension: "Self-hosted open-source readiness",
          them: {
            level: "partial",
            label: "Legacy deprecated; OS 0.1.x early",
          },
          us: { level: "native", label: "100% Apache-2.0, Docker & Helm" },
        },
        {
          dimension: "Multi-source joins (DBs + Lake + CRM)",
          them: { level: "none", label: "Delta only in OSS (Iceberg in UC)" },
          us: { level: "native", label: "Join up to 8 heterogeneous sources" },
        },
        {
          dimension: "BI, Excel, Tableau & MCP AI agents",
          them: { level: "partial", label: "PBI import; Tableau deprecated" },
          us: { level: "native", label: "PostgreSQL TLS wire + MCP server" },
        },
        {
          dimension: "Bulk multi-TB Spark ETL & CDF streaming",
          them: { level: "native", label: "Scales with S3/ADLS + CDF" },
          us: { level: "none", label: "Governed analytical reads only" },
        },
      ],
    },
    tradeoffs: {
      title: "Honest strengths and trade-offs",
      lede: "Neither tool replaces the other in every scenario — pick based on whether you need bulk file transport or governed analytical access.",
      themPros: {
        heading: "Where Delta Sharing / OpenSharing excels",
        items: [
          "Server stays out of the data path: throughput scales directly with object storage and the recipient pays compute.",
          "Supports time travel, Change Data Feed (CDF), and pull-based Spark Structured Streaming for incremental downstream syncs.",
          "Mature commercial ecosystem inside Databricks Unity Catalog, including D2D sharing, SAP BDC Connect, and Snowflake via Iceberg REST.",
        ],
      },
      themCons: {
        heading: "Where Delta Sharing / OpenSharing falls short",
        items: [
          "No row-level security or column masking in the protocol; Databricks refuses to share masked or row-filtered tables directly.",
          "Self-hosted open source is fragmented: legacy server is deprecated (no default auth, 2010–2021 dependencies) and OpenSharing Server 0.1.1 ships only a demo YAML catalog, Delta-only scope, no TLS, and prefix-wide SAS/OAuth URLs on Azure and GCS.",
          "Whole Parquet files are downloaded (predicates are hints only), creating cross-cloud egress risk, incomplete download audit logs, and deprecated Tableau support.",
        ],
      },
      usPros: {
        heading: "Where Classifyre excels",
        items: [
          "100% Apache-2.0 open source with no enterprise paywall: full UI, directory sync, automatic PII/secret detection, masking, row filters, Data Products (ODPS v1.1 + ODCS v3.2), and Kubernetes/OpenShift Helm chart.",
          "Data Products run live queries across up to 8 sources (Delta, Iceberg, Parquet, Databricks Delta, PostgreSQL, MySQL, SQL Server, CRMs) — or bind externally built dbt/Databricks tables — inheriting source masks as an unbreakable strict floor.",
          "Personal, expiring, revocable PostgreSQL-compatible TLS connections for Power BI, Excel, Tableau, DBeaver, and ODBC, plus MCP AI agents that never read more than their signed-in user.",
          "Every table read with SQL is logged with user, connection/tool, and Data Product; underlying table owners grant time-bound consent and can block a Data Product in one click.",
        ],
      },
      usCons: {
        heading: "Honest limitations of Classifyre",
        items: [
          "Built for governed analytical, BI, export, and AI-agent reads — not bulk multi-TB Spark ETL. Default SQL limits are 10,000 rows / 32 MB and 120 s (configurable; exports 1M–10M rows), and provider infrastructure runs the DuckDB workers.",
          "Reads Delta Shares as a recipient (from v0.9.23) but does not serve the Delta Sharing protocol itself: no profile.json for your own recipients, no Change Data Feed, no time travel, no Spark streaming. A do-it-yourself bridge recipe can serve small governed answers over the protocol; it is not part of the product.",
          "On Databricks, only Unity Catalog Delta tables can be queried (views cannot). Engines such as Athena, Trino, Dremio, Hive, Elasticsearch, OpenSearch, and Kafka have no governed SQL.",
        ],
      },
    },
    chooseWhen: {
      title: "How to choose between Delta Sharing and Classifyre",
      them: {
        heading: "Choose Delta Sharing / OpenSharing if…",
        items: [
          "You already run commercial Databricks Unity Catalog and need to exchange gigabytes or terabytes directly with external Spark, Databricks, Snowflake, or SAP BDC consumers.",
          "Recipients must pay 100% of query compute and need Change Data Feed (CDF) incremental syncs or time travel.",
          "You are comfortable curating separate unmasked/pre-filtered tables or paying for Databricks dynamic-view materialization.",
          "A partner sends you a Delta Share — and then add Classifyre on your side to scan, mask, and govern what you received.",
        ],
      },
      us: {
        heading: "Choose Classifyre if…",
        items: [
          "You need zero-copy sharing with automatic PII masking, deterministic hashed joins, and fail-closed row filters enforced on every read.",
          "You want a production-ready, 100% Apache-2.0 self-hosted platform on Docker, Kubernetes, or OpenShift without buying Databricks.",
          "Consumers use Power BI, Excel, Tableau, SQL, or MCP AI agents and need curated datasets joining Delta or Iceberg tables with PostgreSQL, SQL Server, MySQL, or CRMs.",
        ],
      },
    },
    rows: [
      {
        aspect: "Open-source self-hosting",
        them: "Legacy server deprecated; OpenSharing Server 0.1.1 is Delta-only with demo YAML catalog and no TLS",
        us: "100% Apache-2.0, single Docker image (4 GB min) and Kubernetes/OpenShift Helm chart with IdP sync and TLS 1.3",
      },
      {
        aspect: "Row filters & column masking",
        them: "Not in protocol; Databricks blocks sharing masked/RLS tables (workaround: provider-paid dynamic views)",
        us: "Automatic classification-driven masks (5 modes) + fail-closed row filters; strict-floor inheritance on Data Products",
      },
      {
        aspect: "Supported sources for sharing",
        them: "Delta tables in OSS 0.1.1 (Iceberg, volumes, models in commercial Databricks)",
        us: "Delta, Iceberg, Parquet/CSV/JSON/Avro, Iceberg REST, Databricks Delta, PostgreSQL, MySQL, SQL Server, CRMs, ODBC, custom Python",
      },
      {
        aspect: "Cross-source joins",
        them: "None in server (recipient joins downloaded files locally)",
        us: "Join up to 8 heterogeneous sources in one live query or Data Product",
      },
      {
        aspect: "Data transfer & egress",
        them: "Whole Parquet files downloaded straight from object storage; filters are hints only",
        us: "Parquet column/row-group pruning + server-side filtering and aggregation; only masked result rows leave",
      },
      {
        aspect: "BI, SQL & AI Agent access",
        them: "Spark, Python, Power BI (import, 1M default); Tableau deprecated; no governed MCP",
        us: "PostgreSQL TLS endpoint (Power BI import, Excel, Tableau, DBeaver, JDBC/ODBC) + governed MCP AI agents",
      },
      {
        aspect: "Audit trail",
        them: "Server logs query/metadata calls only; actual file downloads require joining object-storage logs",
        us: "Every table read with SQL is recorded with signed-in user, connection/tool, and Data Product",
      },
      {
        aspect: "Bulk throughput & CDF",
        them: "Scales with object storage; time travel, CDF, and Spark streaming; recipient pays compute",
        us: "Bounded analytical reads (10k rows / 32 MB default, exports 1M–10M rows); live current state only; provider runs workers",
      },
    ],
    note: "Using both: from v0.9.23, Classifyre reads Delta Shares as a source (recipient side). Classifyre governs queries routed through Classifyre (direct analyst and shared BI logins on underlying sources must be revoked). Classifyre stores scan findings (which can include matched values) and query results for 24 hours on your own infrastructure.",
    sources: [
      {
        label: "delta-io/delta-sharing (commit e65eb45)",
        href: "https://github.com/delta-io/delta-sharing",
      },
      {
        label: "OpenSharing-IO/OpenSharing (commit f8287e3)",
        href: "https://github.com/OpenSharing-IO/OpenSharing",
      },
      {
        label: "Classifyre Dec 2026 code audit",
        href: "/blog/articles/delta-sharing-opensharing-source-code-audit/",
      },
      { label: "Classifyre Data Products docs", href: docs.dataProducts },
      { label: "Classifyre SQL Connections docs", href: docs.sqlConnections },
      {
        label: "Classifyre Delta Sharing source docs",
        href: docs.deltaSharingSource,
      },
      {
        label: "Delta Sharing bridge recipe (not part of the product)",
        href: docs.deltaSharingBridge,
      },
    ],
  },
  notDo: {
    title: "What Classifyre does not do",
    body: "Classifyre is not a bulk multi-terabyte ETL transport and does not serve the external Delta Sharing REST protocol (profile.json files, Change Data Feed, time travel, or Spark Structured Streaming); from v0.9.23 it reads Delta Shares as a recipient, and a bridge you run yourself can serve small governed answers over the protocol. On Databricks, only Unity Catalog Delta tables can be queried (views cannot). Engines such as Athena, Trino, Dremio, Hive, Elasticsearch, OpenSearch, and Kafka have no governed SQL. Scheduled workspace storage refresh (Parquet/Delta) and external sharing protocol support are planned under Coming next — not shipped today. Only table rows read with SQL are recorded in the read log, not every metadata view. Power BI works best in Import mode (DirectQuery takes seconds per visual), and directory-only offboarding stops SQL connections within 30 days unless the account is disabled in the identity server (which stops them within a minute).",
  },
  faq: [
    {
      q: "Is it Delta Sharing vs Classifyre, or can I use both?",
      a: "Both. Delta Sharing is the right tool to send whole tables in bulk; Classifyre is the right tool to send governed answers with masks and row filters. From v0.9.23 Classifyre also reads Delta Shares as a source, so the recipient of a share can scan it for personal data, mask it, and give their own people only what they need.",
    },
    {
      q: "Can Classifyre read a Delta Share?",
      a: "Yes, from v0.9.23. Add a Delta Sharing source with the endpoint and bearer token from the profile file you received. Classifyre lists every shared table the token sees, scans them for personal data and secrets, and queries them live with SQL; each query asks the sharing server for the table's current files and reads only the columns and row groups it needs. By default the source refuses plain-HTTP servers and file links, links to private or internal addresses, and redirects. It works with Databricks, OpenSharing and other Delta Sharing servers, and was tested end to end with OpenSharing.",
    },
    {
      q: "Can I see which of my tables a Delta Share exposes?",
      a: "Yes, when the sharing server reports where each shared table is stored, as OpenSharing does. Add your own share as a Delta Sharing source in the workspace that already scans your bucket, and Classifyre links each shared table in lineage to the Delta table it is served from, with the findings of both. A recipient without access to your bucket sees only where the data lives.",
    },
    {
      q: "Can a tool that only speaks Delta Sharing read masked Classifyre data?",
      a: "Yes, with a small bridge you run yourself; it is not built into Classifyre. The bridge answers the Delta Sharing protocol from one person's Classifyre SQL connection, so the official delta-sharing client (for example pandas load_as_pandas) receives only masked, row-filtered rows, and every table read is recorded under that connection. Each table is a query answer bounded by the connection's limits (10,000 rows by default), with no time travel or change data feed. For bulk, use Delta Sharing itself.",
    },
    {
      q: "Can Classifyre replace Delta Sharing if we already use Databricks?",
      a: "It depends on the workload. Keep Databricks Delta Sharing for multi-terabyte Spark-to-Spark transfers, Change Data Feed pipelines, or Marketplace sharing. Use Classifyre alongside Databricks when business teams, BI tools (Power BI, Excel, Tableau), or AI agents need masked, row-filtered datasets that join Databricks Unity Catalog Delta tables with PostgreSQL, SQL Server, or CRMs — without paying for Databricks dynamic-view materialization or copying tables.",
    },
    {
      q: "Can we share a dataset with an external auditor or partner in Classifyre today?",
      a: "Yes, for known external partners, clients, or auditors. Create an isolated group (such as /partners or /auditors) in your identity server with an expiring grant on one workspace or Data Product, and issue personal, expiring SQL connections or web access. Every column mask and row filter applies automatically, and disabling the account in the identity server stops access within a minute. For high-volume public data marketplaces with thousands of anonymous consumers, use a protocol built for file vending.",
    },
    {
      q: "Does Classifyre copy our tables when we create a Data Product?",
      a: "No. Live query Data Products execute in place against your underlying tables whenever someone queries them, and External Data Products bind tables already materialized by dbt, Databricks, or Spark — nothing is duplicated into another warehouse. Classifyre does store scan findings (which can include matched values) and query results (which expire after 24 hours) on your own infrastructure.",
    },
    {
      q: "Can a tenant admin or publisher remove a mask on a Data Product?",
      a: "No. Data Products inherit column classifications, masks, Restricted column blocks, and row filters from the underlying tables as a strict floor. Nobody — not even a tenant admin — can make a column of a Data Product show more than it inherits. Table owners grant time-bound approval when a Data Product reads their table and can click Block at any time.",
    },
  ],
  related: [
    "unity-catalog-alternative",
    "data-access-governance",
    "immuta-alternative",
  ],
};

const automatedGovernance: TopicCopy = {
  id: "automated-data-governance",
  name: "Approve-by-Exception Governance",
  metaTitle:
    "Approve-by-Exception Data Governance: Guarded Agents & Live Masking",
  metaDescription:
    "Scale data governance across 300+ datasets without approval fatigue or duplication. Auto-approve masked access and Data Product consent backed by DuckDB masks, reuse Certified Data Products, and triage ODCS quality with human-in-the-loop escalation.",
  keywords: [
    "automated data governance",
    "approve by exception data governance",
    "auto approve data access requests",
    "stop dataset sprawl",
    "human in the loop data governance",
    "odcs data quality triage",
    "open source governance agent",
  ],
  h1: "Approve-by-exception data governance — with live masking and human sign-off.",
  lede: "Manual ticket queues break the moment you govern hundreds of datasets and AI assistants. Classifyre lets your self-hosted governance agents auto-approve routine masked access and safe masked Data Product owner consent backed by engine-enforced masks, check existing Certified Data Products before creating duplicates, and triage failing sources and ODCS quality rules — escalating every unmasked, Restricted, or ambiguous call to a human owner with zero writes back to your source databases.",
  demo: "agents",
  demoCaption:
    "Switch between the three live workflows: (1) auto-approving masked access while escalating unmasked requests, (2) checking Certified Data Products before creating duplicates, and (3) tracing failing ODCS quality rules and broken scans without touching source databases.",
  mascot: "looking-at-you",
  mascotAlt: "Mr. Fyre reviewing an approve-by-exception governance rule sheet",
  pointsTitle:
    "Why manual governance breaks at scale — and how guarded automation fixes it.",
  points: [
    {
      title: "Kill approval fatigue with deterministic masking",
      body: "When stewards review every routine request by hand, they start rubber-stamping tickets while analysts wait days and export shadow CSVs. Because Classifyre enforces column masks (hashed, last-four, redacted, hidden) and row filters inside the DuckDB query engine, routine masked requests can be auto-approved safely — reserving human review for unmasked or Restricted exceptions.",
      href: docs.agents,
      linkLabel: "Automated Agents docs",
    },
    {
      title: "Search before create: end dataset sprawl",
      body: "Growing data teams end up with five slightly different versions of customers and an endless ad-hoc request queue. When someone proposes a Data Product, your agent checks the existing certified ones first, recommends the one that fits, and checks the inherited column masks before anything new is published.",
      href: docs.dataProducts,
      linkLabel: "Data Products",
    },
    {
      title:
        "Guarded source & ODCS quality triage — never silent data mutation",
      body: "Engineers rightly distrust black-box “self-healing data” that silently alters production tables or relaxes failing tests. When an ODCS quality check fails or a scan breaks, Classifyre agents inspect error logs, trace column lineage and affected downstream Data Products, repair safe Classifyre scan settings (testing connectivity first), or place a reversible action brief on your Dashboard — never writing back to source databases.",
      href: docs.agentsCreating,
      linkLabel: "Templates & dry-run testing",
    },
    {
      title: "Live owner permissions & separate audit provenance",
      body: "Every agent belongs to a real person and evaluates their live IAM roles and asset ownership on every single run — revoke access or step down as owner and the agent stops immediately. Destructive tools (source deletes, finding purges, role escalation) are hard-blocked, hourly run caps bound cost, and Settings → Activity tags every agent action under the Agent channel as Owner · via Agent name.",
      href: docs.agentsSafety,
      linkLabel: "Permissions, safety & activity",
    },
  ],
  visualExhibits: {
    mark: "Architecture & trust boundaries",
    title: "Deterministic engine guardrails outside the LLM",
    lede: "Auto-approval is safe only because masking, row filters, permission checks, and read-only source boundaries are enforced in code — never left to model judgment.",
    figures: [
      {
        src: "/marketing/diagrams/automated-governance-architecture.svg",
        alt: "Architecture diagram showing workspace events passing through a live owner permission gate into scoped governance agents, splitting into deterministic engine-enforced safe actions and Dashboard human-in-the-loop escalation, logged under the Agent channel with zero writes to source databases.",
        caption:
          "Event-driven approve-by-exception flow: live IAM re-evaluation on every run, hard-blocked destructive tools, separate Agent audit channel, and a strict read-only boundary to source databases.",
        fullWidth: true,
      },
      {
        src: "/marketing/diagrams/automated-governance-trust-tiers.svg",
        alt: "Three-stage progressive autonomy diagram: Stage 01 Dry-Run Test (read-only), Stage 02 Read and Flag for Human Review, Stage 03 Scoped Act by exception, backed by five deterministic guardrails outside the LLM.",
        caption:
          "Roll out gradually: verify rules in Dry-Run (zero state changes), run Read & Flag for Review into Dashboard → Waiting on you, then enable Scoped Act only for chosen action areas.",
        fullWidth: true,
      },
    ],
    note: "Verified live on Classifyre v0.10.x against Lakehouse Lab PostgreSQL and S3 tables with real automated agent runs across access approvals, Data Product reuse triage, ODCS quality failures, and broken scan recovery.",
    href: docs.agents,
    linkLabel: "Read the Automated Agents guide",
  },
  detail: {
    title: "How tiered rollout works in practice",
    paragraphs: [
      "Start with zero risk in Dry-Run mode. Pick a starter template — Access Request Reviewer, Data Product Proposal Triage, Data Quality Watchdog, Failed Scan Auto-Fixer, or Finding Spike Triage — write your rules in plain language, and run a read-only test against real workspace context. Mutating tools stay disabled while you verify exactly what the agent checks and recommends.",
      "Next, run in Read & Flag mode so every matching workspace event produces a short brief in Dashboard → Waiting on you with an urgency badge, downstream Data Product impact, and direct link to the item. You keep final sign-off on every ticket while cutting investigation time from twenty minutes to ten seconds.",
      "When your team trusts the rules, turn on Act only for narrow areas you already hold permissions for — such as approving masked 90-day data-reader requests or safe masked Data Product owner consent on tables you own, linking matching Certified Data Products, or fixing safe scan configuration errors after a passing connection test. Every change is capped per hour, tracked by token usage and USD cost, and recorded separately in Settings → Activity.",
    ],
    href: docs.agentsSafety,
    linkLabel: "Review full safety model & hard-blocked tools",
  },
  notDo: {
    title: "What Classifyre's governance agents do not do",
    body: "Honest boundaries matter more than AI hype. Automated Agents never write back to, alter, or “self-heal” rows inside your source databases — they operate strictly inside Classifyre's governance, dataset, and scan layer. They cannot auto-approve unmasked access to Restricted columns (only a table's or source's owners and stewards see Restricted values in clear; owners and stewards always see clear values on assets they govern). Classifyre records every table read with SQL in the read log, not every non-SQL UI view. If you connect an external LLM provider for agents, prompts and tool outputs sent to that provider leave your network — connect a local or VPC-hosted OpenAI-compatible model if every token must stay on-premises. Classifyre does not currently hold SOC 2 or ISO 27001 certification.",
  },
  faq: [
    {
      q: "Why is auto-approving masked access safe here when it isn't in a passive catalog?",
      a: "Passive metadata catalogs do not sit in the query path, so approving a ticket there still depends on separate database scripts or manual grants. Classifyre enforces column masks (redacted, last-four, hashed, empty, hidden) and fail-closed row filters inside its DuckDB query engine across the SQL workbench, BI connections, Data Products, and MCP — so even an auto-approved masked grant can never reveal raw personal or Restricted values.",
    },
    {
      q: "Can an automated agent escalate privileges or act after someone leaves the team?",
      a: "No. Every agent belongs strictly to the signed-in person who created it (not even a Workspace admin can create or edit an agent acting as someone else). On every run, Classifyre evaluates the owner's live IAM roles and asset ownership; if the owner loses Agent author, leaves a group, or stops owning a table, their agent stops immediately. Destructive operations such as deleting sources or purging findings are hard-blocked.",
    },
    {
      q: "How does search-before-create stop duplicate Data Products?",
      a: "When someone proposes a Data Product, the Data Product Proposal Triage agent searches the existing Data Products in the workspace first. If a certified one already covers the tables and columns, the agent puts a note naming it on the team’s dashboard, so no duplicate is built.",
    },
    {
      q: "Does quality or source triage ever modify our production source databases?",
      a: "Never. Classifyre connects to source databases read-only. When an ODCS quality check fails, the Data Quality Watchdog inspects recent scan runs, traces column lineage and every downstream Data Product reading that table, and posts a plain-English review brief on your Dashboard. Failed Scan Auto-Fixer only adjusts safe Classifyre source settings (such as a wrong port) after verifying connectivity with a test.",
    },
    {
      q: "Can we run Governance Agents completely self-hosted without sending data to OpenAI or Anthropic?",
      a: "Yes. Agents use whatever provider you configure in Settings → AI & Models, including any local or self-hosted OpenAI-compatible endpoint (such as vLLM, Ollama, or a private VPC inference gateway). If you choose an external LLM API, prompts sent to it leave your infrastructure.",
    },
  ],
  related: [
    "data-access-governance",
    "immuta-alternative",
    "datahub-openmetadata-comparison",
  ],
};

const purview: TopicCopy = {
  id: "microsoft-purview-alternative",
  name: "Classifyre vs Microsoft Purview",
  metaTitle:
    "Microsoft Purview Data Governance Alternative (Retiring Nov 2027)",
  metaDescription:
    "Microsoft Purview Data Governance retires on 12 November 2027. Classifyre is the open-source, self-hosted alternative for SQL Server, Entra ID and Power BI.",
  keywords: [
    "Microsoft Purview alternative",
    "Microsoft Purview Data Governance retirement",
    "Microsoft Purview Unified Catalog alternative",
    "Microsoft Purview Data Map alternative",
    "Fabric-free Purview migration",
    "open source Microsoft Purview alternative",
    "SQL Server Power BI data governance",
    "self-hosted data products Apache-2.0",
  ],
  h1: "Microsoft Purview Data Governance retires 12 Nov 2027: your Fabric-free, open-source exit ramp",
  lede: "On 12 November 2026, Microsoft announced the retirement of Microsoft Purview Data Governance (Unified Catalog and Data Map), ending support on 12 November 2027 and blocking new accounts immediately — while Microsoft 365 Purview Security and Compliance remains unaffected. For hybrid SQL Server, PostgreSQL, CRM, and Power BI teams that do not want to migrate their entire data estate into Microsoft Fabric, Classifyre offers a 100% Apache-2.0, self-hosted platform with native Entra ID sync, query-time PII masking, and Linux Foundation / Bitol ODPS v1.1 + ODCS v3.2 Data Products.",
  demo: "access",
  demoCaption:
    "Entra ID directory groups mapped directly to SQL Server, PostgreSQL, CRM, and Power BI access — with live row filters and column masking.",
  mascot: "looking-at-you",
  mascotAlt: "Classifyre vs Microsoft Purview comparison overview",
  pointsTitle: "Why hybrid Microsoft estates look beyond Fabric after Purview",
  points: [
    {
      title: "Clear separation: Data Governance retires, M365 Compliance stays",
      body: "Microsoft's retirement notice specifically ends Microsoft Purview Data Governance (Unified Catalog and Data Map) on 12 November 2027, with no automatic migration path and partial parity for non-Fabric sources. Microsoft 365 Information Protection, DLP, and eDiscovery remain separate and unaffected.",
      href: "https://learn.microsoft.com/en-us/purview/data-governance-faq",
      linkLabel: "Microsoft Purview retirement FAQ",
    },
    {
      title:
        "Keep Entra ID, SQL Server, Dynamics 365 & Power BI — skip Fabric lock-in",
      body: "Classifyre syncs directly with Microsoft Entra ID and Active Directory, queries SQL Server with native pushdown alongside PostgreSQL, MySQL, Dynamics 365, Salesforce, dbt/Databricks Gold tables, and Parquet, and serves Power BI and Excel over personal TLS credentials.",
      href: docs.directory,
      linkLabel: "Connect Entra ID & AD",
    },
    {
      title: "Runtime-enforced Data Products instead of passive catalog labels",
      body: "Purview Data Map cataloged metadata without masking live cross-source SQL queries. Classifyre executes Linux Foundation / Bitol ODPS v1.1.0 Data Products and ODCS v3.2.0 Data Contracts at query time — inheriting unbreakable PII mask floors, Restricted blocks, owner consent, and self-policing Certification.",
      href: "/data-products/",
      linkLabel: "Explore Data Products",
    },
    {
      title: "100% Apache-2.0 open source on your own servers",
      body: "Run on Docker for local evaluation or Kubernetes / OpenShift via Helm in your own Azure VPC, private data centre, or on-premises cluster — with zero per-seat fees, zero SaaS metadata lock-in, and schema-validated YAML export.",
      href: docs.deployment,
      linkLabel: "Self-hosted deployment",
    },
  ],
  detail: {
    title: "What the 12 November 2027 Purview retirement means in practice",
    paragraphs: [
      "Many mid-sized and upper-mid-market Microsoft shops adopted Purview Data Map and Unified Catalog to inventory on-premises SQL Server instances, Azure databases, Dynamics 365, and Power BI estates without replatforming everything into a single cloud lakehouse. With Microsoft blocking new Purview Data Governance accounts immediately and retiring the service on 12 November 2027, those teams now face a concrete architectural choice well ahead of EU AI Act Art. 10 (2 December 2027).",
      "Microsoft's recommended destination — Microsoft Fabric OneLake and Fabric-native governance — is compelling if your organisation is ready to consolidate compute, storage, and BI inside Fabric SaaS. It is far harder to justify if your estate spans on-premises SQL Server, PostgreSQL, legacy ERPs, AWS/GCP buckets, Salesforce, HubSpot, or dbt/Databricks pipelines, or if strict European data residency and open-source procurement rules apply.",
      "Classifyre gives hybrid teams a Fabric-free, zero-migration exit ramp. You keep Entra ID for groups, keep SQL Server and Power BI where they are, connect 41 built-in sources plus custom Python connectors (42 source types), scan for 42 PII types across 10 jurisdictions locally on CPU, and publish versioned Bitol ODPS v1.1 + ODCS v3.2 Data Products served to Power BI, Excel, SQL, and personal-token MCP AI assistants under one self-hosted audit log.",
    ],
    href: docs.moveFromPurview,
    linkLabel: "Move from Purview, step by step",
  },
  comparison: {
    title: "Classifyre vs Microsoft Purview Data Governance & Fabric OneLake",
    asOf: "Based on Microsoft Learn's Purview Data Governance Retirement FAQ (12 November 2026) and public documentation as of December 2026.",
    columns: {
      aspect: "Capability",
      them: "Microsoft Purview Data Governance / Fabric",
      us: "Classifyre",
    },
    architecture: {
      title: "Cloud-suite consolidation vs. vendor-neutral self-hosted layer",
      lede: "Purview Data Governance is retiring into Microsoft Fabric's cloud ecosystem. Classifyre runs on your own infrastructure across Microsoft and non-Microsoft systems alike.",
      them: {
        name: "Microsoft Purview Data Governance → Fabric",
        badge: "Retiring 12 Nov 2027 · Cloud SaaS consolidation",
        flow: [
          {
            step: "01 · Retiring Data Map & Unified Catalog",
            detail:
              "New Purview Data Governance accounts blocked since Nov 2026; existing accounts end of support 12 Nov 2027 with no auto-migration",
          },
          {
            step: "02 · Consolidate into Microsoft Fabric",
            detail:
              "Governance moves toward OneLake and Fabric-native workloads, with partial parity for external/on-prem non-Fabric engines",
          },
          {
            step: "03 · Microsoft-centric enforcement",
            detail:
              "Best integrated when storage, compute, and BI all live inside Microsoft Fabric and Azure SaaS",
          },
        ],
        takeaway:
          "Best if your organisation is standardizing its entire analytics and storage estate inside Microsoft Fabric (and keep M365 Purview for email/SharePoint DLP).",
      },
      us: {
        name: "Classifyre",
        badge: "100% Apache-2.0 · Self-hosted · Fabric-free",
        flow: [
          {
            step: "01 · Existing estate in place",
            detail:
              "Connects SQL Server (pushdown), PostgreSQL, MySQL, Dynamics 365, Salesforce, dbt/Databricks, Parquet, S3/Azure/GCS & custom Python connectors",
          },
          {
            step: "02 · Entra ID + live PII & mask floors",
            detail:
              "Syncs Entra ID / AD groups, scans 42 PII types on local CPU, enforces 5 masking modes, Restricted blocks & fail-closed row filters",
          },
          {
            step: "03 · Certified Data Products for BI & MCP",
            detail:
              "Serves Bitol ODPS v1.1 + ODCS v3.2 Data Products at products.<slug>.<port> to Power BI, Excel, SQL & 13 personal-token MCP tools",
          },
        ],
        takeaway:
          "Best when you want to keep SQL Server, Entra ID, and Power BI alongside non-Microsoft systems without migrating to Fabric or paying per-seat SaaS lock-in.",
      },
    },
    scorecard: {
      title: "Capability scorecard at a glance",
      lede: "An honest breakdown of where Microsoft's ecosystem wins and where Classifyre is the stronger fit.",
      items: [
        {
          dimension:
            "Microsoft 365 Security & Compliance (Email/SharePoint DLP, eDiscovery)",
          them: { level: "native", label: "M365 Purview (unaffected)" },
          us: { level: "none", label: "Keep M365 Purview for this" },
        },
        {
          dimension:
            "Long-term roadmap beyond 12 Nov 2027 without Fabric migration",
          them: { level: "none", label: "Data Gov. retiring Nov 2027" },
          us: { level: "native", label: "100% Apache-2.0 · zero sunset" },
        },
        {
          dimension:
            "Cross-estate governance (on-prem SQL Server, Postgres, CRMs, dbt, Iceberg)",
          them: { level: "partial", label: "Partial non-Fabric parity" },
          us: { level: "native", label: "41 built-in + Python SDK" },
        },
        {
          dimension:
            "Query-time PII masking & fail-closed row filters across mixed sources",
          them: { level: "partial", label: "Engine-specific / Fabric-bound" },
          us: { level: "native", label: "Unified engine on every read" },
        },
        {
          dimension:
            "Open-standard Data Products (Linux Foundation / Bitol ODPS v1.1 + ODCS v3.2)",
          them: { level: "none", label: "Proprietary Fabric/Purview model" },
          us: { level: "native", label: "Schema-validated ZIP export/import" },
        },
        {
          dimension:
            "Native Entra ID / Active Directory & Power BI integration",
          them: { level: "native", label: "Native Microsoft ecosystem" },
          us: { level: "native", label: "Entra ID sync + Power BI TLS" },
        },
        {
          dimension:
            "Self-hosted deployment (On-prem, Azure VPC, Kubernetes, OpenShift, offline)",
          them: { level: "none", label: "Microsoft Cloud SaaS only" },
          us: {
            level: "native",
            label: "Full stack on Docker, K8s & OpenShift",
          },
        },
        {
          dimension:
            "Personal-token MCP AI access (Claude, ChatGPT, Copilot) with masks",
          them: { level: "partial", label: "Copilot / Fabric-scoped" },
          us: {
            level: "native",
            label: "13 MCP tools · personal bearer token",
          },
        },
      ],
    },
    tradeoffs: {
      title: "Strengths and honest limitations — both sides",
      lede: "Be clear about what stays in Microsoft 365 and what moves to a data governance layer.",
      themPros: {
        heading: "Where Microsoft Purview / Fabric excels",
        items: [
          "Microsoft 365 Purview Security & Compliance (Sensitivity Labels in Office/SharePoint, email DLP, Insider Risk, eDiscovery) is unaffected by the Data Governance retirement and remains best-in-class for M365 workplaces.",
          "Deep one-vendor integration if your organisation has already committed to moving compute, storage, and BI into Microsoft Fabric OneLake.",
          "Familiar Microsoft Enterprise Agreement billing for all-Microsoft cloud estates.",
        ],
      },
      themCons: {
        heading: "Where Purview Data Governance / Fabric falls short",
        items: [
          "Microsoft Purview Data Governance (Unified Catalog & Data Map) retires on 12 November 2027, with new accounts blocked since November 2026 and no automated migration tool.",
          "Moving to Fabric imposes cloud SaaS lock-in and partial parity for hybrid on-premises SQL Server, PostgreSQL, Salesforce, dbt, Databricks, or non-Azure data estates.",
          "Proprietary metadata model with no native Linux Foundation / Bitol ODPS v1.1 + ODCS v3.2 runtime enforcement and no self-hosted or air-gapped deployment.",
        ],
      },
      usPros: {
        heading: "Where Classifyre excels",
        items: [
          "100% Apache-2.0 open source, self-hosted on Docker, Kubernetes, or OpenShift (including your own Azure VPC or on-premises data centre) — zero vendor sunset risk.",
          "Native Microsoft Entra ID / Active Directory group sync, SQL Server predicate pushdown, Dynamics 365 live SQL, and personal TLS Power BI / Excel connections — without requiring Fabric.",
          "Enforces 42 built-in PII types (10 jurisdictions), 5 join-safe masking modes, hard-blocked Restricted columns, time-bound owner consent, side-by-side v2 versioning, and self-policing Certification across both live queries and dbt/Databricks Gold tables.",
          "Lossless Linux Foundation / Bitol ODPS v1.1.0 + ODCS v3.2.0 export/import and 13 personal-token MCP tools for Claude, ChatGPT, Copilot, and Cursor.",
        ],
      },
      usCons: {
        heading: "Honest limitations of Classifyre",
        items: [
          "Does not replace Microsoft 365 Purview for Outlook email DLP, SharePoint document sensitivity labels, endpoint DLP, or legal eDiscovery.",
          "Built for interactive BI, SQL, and AI queries (Live SQL up to 1M rows/table) rather than multi-terabyte batch ETL — keep heavy batch pipelines in SQL Server, dbt, Databricks, or Spark and bind Gold outputs as External Data Products.",
          "Governs reads routed through Classifyre, so IT must revoke shared raw analyst database logins in production.",
        ],
      },
    },
    chooseWhen: {
      title: "How to decide after the Purview Data Governance retirement",
      them: {
        heading: "Move to Microsoft Fabric (and keep M365 Purview) if…",
        items: [
          "You are already consolidating 100% of your analytical data, pipelines, and BI into Microsoft Fabric OneLake.",
          "Your primary need is Microsoft 365 document/email DLP and SharePoint sensitivity labelling (which is unaffected and stays in M365 Purview).",
          "Multi-tenant Microsoft Cloud SaaS meets your data residency, budget, and control requirements.",
        ],
      },
      us: {
        heading: "Choose Classifyre as your Purview exit ramp if…",
        items: [
          "You run hybrid SQL Server, PostgreSQL, CRMs (Dynamics 365, Salesforce, HubSpot), dbt/Databricks, or local ERPs and want Power BI & AI governance without migrating to Fabric.",
          "You need actual query-time PII masking, fail-closed row filters, and audit logs — not just a passive metadata catalog.",
          "You want 100% Apache-2.0 open source on your own infrastructure with open Linux Foundation / Bitol ODPS v1.1 + ODCS v3.2 contracts that cannot be sunset by a cloud vendor.",
        ],
      },
    },
    rows: [
      {
        aspect: "Product lifecycle & sunset risk",
        them: "Purview Data Governance (Unified Catalog & Data Map) retires 12 Nov 2027; new accounts blocked Nov 2026; no auto-migration",
        us: "100% Apache-2.0 open source; self-hosted on your infrastructure with full Bitol ODPS/ODCS portability",
      },
      {
        aspect: "Microsoft 365 Security & DLP",
        them: "Separate M365 Purview suite (unaffected by Data Governance retirement)",
        us: "Not replaced — runs cleanly alongside M365 Purview for structured/lakehouse/BI/AI data governance",
      },
      {
        aspect: "Microsoft stack integration",
        them: "Deep Azure & Microsoft Fabric SaaS integration",
        us: "Native Entra ID / AD group sync, SQL Server pushdown, Dynamics 365 live SQL, Azure Blob/ADLS, Power BI & Excel TLS gateway",
      },
      {
        aspect: "Hybrid & non-Microsoft sources",
        them: "Partial parity outside Fabric; oriented around OneLake consolidation",
        us: "41 built-in connectors + Custom Python SDK (42 source types): Postgres, MySQL, Oracle/ODBC, dbt/Databricks, Iceberg, Delta, Salesforce, HubSpot, local ERPs",
      },
      {
        aspect: "Query-time masking & row filters",
        them: "Catalog metadata; enforcement depends on Fabric or underlying database policies",
        us: "Unified runtime enforcement: 5 join-safe masking modes, hard-blocked Restricted fields & fail-closed group row filters",
      },
      {
        aspect: "Open Data Product standards",
        them: "Proprietary Purview / Fabric metadata schema",
        us: "Native Linux Foundation / Bitol ODPS v1.1.0 + ODCS v3.2.0 ZIP export & dry-run import",
      },
      {
        aspect: "AI assistants (MCP) & audit",
        them: "Microsoft Copilot / Fabric-scoped governance",
        us: "13 personal-token MCP tools (Claude, ChatGPT, Copilot, Cursor) with ODPS v1.1 AI context & unified per-person SQL/MCP read log",
      },
    ],
    note: "Microsoft's Purview Data Governance retirement notice applies to Unified Catalog and Data Map (effective 12 November 2027); Microsoft 365 Purview Security and Compliance products are unaffected. Verify current Microsoft roadmap details on Microsoft Learn. Corrections welcome at contact@classifyre.com.",
    sources: [
      {
        label:
          "Microsoft Learn: Purview Data Governance Retirement FAQ (12 Nov 2026)",
        href: "https://learn.microsoft.com/en-us/purview/data-governance-faq",
      },
      {
        label: "Linux Foundation / Bitol: ODPS v1.1.0 & ODCS v3.2.0",
        href: "https://github.com/bitol-io/open-data-product-standard",
      },
      {
        label: "Classifyre: Open-Standard Data Products overview",
        href: "/data-products/",
      },
      {
        label: "Classifyre: Entra ID, SQL Server & Power BI docs",
        href: docs.sqlConnections,
      },
      {
        label: "Classifyre: Purview migration checklist",
        href: docs.purviewChecklist,
      },
    ],
  },
  notDo: {
    title: "What Classifyre does not replace in your Microsoft stack",
    body: "Classifyre replaces retiring Purview Data Governance (Unified Catalog and Data Map) for databases, lakehouses, CRMs, Power BI, and AI agents — not Microsoft 365 Purview Security and Compliance. Keep M365 Purview for Outlook email DLP, SharePoint document sensitivity labels, endpoint DLP, and legal eDiscovery, while running Classifyre for cross-source SQL, masking, Data Products, and MCP.",
  },
  faq: [
    {
      q: "Is Microsoft Purview completely shutting down?",
      a: "No — only Microsoft Purview Data Governance (Unified Catalog and Data Map) is retiring, with end of support on 12 November 2027 and new accounts blocked since November 2026. Microsoft 365 Purview Security and Compliance (Information Protection, DLP, eDiscovery, Insider Risk) is unaffected and continues separately.",
    },
    {
      q: "Can we migrate off Purview Data Governance without moving our data into Microsoft Fabric?",
      a: "Yes. Classifyre connects in place to your existing on-premises or Azure SQL Server databases, PostgreSQL, Dynamics 365, Azure storage, dbt/Databricks Gold tables, and non-Microsoft systems without copying data into Fabric OneLake. Entra ID groups sync directly and Power BI / Excel connect over personal TLS credentials.",
    },
    {
      q: "Can we run Classifyre inside our own Azure tenant or on-premises data centre?",
      a: "Yes. Classifyre is 100% Apache-2.0 and ships as a Docker image for 1-day evaluation plus a Helm chart for Kubernetes (including AKS) and OpenShift. Every scan, mask, Data Product, and audit log stays inside infrastructure you control.",
    },
    {
      q: "How does Classifyre protect us from another vendor sunset in the future?",
      a: "Two ways: the entire platform is 100% Apache-2.0 open source (no closed SaaS dependency), and every Data Product and Output Port contract exports cleanly as schema-validated Linux Foundation / Bitol ODPS v1.1.0 + ODCS v3.2.0 YAML bundles.",
    },
  ],
  related: [
    "data-access-governance",
    "unity-catalog-alternative",
    "datahub-openmetadata-comparison",
  ],
};

export const enTopics: Record<TopicId, TopicCopy> = {
  "data-access-governance": accessGovernance,
  "automated-data-governance": automatedGovernance,
  "microsoft-purview-alternative": purview,
  "immuta-alternative": immuta,
  "unity-catalog-alternative": unity,
  "datahub-openmetadata-comparison": datahubOpenmetadata,
  "delta-sharing-alternative": deltaSharing,
  "salesforce-data-governance": salesforce,
  "crm-data-governance": crm,
};
