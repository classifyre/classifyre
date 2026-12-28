import { localized, phrase } from "./localized";
import de from "./texts/de/site.json";
import es from "./texts/es/site.json";
import it from "./texts/it/site.json";
import fr from "./texts/fr/site.json";
import sv from "./texts/sv/site.json";
import pl from "./texts/pl/site.json";

/**
 * The words outside the pages' own copy: titles for search engines, the menu,
 * feeds, structured data and the small labels of shared components.
 * Imported by `docusaurus.config.ts` and the build scripts, so only relative
 * imports here.
 */
export const en = {
  pages: {
    home: {
      title: "Classifyre – Sovereign Data Governance Platform",
      description:
        "Open-source data governance on your own servers: find personal data in databases and files, and mask it live in SQL, Power BI, Excel and AI agents over MCP.",
      keywords: [
        "sovereign data governance",
        "open source data product platform",
        "governed data products",
        "semantic layer",
        "Bitol ODPS v1.1",
        "ODCS v3.2 enforcement",
        "data access governance",
        "self-hosted data governance",
        "row-level security",
        "dynamic data masking",
      ],
      howTo: "How a table becomes a Data Product",
    },
    privacy: {
      title: "Privacy & Cookie Policy | Classifyre",
      description:
        "How the Classifyre websites handle your data: what the analytics cookies do, the legal basis for them, how to withdraw consent, and why self-hosted Classifyre deployments send us nothing at all.",
    },
    imprint: {
      title: "Legal Notice | Classifyre",
      description:
        "Legal notice of the Classifyre websites: media owner and business purpose, as required by § 25 of the Austrian Media Act.",
    },
    blog: {
      title: "Blog & Live Showcase | Classifyre",
      description:
        "Practical guides on self-hosted data governance, access control, masking, and data products, plus twelve live showcase workspaces.",
    },
    security: {
      title: "Security — How Classifyre Protects Your Data | Classifyre",
      description:
        "How self-hosted Classifyre protects your data, what it stores on your infrastructure, how masking, row filters, offboarding, and SQL read logging work, and what Classifyre does not do.",
    },
    get: {
      title: "Deploy & Self-Host | Classifyre",
      description:
        "Run Classifyre free: one Docker image with the database, the UI and the scan workers inside, or the Helm chart on Kubernetes and OpenShift. Requirements, the run command, first-run steps, and upgrade guidance.",
    },
    sources: {
      title: "Supported Sources | Classifyre",
      description:
        "Every system Classifyre can govern: 42 connectors across databases, warehouses and lakehouses, streaming, object storage, collaboration tools, analytics, and public content. Each connector links to its configuration reference.",
    },
    support: {
      title: "Support & Contact: Classifyre for Your Company",
      description:
        "Make Classifyre fit your company: ask about your systems, sign-in, rules and servers, and talk directly to the people who build it.",
    },
    releaseNotes: {
      title: "Release notes | Classifyre",
      description:
        "What changed in each Classifyre release: new features, changes, fixes and security updates, straight from the changelog in the repository.",
    },
    about: {
      title: "About Classifyre – Sovereign Data Governance Platform",
      description:
        "Classifyre is a sovereign data governance platform engineered in Austria to European privacy and security standards, deployed by organisations across Europe, North America, and worldwide.",
    },
    cases: {
      title: "Live Showcase & Case Files – 12 Governance Workspaces",
      description:
        "Twelve live, read-only data governance workspaces on showcase.classifyre.com (Salesforce, group reporting, partner sharing, AI & MCP, GDPR, NIS2, lakehouses, 40+ file types, data products), plus archived case files on request.",
    },
  },
  menu: {
    product: "Product",
    dataProducts: "Data Products",
    semanticLayer: "Semantic Layer and Ontology",
    access: "Data Access Governance",
    automated: "Approve-by-Exception Governance",
    crm: "CRM Data Governance",
    salesforce: "Salesforce Data Governance",
    sources: "Supported Sources",
    incident: "Incident Response (Add-on)",
    allPosts: "All publications",
    articles: "Articles",
    cases: "Live showcase & cases",
  },
  tagline: "Sovereign Data Governance Platform",
  llmsTitle: "Classifyre – Sovereign Data Governance Platform",
  feeds: {
    journal: "Classifyre Journal RSS",
    articles: "Classifyre articles",
    cases: "Classifyre case files",
    combined: "Classifyre Journal",
    combinedDescription:
      "Practical guides on sovereign data governance, access control, masking, and hands-on case files.",
  },
  blog: {
    articles: "Articles",
    articlesDescription:
      "Practical guides from Classifyre on data access governance, dynamic masking, data quality, and self-hosted analytics.",
    cases: "Case Files",
    casesDescription:
      "Hands-on Classifyre walkthroughs and field notes on real public datasets and governance scenarios.",
    casesSidebar: "Case files",
  },
  schema: {
    site: "Sovereign data governance & Data Products platform (Apache-2.0): Data Products (ODPS v1.1, ODCS v3.2) and a semantic layer (Apache Ossie) over live queries, Python and Spark workflows and dbt/Databricks tables, for Power BI, Excel, SQL, and MCP AI agents.",
    siteLong:
      "Sovereign data governance platform for the systems you already run. Classify sensitive data, enforce row and column masking by group, publish governed data products, and serve SQL, Power BI, and Excel with full audit logging.",
    organization:
      "Classifyre develops a sovereign data governance platform under Apache-2.0. Built in Austria to European privacy and security standards, deployed by organisations across Europe, North America, and worldwide.",
    blog: "Product updates, engineering notes, deployment guidance, and detector design write-ups from Classifyre.",
    softwareName: "Classifyre – Sovereign Data Governance Platform",
    softwareCategory: "Sovereign Data Governance Platform",
    software:
      "Apache-2.0 open-source sovereign data governance and Data Products platform: Data Products (ODPS v1.1, ODCS v3.2) and a semantic layer (Apache Ossie) over 40+ sources, with masks and row rules applied to every query from Power BI, Excel, SQL, and AI agents over MCP.",
    features: [
      "Integrates with existing systems (40+ databases, Iceberg, Delta, Parquet, dbt/Databricks/Spark, cloud storage) and existing IAM (Entra ID, Active Directory, Okta, OIDC/SAML)",
      "Flexible detection: built-in PII and secret packs, column-level lineage, and custom business detectors from regex to local AI models and LLMs",
      "Group-based access control with time-bound owner sign-off, approve-by-exception agents, and row-level filtering",
      "Unbreakable strict-floor column masking (redacted, last four, hashed pseudonymisation, empty, hidden) and hard-blocked Restricted fields across SQL and lineage",
      "Data Products built four ways (live query, Python workflow, workflow on Spark, or a table dbt, Databricks or Airflow builds) with owner approval, versions, and certification that is suspended when a check fails",
      "Semantic layer and ontology: metrics and business objects defined once, with access rights applied, imported and exported as Apache Ossie files",
      "Governed Power BI, Excel, Tableau, psql, and ODBC access plus MCP context contracts for Claude, ChatGPT, and Copilot under signed-in user permissions",
      "Native Bitol ODPS v1.1.0 Data Product manifests and ODCS v3.2.0 Data Contracts enforced at runtime with full SQL table read audit logging",
      "100% open source under Apache-2.0 for Docker, Kubernetes, and OpenShift",
    ],
    about: "About Classifyre",
    contact: "Classifyre Support & Tailored Deployments",
  },
  crumbs: {
    get: "Deploy",
    sources: "Sources",
  },
  faqMore: "More in the docs",
  run: "Run",
  footer: {
    governance: "Governance",
    compare: "Compare",
  },
  brandLine: "Sovereign Data Governance",
  notFound: {
    title: "Page not found",
    body: "The page you requested does not exist or has moved. Try searching or return to the home page.",
    home: "Back to home",
  },
  workspace: {
    label: "Workspace brief",
    eyebrow: "Executive brief",
    note: "Paused & read-only · No account needed",
    question: "Question it answers",
    speaksTo: "Speaks to",
    systems: "Connected systems",
    people: "People & roles in this setup",
    proves: "What it proves",
    jump: "Jump straight into the live workspace:",
    open: "Open live",
    faq: "Frequently asked questions",
    next: "Next step · Apache-2.0",
    headline: "Test it on your own sources — or inspect this workspace live",
    body: "Classifyre is open-source data governance under Apache-2.0. Nothing is for sale: no prices, plans, pilots, or paid support. If you have questions about running this pattern on your own systems, email contact@classifyre.com — writing does not start a sales process.",
    openWorkspace: "Open live workspace",
    install: "Install with Docker or Helm",
    mail: phrase<[title: string]>(
      ["title"],
      "Classifyre on our own sources ({{title}})",
    ),
  },
  versus: {
    "microsoft-purview-alternative": "vs Microsoft Purview",
    "datahub-openmetadata-comparison": "vs DataHub & OpenMetadata",
    "delta-sharing-alternative": "vs Delta Sharing",
    "immuta-alternative": "vs Immuta",
    "unity-catalog-alternative": "vs Unity Catalog",
  },
  og: {
    kicker: "Sovereign Data Governance Platform",
    home: "Control who sees what.\nEnforced on every query.",
    dataProducts: "Four ways to build\na Data Product.",
    incident: "When sensitive data leaks,\ntrace it fast.",
  },
  categories: {
    "CRM & Revenue": {
      label: "CRM & Revenue",
      description:
        "Join CRM, billing, and product usage data while customer contact details and deal terms stay protected.",
    },
    "AI & Automation": {
      label: "AI & Automation",
      description:
        "Fewer routine access tickets, and company data that is safe for Claude, ChatGPT, and Copilot over MCP.",
    },
    "Reporting & Sharing": {
      label: "Reporting & Sharing",
      description:
        "One group report across countries without moving data, and live tables for partners instead of CSV exports.",
    },
    "Risk & Compliance": {
      label: "Risk & Compliance",
      description:
        "Find personal data, leaked exports, and secrets across databases, wikis, and 40+ file types, then track them in cases.",
    },
    "DACH & EU Compliance": {
      label: "DACH & EU Compliance",
      description:
        "Works council (Betriebsrat), DSGVO Art. 15 requests, NIS2 supply chain checks, and Austrian/German company registers.",
    },
    "Lakehouses & Sources": {
      label: "Lakehouses & Sources",
      description:
        "One catalog and one set of masking rules across Delta, Iceberg, DuckLake, PostgreSQL, S3, Azure, Databricks, and file shares.",
    },
    "Data Products": {
      label: "Data Products",
      description:
        "Products with an owner, versions and consent: one SQL address for BI tools and AI agents, built with SQL, Python, Spark or dbt.",
    },
  },
};

export const getSite = localized(en, { de, es, it, fr, sv, pl });
