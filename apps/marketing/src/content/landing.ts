import type { Locale } from "@site/src/lib/locale";

import de from "./landing-de";
import { docs, routes } from "@site/src/lib/site";

/**
 * Landing-page copy, one typed object per locale.
 *
 * Every string that renders on the marketing landing page lives here, so the
 * German page stays structurally locked to the English one at build time.
 *
 * Narrative: Classifyre is an end-to-end open-source data governance platform
 * that integrates with the tools an organisation already runs (existing ETL,
 * dbt, Databricks, IAM, databases, lakehouses, and BI tools). Connect known or
 * custom sources, detect PII and business-specific signals, enforce group
 * access plus row and column masking, package live queries and externally built
 * tables into versioned, open-standard Data Products (Bitol ODPS v1.1 + ODCS
 * v3.2), and serve Power BI, Excel, SQL, and MCP AI agents with every table
 * read logged.
 */

/* ── Hero ───────────────────────────────────────────────────────────────── */

const enHero = {
  chips: ["Sovereign Data Governance Platform"],
  titleA: "Find it. Govern it.",
  titleBLead: "Use it",
  titleBHighlight: "safely.",
  lede: "Classifyre connects directly to your existing databases, lakehouses, file stores, and identity directory — turning live cross-source SQL and existing dbt, Databricks, or Spark Gold tables into versioned, contract-enforced Data Products (Linux Foundation / Bitol ODPS v1.1 & ODCS v3.2) for Power BI, Excel, SQL, and personal-token AI agents over MCP with zero pipeline rewrites and no data copying.",
  longer: "The longer answer",
  ctaPrimary: "Deploy open source",
  ctaSecondary: "Ask a question",
  ctaShowcase: "Explore live demo",
  proofBar: [
    { label: "Licence", value: "100% Apache-2.0 open source" },
    { label: "Infrastructure", value: "Docker, Kubernetes & OpenShift" },
    { label: "Data estate", value: "41 connectors + Python SDK · Zero copy" },
    { label: "Open standards", value: "LF / Bitol ODPS v1.1 · ODCS v3.2" },
  ],
} as const;

/* ── The opening (hero) ─────────────────────────────────────────────────── */

const enOpening = {
  what: "Open-source data governance.",
  where: "On your own servers.",
  find: {
    head: "Find it.",
    say: "Personal data and secrets, found in the systems where they live.",
    label: "Some of the systems Classifyre scans",
    flags: { iban: "IBAN", email: "Email", secret: "API key" },
  },
  govern: {
    head: "Govern it.",
    say: "Owners, contracts and masks, packed into Data Products.",
    tinAlt:
      "A tin labelled Data Product, with a named owner, a contract and a Certified seal",
    fyreAlt: "Mr. Fyre, the Classifyre investigator, guarding the tin",
  },
  use: {
    head: "Use it safely.",
    say: "SQL, BI tools and AI agents. Everyone sees only their share.",
    label: "Choose who reads the customers",
    columns: ["Name", "IBAN", "Revenue"],
    readers: {
      analyst: {
        tool: "Power BI",
        who: "Lena, analyst",
        ask: "Top customers",
        log: "On record: Lena read customers in Power BI.",
      },
      finance: {
        tool: "SQL",
        who: "Tom, finance",
        ask: "SELECT name, iban, revenue\nFROM products.sales.customers;",
        log: "On record: Tom read customers with SQL.",
      },
      agent: {
        tool: "AI over MCP",
        who: "Claude, for Lena",
        ask: "Who are our top three customers?",
        log: "On record: Claude read customers for Lena.",
      },
    },
  },
} as const;

/* ── The redaction sheet (hero) ─────────────────────────────────────────── */

const enSheet = {
  readAs: "View as",
  personas: {
    analyst: "Regional analyst",
    steward: "Finance steward",
    admin: "Platform admin",
  },
  notes: {
    analyst:
      "Row filter limits results to Amsterdam. Personal columns are masked at query time and the token column is hidden.",
    steward:
      "Time-limited unmasked grant active through 30 June. Every query is recorded in the audit log.",
    admin:
      "Full infrastructure access across all rows, while personal values remain masked by default.",
  },
  rowFilter: "row filter · city = 'Amsterdam'",
  hidden: "1 column hidden",
  tags: {
    name: "Person · 0.97",
    iban: "IBAN · 0.99",
    email: "Email · 0.98",
    token: "Secret · 0.96",
  },
  masks: {
    redact: "redacted",
    partial: "last four",
    hash: "hashed",
    hidden: "hidden",
  },
  replay: "Replay",
} as const;

/** Alt text for illustrations used on secondary use-case pages. */
const enMascots = {
  questioning: "Classifyre diagram showing an unresolved data leak",
  lookingAround: "Classifyre overview illustration",
  lookingAtYou: "Classifyre governance illustration",
  hiddenGem: "Classifyre data discovery illustration",
} as const;

/* ── The governance path (hero band) ────────────────────────────────────── */

const enPath = {
  label: "End-to-end data governance flow in Classifyre",
  steps: [
    {
      verb: "Connect",
      examples: [
        "40+ sources · Zero migration",
        "PostgreSQL · CRM · Lakehouse",
        "dbt · Databricks · Spark",
        "Custom connectors",
      ],
    },
    {
      verb: "Detect",
      examples: [
        "PII, secrets & lineage",
        "Column-level lineage",
        "Custom regex & Python",
        "Local CPU AI & LLMs",
      ],
    },
    {
      verb: "Govern",
      examples: [
        "Contracts, owners & row rules",
        "Entra ID & AD groups",
        "Time-bound owner consent",
        "ODCS v3.2 quality rules",
      ],
    },
    {
      verb: "Protect",
      examples: [
        "Unbreakable mask floor",
        "Hard-blocked Restricted fields",
        "Hashed joins · Last-four IBAN",
        "Zero-downgrade privacy",
      ],
    },
    {
      verb: "Package",
      examples: [
        "Versioned Data Products",
        "Live queries or dbt / Databricks",
        "Self-policing Certified badge",
        "Bitol ODPS v1.1 + ODCS v3.2",
      ],
    },
    {
      verb: "Consume",
      examples: [
        "Power BI · SQL · MCP AI",
        "Excel & ODBC live feed",
        "Claude, ChatGPT & Copilot",
        "Every SQL read audited",
      ],
    },
  ],
} as const;

/* ── Install strip ──────────────────────────────────────────────────────── */

const enInstall = {
  marker: "Self-hosted deployment",
  title: "Evaluate with Docker. Run in production on Kubernetes or OpenShift.",
  lede: "Inspect the code, test on real data locally in minutes, and deploy the exact same open-source core on your cluster with zero feature gates.",
  dockerLabel: "All-in-one container · no signup",
  dockerTitle: "Local evaluation with Docker",
  dockerHint: {
    beforeHost: "Then open ",
    host: "localhost:3000",
    afterHost: " and sign in with ",
    credentials: "classifyre / classifyre",
    afterCredentials:
      " (temporary password — you will be asked to choose a new one on first sign-in).",
  },
  dockerCta: "Deployment guide",
  helmLabel: "Production Helm chart · Kubernetes & OpenShift",
  helmTitle: "Scale on your cluster",
  helmCopy:
    "Stateless scan and query workers scale to zero between runs and fan out for large estates. Run on-premises, in your private cloud, or on AWS, Azure, and GCP.",
  helmCtaDocs: "Kubernetes docs",
  helmCtaOpenshift: "OpenShift docs",
  helmCtaRepo: "Helm chart on GitHub",
} as const;

/* ── Problem / architecture framing ─────────────────────────────────────── */

const enTension = {
  marker: "Why Classifyre",
  title: "End data paralysis — without CSV leaks or vendor lock-in.",
  lede: "When sensitive data sits across six or more databases and file stores, IT is forced into a bad choice: block BI and AI agents for months, or hand out untracked CSV exports and shared passwords. Classifyre travels to your data so teams query live in Power BI, Excel, SQL, and MCP AI tools under one open-source masking and audit layer.",
  diagram: {
    leftLabel: "Your existing stack",
    leftSources: [
      "PostgreSQL · MySQL · CRM",
      "Iceberg · Delta · Parquet",
      "dbt · Databricks · Spark",
      "S3 · Azure · GCS · Custom",
    ],
    iamLabel: "Your existing IAM",
    iamSystems: "Entra ID · Active Directory · Okta · OIDC / SAML",
    centerTitle: "Classifyre Governance Layer",
    centerSub: "Open Source · Self-Hosted · In-Place",
    centerPillars: [
      "PII, Secrets & Column Lineage",
      "Group Access, Owners & Row Rules",
      "Strict Masks & Hard-Blocked Fields",
      "Certified Data Products (ODPS / ODCS)",
    ],
    rightLabel: "Governed consumption",
    rightTools: [
      "Power BI & Tableau",
      "Excel, psql & ODBC / JDBC",
      "AI Agents via MCP",
      "Governed SQL & Storefront",
    ],
  },
  notes: [
    {
      label: "01 · Zero migration",
      title: "Keep your ETL, IAM, and storage",
      body: "Classifyre reads your databases, Iceberg and Delta tables, dbt/Databricks outputs, and file stores in place. Directory groups stay in Entra ID, Active Directory, or Okta, and your pipelines keep running untouched.",
    },
    {
      label: "02 · Multi-level control",
      title: "Different access for every group",
      body: "Regional teams see only their own rows with personal fields masked; finance stewards receive time-limited clear access; platform administrators operate the system without viewing clear customer records.",
    },
    {
      label: "03 · Governed self-service",
      title: "End uncontrolled exports and shared logins",
      body: "Replace ad-hoc CSV dumps and shared service passwords with personal, revocable SQL, Power BI, and Excel connections — plus a curated Data Products storefront where teams and AI agents consume certified, versioned datasets under one set of rules.",
    },
    {
      label: "04 · Audit-ready",
      title: "Clear answers for compliance and security",
      body: "Every table read with SQL, export, permission grant, and Data Product owner approval is recorded with user and tool, giving auditors and data protection officers verifiable proof on demand.",
    },
  ],
  kicker:
    "An open-source alternative to closed-source governance platforms: transparent code you can verify yourself, running on infrastructure you control, with no per-seat licensing.",
  figureCaption:
    "Classifyre integrates between your existing data estate and the tools your teams already use.",
  nodes: ["CRM", "HR", "BUCKET", "WIKI", "LAKE", "BI"],
} as const;

/* ── How it works: end-to-end journey ───────────────────────────────────── */

const enJourney = {
  marker: "End-to-end platform",
  tape: "Integrates with 40+ systems in place · no data copying",
  tapeLink: "Explore supported sources",
  title: "From raw sources to enforced Data Products.",
  lede: "Six connected capabilities covering the full governance lifecycle — from in-place discovery and unbreakable masking to certified Data Products consumed across Power BI, SQL, and MCP AI agents.",
  stages: [
    {
      id: "discover",
      step: "Connect & detect",
      title: "Connect any source and detect what matters to your business",
      body: [
        "Connect 41 built-in sources — relational databases, Iceberg, Delta, Parquet, dbt/Databricks Gold tables, CRMs, cloud object storage, wikis, and collaboration tools — or add custom Python connectors for proprietary systems (42 source types total). Data is read in place without copying it into another warehouse.",
        "Start immediately with built-in packs for 42 personal data types across 10 jurisdictions and secrets, then add business-specific detectors: simple regex patterns, custom Python checks, lightweight local AI extraction and classification models running on CPU, decision models, or your preferred private LLM.",
      ],
      facts: [
        "41 built-in sources + Custom Python SDK",
        "42 PII types (10 jurisdictions), secrets & lineage",
        "Regex, Python, local CPU AI & LLMs",
        "Score and explanation on every finding",
      ],
      href: docs.detectors,
      linkLabel: "Explore detectors",
      media: "discover",
      caption:
        "Sources scanned in place; personal data and business signals ranked with clear explanations.",
    },
    {
      id: "access",
      step: "Govern & organise",
      title: "Access rules that follow your organisation",
      body: [
        "Connect your existing identity provider (Entra ID, Active Directory, Okta, or any OIDC/SAML directory). Permissions are always assigned to groups — per workspace, source, table, or Data Product — so when someone changes department or leaves, their access updates automatically at next sign-in.",
        "Assign data owners and stewards, set expiration dates on temporary access, and route access or Data Product consent requests to the responsible owner. Safe masked requests can follow policy-based auto-approval, reserving human review for unmasked or Restricted exceptions. Administrators never receive unmasked data by default.",
      ],
      facts: [
        "Syncs with Entra ID, AD & Okta",
        "Group grants with expiration dates",
        "Row-level security per group",
        "Policy-based auto-approval for safe masked use",
      ],
      href: docs.whoMayQuery,
      linkLabel: "How access control works",
      media: "access",
      caption:
        "Directory groups mapped to table grants: regional teams get filtered rows, finance gets time-limited clear access.",
    },
    {
      id: "mask",
      step: "Protect & mask",
      title:
        "Unbreakable mask floors, row rules, and hard-blocked Restricted fields",
      body: [
        "Apply granular protection from individual columns down to specific rows: fully redacted, partial last-four (such as IBAN or account numbers), deterministic hashed pseudonymisation (so analysts can still join and count records without seeing identities), empty, hidden, or hard-blocked Restricted fields.",
        "Masks execute inside the query engine so filters and joins cannot leak hidden values — and Restricted columns are refused everywhere, including WHERE, JOIN, GROUP BY, and upstream lineage. Every rule travels automatically onto downstream Data Products as a strict floor nobody can weaken.",
      ],
      facts: [
        "Redacted · last four · hashed · empty · hidden",
        "Hard-blocked Restricted fields across SQL & lineage",
        "Unbreakable floor inherited by Data Products",
        "GDPR pseudonymisation, safe for joins",
      ],
      href: docs.masking,
      linkLabel: "How masking works",
      media: "readers",
      caption: "",
    },
    {
      id: "share",
      step: "Governed Data Products",
      title:
        "Package live queries or external pipeline tables into certified Data Products",
      body: [
        "Propose, claim, and publish Data Products in one place — no separate request ticket queue and zero pipeline rewrites. Combine up to 8 systems live on a visual ER/Result-table canvas (with an in-app AI canvas assistant), or bind pre-built Gold tables from dbt, Databricks, Spark, Snowflake, or Airflow with explicit columns and automatic 5-hop column lineage.",
        "Upstream table owners see the exact columns, mask floor, and audience before granting time-bound sign-off (or delegating safe masked use to an Approve-by-Exception agent). Breaking schema changes run side-by-side at _v2_0_0 so Power BI dashboards never break on Monday morning, and every product exports as Linux Foundation / Bitol ODPS v1.1.0 + ODCS v3.2.0 with AI context.",
      ],
      facts: [
        "Zero pipeline rewrites for dbt, Databricks & Snowflake",
        "Live queries & Built-elsewhere Gold tables",
        "Side-by-side v2 versioning — zero broken dashboards",
        "Linux Foundation / Bitol ODPS v1.1 + ODCS v3.2",
      ],
      href: `${routes.dataProducts}/`,
      linkLabel: "Explore Data Products",
      secondaryHref: docs.dataProducts,
      secondaryLinkLabel: "Read Data Products docs",
      media: "share",
      caption:
        "Build a live query on the visual canvas or bind an external dbt/Databricks Gold table — both inherit masks, owner consent, and a single products.<slug>.<port> address.",
    },
    {
      id: "bi",
      step: "Consume anywhere",
      title: "Power BI, Excel, SQL & AI agents — governed at one storefront",
      body: [
        "Analysts and business teams keep the tools they already know. Classifyre exposes every governed table and Data Product (products.<slug>.<port>) over a standard PostgreSQL-compatible TLS endpoint so Power BI, Excel, Tableau, DBeaver, and any ODBC or JDBC client connect with personal, expiring, revocable credentials.",
        "AI assistants (Claude, ChatGPT, Copilot, Cursor) connect to the exact same storefront over MCP using personal bearer tokens rather than shared static API keys — receiving ODPS v1.1 business context, caveats, live health, and certification status while inheriting the signed-in person's real group permissions, row filters, and masks.",
      ],
      facts: [
        "Power BI, Excel, Tableau & psql via TLS",
        "Personal, expiring, revocable SQL keys",
        "13 personal-token MCP tools (no static keys)",
        "Every SQL & MCP read audited per person",
      ],
      href: docs.sqlConnections,
      linkLabel: "SQL & BI connections",
      media: "bi",
      caption:
        "Power BI and MCP AI agents query the same certified Data Product with identical column masks and a full SQL table read log.",
    },
    {
      id: "govern",
      step: "Self-policing trust & audit",
      title: "Live certification, data quality, and open ODPS / ODCS contracts",
      body: [
        "Every governed asset and Data Product carries named owners, stewards, and custodians, scheduled quality and freshness checks, and self-policing Certification: when upstream data goes stale or an external table drifts, health degrades automatically and the Certified badge suspends itself so stale tables never wear green checkmarks.",
        "Every table read with SQL, export, permission change, and owner consent decision is logged with person, timestamp, and tool (Workbench, Power BI, Excel, SQL, MCP, or Agent), exporting cleanly as Linux Foundation / Bitol ODCS v3.2.0 and ODPS v1.1.0 open contracts for GDPR, EU AI Act Art. 10, EU Data Act, NIS2, and DORA audits.",
      ],
      facts: [
        "Self-suspending Certified badges & health rollup",
        "Scheduled quality checks & guarded agent triage",
        "Live usage, blast-radius & policy diffs",
        "Open Data Contracts & Products (ODCS v3.2 + ODPS v1.1)",
      ],
      href: docs.governance,
      linkLabel: "Governance & audit docs",
      secondaryHref: "/automated-data-governance/",
      secondaryLinkLabel: "Approve-by-exception governance",
      media: "govern",
      caption:
        "Ownership assigned, masks enforced, quality rules verified, live usage tracked, and Bitol ODPS v1.1 + ODCS v3.2 contracts exported.",
    },
  ],
} as const;

/* ── Homepage Data Products Storefront Spotlight ────────────────────────── */

const enSpotlight = {
  marker: "Data Products Storefront",
  title: "Inside the real Data Products storefront.",
  lede: "One searchable catalog where analysts, data engineers, and AI assistants find certified metrics — whether built live in SQL or materialized in dbt, Databricks, or Spark.",
  points: [
    "One governed SQL address (products.<slug>.<port>) across live queries and Built-elsewhere tables.",
    "Live health indicators, 30-day usage sparklines, deprecation banners, and self-policing Certified badges.",
    "Native Bitol ODPS v1.1 + ODCS v3.2 manifests and machine-readable AI context ready for MCP.",
  ],
  ctaPrimary: "Explore Data Products",
  ctaDocs: "Read the docs",
  frameLabel: "Classifyre · Data Products Storefront",
  badges: ["Certified", "Built elsewhere", "Healthy", "ODPS v1.1"],
  imageAlt:
    "Classifyre Data Products storefront showing Regional Revenue (Certified, Healthy, v2.0.0), Daily Revenue Mart (Built elsewhere, Promoted), EU Retention Cohort (Proposed), and Legacy Regional Pipeline with deprecation sunset banner",
  caption:
    "Live queries and externally built Data Products governed side by side in Classifyre — showing trust badges, live health, usage trends, and sunset notices.",
} as const;

/* ── The tin (Data Products) ─────────────────────────────────────────────── */

const enTin = {
  title: "Every dataset gets a label.",
  lede: "A Data Product is a dataset with an owner, a contract and rules that hold. Turn the tin and read it.",
  canvasLabel: "A tin with a label on all four sides. Drag to turn it.",
  hint: "Drag to turn",
  seal: "Certified",
  sides: [
    {
      choose: "What is in it?",
      say: "Masks travel with the columns. Nobody downstream can loosen them.",
      rows: [
        { key: "Name", value: "redacted" },
        { key: "IBAN", value: "last four" },
        { key: "Email", value: "hashed" },
        { key: "Revenue", value: "clear" },
        { key: "National ID", value: "blocked", mark: "stop" },
      ],
    },
    {
      choose: "Who vouches for it?",
      say: "A named owner does, and the checks run on a schedule. When the data goes stale, the seal comes off on its own.",
      rows: [
        { key: "Owner", value: "Anna Müller" },
        { key: "Contract", value: "ODCS v3.2" },
      ],
    },
    {
      choose: "Who may open it?",
      say: "Rights belong to the groups in your own directory. A grant can end on a date.",
      rows: [
        { key: "Analysts", value: "masked" },
        { key: "Finance", value: "in clear" },
        { key: "AI agents", value: "as the asker" },
        { key: "Everyone else", value: "ask first", mark: "stop" },
      ],
    },
    {
      choose: "Where does it go?",
      say: "One address for every tool. Every read with SQL or AI is on record.",
      rows: [
        { key: "Power BI", value: "live", mark: "ok" },
        { key: "Excel", value: "live", mark: "ok" },
        { key: "SQL", value: "live", mark: "ok" },
        { key: "Claude, ChatGPT", value: "MCP", mark: "ok" },
      ],
    },
  ],
  stale: "Let the data go stale",
  fresh: "Bring in fresh data",
  staleSay: "The seal is off. It goes back on when the data is fresh again.",
  more: "See the real storefront",
  fyreAlt: "Mr. Fyre leaning in to point at the label",
} as const;

/* ── The differentiator (side-by-side readers) ──────────────────────────── */

const enReaders = {
  readers: {
    masked: { name: "Lena · BI Analyst (EU)", role: "Masked · all regions" },
    clear: { name: "Tom · Finance Steward", role: "Cleared access" },
  },
  rowsLabel: (n: number) => (n === 1 ? "1 row" : `${n} rows`),
  variants: [
    {
      id: "select",
      label: "SELECT",
      note: "Same query, different clearance. Lena sees redacted names and last-four IBANs; Tom reads full values under a time-limited grant.",
    },
    {
      id: "where",
      label: "WHERE",
      note: "Filtering on an unmasked IBAN returns zero rows for Lena — masking runs inside the query so values cannot be guessed via filters.",
    },
    {
      id: "join",
      label: "JOIN",
      note: "Deterministic hashed emails still join accurately across tables, letting Lena analyse support volume without seeing customer addresses.",
    },
    {
      id: "group",
      label: "GROUP BY",
      note: "Aggregations and distinct counts work seamlessly over masked columns, keeping analytics accurate while protecting identities.",
    },
  ],
  caption:
    "Admins do not see unmasked values by default. Grants of unmasked access can have an end date, and every table read with SQL is recorded.",
  link: "How masking works",
} as const;

/* ── Interactive demo (incident response secondary page) ────────────────── */

const enDemo = {
  marker: "Incident response",
  title: "When sensitive data leaks, investigate it in one place.",
  tabs: {
    caseBoard: "Case 042",
    queue: "Findings queue",
    autopilot: "Autopilot log",
  },
  caseBoard: {
    label: "Assembled incident case",
    figcaption:
      "A classified file emailed externally: sender resolved, scope confirmed via fingerprints, every exhibit linked.",
    exhibits: [
      { tag: "EML", text: "External email headers, recipient, and timestamp" },
      { tag: "ID", text: "Sender resolved against the corporate directory" },
      {
        tag: "CLASS",
        text: "Internal classification marking detected inside attachment",
      },
      { tag: "DUP", text: "Source file matched via deterministic fingerprint" },
    ],
  },
  queue: {
    label: "Prioritised findings with written rationale",
    columns: {
      finding: "Finding",
      where: "Location",
      score: "Score",
      reason: "Why it ranked",
    },
    rows: [
      {
        finding: "Access key in build log",
        where: "gitlab-ci / build.log",
        score: "0.94",
        reason:
          "Verified key pattern in a shared log, recurring twice in one week.",
      },
      {
        finding: "Customer list sent externally",
        where: "mail-gateway / EML",
        score: "0.87",
        reason:
          "421 customer records attached to an email sent to a personal address.",
      },
      {
        finding: "Modified supplier contract copy",
        where: "sharepoint / procurement",
        score: "0.71",
        reason: "Near-duplicate of signed original with clause 7 altered.",
      },
      {
        finding: "Payroll sheet in personal drive",
        where: "drive / personal",
        score: "0.68",
        reason:
          "Salary columns and employee IDs stored outside the HR workspace.",
      },
      {
        finding: "Registry mismatch on vendor",
        where: "company register / public",
        score: "0.52",
        reason: "Active supplier record with no statutory filings on record.",
      },
    ],
    footnote:
      "Every finding carries a 0–1 relevance score and a clear explanation so reviewers can prioritise quickly.",
  },
  autopilot: {
    label: "Automated triage between scans",
    rows: [
      {
        time: "02:14",
        agent: "Inquiry",
        text: "Matched 3 new findings to standing watch “PII leaving the organisation”.",
      },
      {
        time: "02:15",
        agent: "Case",
        text: "Opened case 042, drafted two competing hypotheses, and linked 4 exhibits.",
      },
      {
        time: "02:16",
        agent: "Config",
        text: "Noticed zero hits on mail-gateway over three runs; proposed broader sampling.",
      },
      {
        time: "02:17",
        agent: "Detector",
        text: "Drafted a classification-marking rule; dry-run matched 12 documents.",
      },
      {
        time: "02:18",
        agent: "Review",
        text: "Consolidated triage notes and queued proposals for human approval.",
      },
    ],
    footnote:
      "Observe-only mode keeps every automated step as a proposal. Every action and reason is logged.",
  },
  cta: "Explore live showcase",
} as const;

/* ── Real-world scenarios / sectors ─────────────────────────────────────── */

const enSectors = {
  marker: "Real-world scenarios",
  title: "One table. Different rules for every group.",
  lede: "Whether you operate in Europe, North America, or globally, the governance model stays consistent: each group sees only the rows, columns, and detail level their role requires.",
  columns: {
    sector: "Sector & team",
    data: "Typical sources",
    finds: "How group-level governance works",
  },
  rows: [
    {
      sector: "Multi-entity & acquisitive commercial groups",
      data: "SQL Server, PostgreSQL/MySQL, Salesforce/HubSpot/Dynamics 365, local ERPs, Power BI & exiting Purview Data Map",
      finds:
        "Group reporting queries Certified cross-subsidiary Data Products in weeks — with a Fabric-free exit ramp from retiring Purview Data Governance — while each subsidiary sees only its own rows and masked PII.",
    },
    {
      sector: "Data-heavy B2B SaaS, FinTech & dbt / Databricks teams",
      data: "PostgreSQL/SQL Server, dbt, Databricks & Snowflake Gold tables, Delta/Iceberg, CRMs & MCP AI agents",
      finds:
        "Binds existing Gold marts as External Data Products with zero pipeline rewrites, prevents broken dashboards with side-by-side v2 versioning, and replaces static-key MCP servers with personal-token AI access.",
    },
    {
      sector: "Regulated mid-market, manufacturing & logistics",
      data: "On-premises SQL Server/PostgreSQL/ODBC, Parquet telemetry, Dynamics 365, file shares, Power BI & Excel",
      finds:
        "Replaces untracked CSV exports and shared database passwords with directory-governed Data Products — supporting GDPR data minimisation, EU Data Act trade-secret B2B sharing, and NIS2 audits.",
    },
    {
      sector: "Financial services, insurance & public sector",
      data: "Core customer & claims tables, KYC & case registers, Delta & Iceberg lakes, Oracle/ODBC & archives",
      finds:
        "Regional teams and actuaries query live tables with redacted names, last-four IBANs, and row filters while compliance holds time-limited clear grants with DORA- and GDPR-ready SQL read logs.",
    },
  ],
  footnote:
    "Every scenario runs on the same Apache-2.0 core — no separate modules or paid add-ons required.",
  compareBox: {
    marker: "Comparing open-source & enterprise platforms?",
    title: "See how Classifyre compares before running a POC",
    lede: "Honest, source-cited architectural comparisons covering licensing, profiling cost, dynamic masking, and operational footprint.",
    cards: [
      {
        badge: "Purview Retirement · Nov 2027",
        title: "Classifyre vs Microsoft Purview",
        body: "Purview Data Governance retires 12 Nov 2027 (new accounts blocked now). A Fabric-free, 100% Apache-2.0 exit ramp for SQL Server, Entra ID & Power BI.",
        href: "/microsoft-purview-alternative",
        cta: "Compare with Purview",
        featured: true,
      },
      {
        badge: "3-Way Architecture Comparison · Dec 2026",
        title: "DataHub vs OpenMetadata vs Classifyre",
        body: "Commit-pinned audit of profiling, sampling, Collate Community License 1.0, and where live masked SQL/BI/MCP fits.",
        href: "/datahub-openmetadata-comparison",
        cta: "Compare all three",
        secondaryHref: "/blog/articles/datahub-openmetadata-source-code-audit",
        secondaryLabel: "Read source code audit",
        featured: true,
      },
      {
        badge: "Zero-Copy Sharing Audit · Dec 2026",
        title: "Delta Sharing vs Classifyre — or both?",
        body: "Files for bulk, governed answers for control: tested live on the same Delta tables. And Classifyre reads Delta Shares as a source, with PII scans, masking and lineage.",
        href: "/delta-sharing-alternative",
        cta: "Compare with Delta Sharing",
        secondaryHref:
          "/blog/articles/delta-sharing-opensharing-source-code-audit",
        secondaryLabel: "Read code audit",
        featured: false,
      },
      {
        badge: "Commercial Governance",
        title: "Classifyre vs Immuta",
        body: "Self-hosted 100% Apache-2.0 governance vs. closed-source enterprise data security.",
        href: "/immuta-alternative",
        cta: "Compare with Immuta",
        featured: false,
      },
      {
        badge: "Lakehouse Metastore",
        title: "Classifyre vs Unity Catalog",
        body: "Cross-estate databases, CRMs, Iceberg & BI vs. Databricks-native governance.",
        href: "/unity-catalog-alternative",
        cta: "Compare with Unity Catalog",
        featured: false,
      },
    ],
  },
  links: [
    { label: "Data Products", href: routes.dataProducts },
    { label: "vs Microsoft Purview", href: "/microsoft-purview-alternative" },
    { label: "Data access governance", href: "/data-access-governance" },
    { label: "Supported sources", href: routes.sources },
    {
      label: "vs DataHub & OpenMetadata",
      href: "/datahub-openmetadata-comparison",
    },
    { label: "vs Delta Sharing", href: "/delta-sharing-alternative" },
    { label: "vs Immuta", href: "/immuta-alternative" },
    { label: "vs Unity Catalog", href: "/unity-catalog-alternative" },
    { label: "About Classifyre", href: routes.madeInEurope },
  ],
} as const;

/* ── Conversion: Open source, run by you (no offer, questions welcome) ─── */

const enConvert = {
  marker: "Open source, run by you",
  title: "100% open source. Yours to run.",
  lede: "Every capability in Classifyre is open source under Apache-2.0 and runs on your own servers — never multi-tenant SaaS. Install it yourself, with your own team or the integrator you already work with.",
  paths: [
    {
      label: "Evaluating Classifyre",
      text: "Not sure it fits your sources, identity provider or masking rules? Ask before you install — we'd rather give you an honest answer than have you guess.",
    },
    {
      label: "Sources and setups we haven't seen",
      text: "A legacy system, an internal API, an unusual directory structure or an air-gapped cluster — tell us about it. It shapes what we build next.",
    },
    {
      label: "Bugs and feature requests",
      text: "Open an issue on GitHub so others can follow along, or write to us if you'd rather not post publicly.",
    },
    {
      label: "Security reports",
      text: "Send vulnerabilities by email with “Security” in the subject instead of opening a public issue.",
    },
  ],
  tailoringTitle: "Questions, or an unusual setup?",
  tailoringLede:
    "There is no enterprise edition and no locked features. If you're trying Classifyre and something isn't clear, or your environment looks different from what the docs assume, we're happy to hear from you.",
  ctaPrimary: "Get in touch",
  ctaSecondary: "Deployment guide",
  ctaShowcase: "Explore live demo",
  ctaBlog: "Read engineering articles",
} as const;

/* ── FAQ ────────────────────────────────────────────────────────────────── */

const enFaq = {
  marker: "FAQ",
  title: "Common questions from technical and business leaders.",
  lede: "",
  items: [
    {
      q: "What is Classifyre?",
      a: "Classifyre is open-source data governance software (Apache-2.0) that you run on your own servers with Docker, Kubernetes or OpenShift. It scans databases, lakehouses, file stores and business apps for personal data and secrets, masks the sensitive columns while a query runs, packs tables into Data Products with an owner and a contract, and logs every read. People keep using Power BI, Excel or SQL, and AI assistants connect over MCP.",
    },
    {
      q: "Can we connect Claude, ChatGPT or our own AI agent to our data?",
      a: "Yes. Classifyre has an MCP server, so Claude, ChatGPT, Copilot, Cursor and other MCP clients connect with a personal token. The assistant then has the rights of the person who made the token: the same tables, the same rows, the same masks, and its reads are in the log. You can also build your own agents inside Classifyre, tell them in plain language what to do, and decide area by area whether they may act or only suggest. They run on Claude, Gemini, OpenAI or a model you host yourself.",
      href: "/automated-data-governance/",
      linkLabel: "How agents approve by exception",
    },
    {
      q: "What makes Classifyre different from closed-source tools like Microsoft Purview, Immuta, or Unity Catalog?",
      a: "Closed-source platforms either lock governance to a single cloud (such as Unity Catalog to Databricks or Microsoft Fabric OneLake) or require costly commercial licences and SaaS dependencies. Notably, Microsoft Purview Data Governance (Unified Catalog and Data Map) retires on 12 November 2027 with new accounts blocked now (Microsoft 365 Security/Compliance is unaffected), leaving hybrid SQL Server and Power BI shops looking for a Fabric-free exit ramp. Classifyre is 100% open source under Apache-2.0, runs on your own infrastructure across 41 built-in connectors plus a Custom Python SDK (42 source types), and unifies discovery, runtime masking, SQL/BI access, Linux Foundation / Bitol ODPS v1.1 + ODCS v3.2 Data Products, personal-token MCP, and audit logging in one transparent platform.",
      href: "/microsoft-purview-alternative/",
      linkLabel: "Compare with Microsoft Purview",
    },
    {
      q: "Does Classifyre replace our existing ETL pipelines, IAM, or BI tools?",
      a: "No. Classifyre is built to integrate with what you already run. Keep your ETL jobs, dbt models, identity provider (Entra ID, Active Directory, Okta, OIDC/SAML), and BI tools (Power BI, Excel, Tableau). Classifyre sits cleanly as the governance and access layer across them.",
    },
    {
      q: "How do column masking and row-level security work for different groups?",
      a: "Permissions always follow your directory groups. On any source table or Data Product, you can restrict which rows a group sees (such as a single region or department), mask sensitive columns as redacted, last-four, hashed pseudonymisation, empty, or hidden, and hard-block Restricted fields across SQL and lineage. Different groups querying the exact same table or Data Product receive different rows and masking levels automatically, and workspace admins do not see clear personal data by default.",
    },
    {
      q: "How do teams propose, build, and publish governed Data Products?",
      a: "Anyone can propose a Data Product on a visual canvas (seeing column names without raw rows) or via MCP. A publishing team claims it and either joins up to 8 sources live in SQL — assisted by an in-app AI canvas chat — or binds an existing Gold table built in dbt, Databricks, Spark, or Airflow with explicit columns and automatic 5-hop lineage. Upstream table owners grant time-bound approval (or delegate safe masked use to an Approve-by-Exception agent), source masks carry over as an unbreakable floor, breaking v2 changes run side-by-side until promoted, and every Data Product exports as Bitol ODPS v1.1 + ODCS v3.2.",
      href: "/data-products/",
      linkLabel: "Explore Data Products",
    },
    {
      q: "What detectors are included, and can we detect business-specific data?",
      a: "Classifyre ships with ready-made detectors for personal data (including EU, US, and international identifiers) and secrets. Beyond PII, you can define custom business detectors ranging from fast regex patterns and Python checks to lightweight on-CPU zero-shot AI extraction and classification models, decision models, and private LLMs.",
    },
    {
      q: "How do teams connect Power BI, Excel, SQL, and ODBC tools?",
      a: "Classifyre provides a PostgreSQL-compatible endpoint with TLS encryption. Each user creates their own personal, expiring, revocable connection for Power BI, Excel, Tableau, DBeaver, or any ODBC/JDBC tool — eliminating shared database passwords. Every query enforces that user's row filters and column masks and records the read with the tool name.",
    },
    {
      q: "Is there a separate Enterprise edition, or is everything truly open source?",
      a: "Everything is open source under Apache-2.0 — SSO, roles, row filters, dynamic masking, SQL/BI gateway, Live query and External Data Products, Bitol ODPS v1.1 & ODCS v3.2 export/import, audit logging, and the Helm chart. We do not gate security features behind an enterprise tier or offer multi-tenant SaaS. You run it yourself, with your own team or the integrator you already work with.",
    },
    {
      q: "Where does Classifyre run? Does data ever leave our environment?",
      a: "Classifyre runs entirely on your own infrastructure — locally with Docker for evaluation, or in production on Kubernetes and OpenShift, whether on-premises, in a private data centre, or in your AWS, Azure, or Google Cloud account. If you connect an optional outside AI service, what you send it leaves your environment; offline and air-gapped deployments are supported too.",
    },
    {
      q: "How does Classifyre compare to Delta Sharing or OpenSharing?",
      a: "Delta Sharing and OpenSharing vend pre-signed URLs or temporary storage credentials so external Spark or Python jobs can download Parquet files straight from object storage, with the recipient paying compute. That scales well for bulk multi-terabyte transfers, but the protocol has no row filters or column masking (Databricks refuses to share masked or row-filtered tables directly) and the self-hosted OpenSharing reference server is still early-stage and Delta-only. Classifyre sits in the query path: it reads Delta, Iceberg, Parquet, Databricks Delta tables, PostgreSQL, MySQL, SQL Server, and CRMs in place without copying them, enforces automatic PII masking and fail-closed row filters on every query and Data Product, serves Power BI, Excel, Tableau, ODBC, and MCP AI agents over TLS, and records every table read with SQL — 100% Apache-2.0 and self-hosted. The two also work together: from v0.9.23 Classifyre reads Delta Shares as a source, so the recipient of a share can scan it for personal data, mask it, and query it under their own rules.",
    },
    {
      q: "How does governance scale when we have hundreds of Data Products and AI requests?",
      a: "Classifyre replaces manual ticket queues with approve-by-exception governance: personal Automated Agents acting strictly on their owner's live permissions can auto-approve routine masked access requests and safe masked Data Product owner-consent requests backed by engine-enforced DuckDB masks and row filters, escalating unmasked or Restricted requests to a human owner. When someone proposes a Data Product, agents check existing certified products first so teams reuse live ports instead of multiplying copies. When sources break or ODCS quality rules fail, agents run non-destructive triage that traces downstream Data Products and posts a review brief on your Dashboard — starting in read-only dry-run mode, logging every action under the Agent channel, and never writing back to source databases.",
      href: "/automated-data-governance/",
      linkLabel: "See approve-by-exception governance",
    },
  ],
} as const;

/* ── Incident response (secondary use-case page) ────────────────────────── */

const enIncident = {
  metaTitle: "Open-Source Data Leak Incident Response",
  metaDescription:
    "When personal data or credentials leak: ranked findings, cross-system fingerprints, structured cases with evidence, and transparent automated triage.",
  breadcrumb: "Incident response",
  chip: "Use case · Incident response",
  titleLead: "When sensitive data leaks,",
  titleHighlight: "trace it fast.",
  lede: "Daily governance prevents most exposure. When a customer export leaves by email or an API key appears in a shared repository, Classifyre's detection engine feeds structured incident response: standing watches, cross-system duplicate fingerprints, evidence-backed cases, and transparent triage.",
  ctaPrimary: "Explore live case",
  ctaSecondary: "Read case files",
  points: {
    marker: "Capabilities",
    title: "From initial alert to defensible conclusion.",
    items: [
      {
        title: "Standing inquiries",
        body: "Saved queries (such as “PII leaving the organisation”) that automatically surface matching findings across every scan.",
        href: docs.inquiry,
      },
      {
        title: "Cross-system fingerprints",
        body: "Deterministic duplicate and near-duplicate matching that links leaked files back to their internal source across systems.",
        href: docs.duplicates,
      },
      {
        title: "Cases & evidence",
        body: "Structured workspaces that gather exhibits, weigh competing explanations, and document how a conclusion was reached.",
        href: docs.cases,
      },
      {
        title: "Supervised autopilot",
        body: "Automated agents that maintain fingerprints and draft case summaries between scans — logging every step and keeping humans in control.",
        href: docs.autopilot,
      },
    ],
    linkLabel: "Read the docs",
  },
  faq: [
    {
      q: "How does incident response relate to Classifyre's data governance platform?",
      a: "It runs on the exact same open-source connectors and detection engine. Governance controls who accesses data every day; incident response is ready whenever a detector flags an unexpected leak or exposed secret.",
    },
    {
      q: "Does the autopilot act without human approval?",
      a: "No. In observe-only mode every action remains a proposal for a reviewer to accept or dismiss, every step is logged, and background agents never query table rows directly.",
    },
    {
      q: "Can security teams deploy this standalone?",
      a: "Yes. Connect your repositories, buckets, mail gateways, or wikis, enable secret and PII detectors, and triage findings immediately — adding governed SQL access and masking whenever you are ready.",
    },
  ],
} as const;

/* ── Assembled copy ─────────────────────────────────────────────────────── */

export const en = {
  hero: enHero,
  opening: enOpening,
  sheet: enSheet,
  path: enPath,
  mascots: enMascots,
  install: enInstall,
  tension: enTension,
  journey: enJourney,
  spotlight: enSpotlight,
  tin: enTin,
  readers: enReaders,
  demo: enDemo,
  sectors: enSectors,
  convert: enConvert,
  faq: enFaq,
  incident: enIncident,
} as const;

type Widen<T> = T extends string
  ? string
  : T extends (...args: infer A) => infer R
    ? (...args: A) => R
    : T extends readonly (infer U)[]
      ? readonly Widen<U>[]
      : T extends object
        ? { [K in keyof T]: Widen<T[K]> }
        : T;

export type LandingCopy = Widen<typeof en>;

export const landingCopy: Record<Locale, LandingCopy> = {
  en,
  de,
};

export function getLandingCopy(locale: Locale): LandingCopy {
  return landingCopy[locale] ?? en;
}

export const landingLinks = {
  routes,
  docs,
} as const;
