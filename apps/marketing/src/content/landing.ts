import de from "@site/src/content/texts/de/landing.json";
import es from "@site/src/content/texts/es/landing.json";
import it from "@site/src/content/texts/it/landing.json";
import fr from "@site/src/content/texts/fr/landing.json";
import sv from "@site/src/content/texts/sv/landing.json";
import pl from "@site/src/content/texts/pl/landing.json";
import { docs, routes } from "@site/src/lib/site";
import { localized, phrase } from "@site/src/content/localized";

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
 * access plus row and column masking, package live queries, workflows and
 * tables built elsewhere into versioned, open-standard Data Products (Bitol ODPS v1.1 + ODCS
 * v3.2), and serve Power BI, Excel, SQL, and MCP AI agents with every table
 * read logged.
 */

/* ── Hero ───────────────────────────────────────────────────────────────── */

const enHero = {
  chips: ["Data Governance Platform"],
  titleA: "Find it. Govern it.",
  titleBLead: "Use it",
  titleBHighlight: "safely.",
  lede: "Classifyre connects directly to your existing databases, lakehouses, file stores, and identity directory, and turns live queries, Python and Spark workflows, and the tables dbt or Databricks already build into Data Products with an owner, a contract and a version. Metrics are defined once, for reports and AI agents alike. Everything leaves in open formats: ODPS v1.1 and ODCS v3.2 (Linux Foundation / Bitol) and Apache Ossie. People keep using Power BI, Excel and SQL, and AI agents connect over MCP with a personal token.",
  longer: "The longer answer",
  ctaPrimary: "Deploy open source",
  ctaSecondary: "Ask a question",
  ctaShowcase: "Explore live demo",
  proofBar: [
    { label: "Licence", value: "100% Apache-2.0 open source" },
    { label: "Infrastructure", value: "Docker, Kubernetes & OpenShift" },
    { label: "Data estate", value: "41 connectors + Python SDK" },
    { label: "Open standards", value: "ODPS v1.1 · ODCS v3.2 · Apache Ossie" },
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

/* ── Homepage Data Products Storefront Spotlight ────────────────────────── */

const enSpotlight = {
  marker: "Data Products Storefront",
  title: "Inside the real Data Products storefront.",
  lede: "One catalog where analysts, engineers and AI assistants find data they can rely on, whether it is a live query, a workflow, or a table dbt or Databricks builds.",
  points: [
    "One governed SQL address (products.<slug>.<port>) for every product, however it is built.",
    "Health, reads in the last 30 days, end dates, and a Certified badge that is suspended when a check fails.",
    "Standard files to take along: ODPS v1.1, ODCS v3.2 and Apache Ossie for the metrics.",
  ],
  ctaPrimary: "Explore Data Products",
  ctaDocs: "Read the docs",
  frameLabel: "Classifyre · Data Products Storefront",
  badges: ["Certified", "Built elsewhere", "Healthy", "ODPS v1.1"],
  imageAlt:
    "Classifyre Data Products storefront showing Regional Revenue (Certified, Healthy, v2.0.0), Daily Revenue Mart (Built elsewhere, Promoted), EU Retention Cohort (Proposed), and Legacy Regional Pipeline with deprecation sunset banner",
  caption:
    "Data Products side by side, with their badges, health, use and end dates.",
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
  rowsLabel: phrase<[n: number]>(["n"], { one: "1 row", other: "{{n}} rows" }),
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

/* ── FAQ ────────────────────────────────────────────────────────────────── */

const enFaq = {
  marker: "FAQ",
  title: "Common questions from technical and business leaders.",
  lede: "",
  items: [
    {
      q: "What is Classifyre?",
      a: "Classifyre is open-source data governance software (Apache-2.0) that you run on your own servers with Docker, Kubernetes or OpenShift. It scans databases, lakehouses, file stores and business apps for personal data and secrets, masks the sensitive columns while a query runs, packs tables into Data Products with an owner and a contract, defines metrics once for everybody, and logs every read. People keep using Power BI, Excel or SQL, and AI assistants connect over MCP.",
    },
    {
      q: "Can we connect Claude, ChatGPT or our own AI agent to our data?",
      a: "Yes. Classifyre has an MCP server, so Claude, ChatGPT, Copilot, Cursor and other MCP clients connect with a personal token. The assistant then has the rights of the person who made the token: the same tables, the same rows, the same masks, and its reads are in the log. You can also build your own agents inside Classifyre, tell them in plain language what to do, and decide area by area whether they may act or only suggest. They run on Claude, Gemini, OpenAI or a model you host yourself.",
      href: "/automated-data-governance/",
      linkLabel: "How agents approve by exception",
    },
    {
      q: "What makes Classifyre different from closed-source tools like Microsoft Purview, Immuta, or Unity Catalog?",
      a: "Closed-source platforms either lock governance to a single cloud (such as Unity Catalog to Databricks or Microsoft Fabric OneLake) or require costly commercial licences and SaaS dependencies. Notably, Microsoft Purview Data Governance (Unified Catalog and Data Map) retires on 12 November 2027 with new accounts blocked now (Microsoft 365 Security/Compliance is unaffected), leaving hybrid SQL Server and Power BI shops looking for a Fabric-free exit ramp. Classifyre is 100% open source under Apache-2.0, runs on your own infrastructure across 41 built-in connectors plus a Custom Python SDK (42 source types), and unifies discovery, runtime masking, SQL/BI access, Data Products and metrics in open formats (ODPS v1.1, ODCS v3.2, Apache Ossie), personal-token MCP, and audit logging in one transparent platform.",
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
      a: "Anyone can propose a Data Product on a visual canvas (seeing column names without raw rows) or via MCP. A publishing team claims it and builds it one of four ways: as a live query over up to 8 sources, drawn on the canvas or proposed by AI; as a workflow in Python; as a workflow on Spark; or by taking a table that dbt, Databricks or Airflow already builds. Upstream table owners grant time-bound approval (or delegate safe masked use to an Approve-by-Exception agent), source masks carry over as an unbreakable floor, breaking v2 changes run side-by-side until promoted, and every Data Product exports as Bitol ODPS v1.1 + ODCS v3.2.",
      href: "/data-products/",
      linkLabel: "Explore Data Products",
    },
    {
      q: "Does Classifyre have a semantic layer?",
      a: "Yes. You define a metric such as net revenue once on a Data Product, and people, reports and AI agents get the same calculation, each with their own access rights. Business objects such as Customer or Shop form the ontology: they say what the data is about and which tables hold it. Both can be imported and exported as Apache Ossie files, the open format for semantic models.",
      href: "/semantic-layer/",
      linkLabel: "Semantic layer and ontology",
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
      a: "Everything is open source under Apache-2.0 — SSO, roles, row filters, dynamic masking, SQL/BI gateway, Data Products, workflows, metrics and business objects, ODPS, ODCS and Apache Ossie files, audit logging, and the Helm chart. We do not gate security features behind an enterprise tier or offer multi-tenant SaaS. You run it yourself, with your own team or the integrator you already work with.",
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

/* ── Incidents (a page of its own) ──────────────────────────────────────── */

const enIncident = {
  metaTitle: "Open-Source Data Incident Management",
  metaDescription:
    "When a source, workflow or Data Product keeps failing, Classifyre opens one incident: what is affected, the evidence, the cause and how it was resolved.",
  breadcrumb: "Incidents",
  titleLead: "When data breaks,",
  titleHighlight: "see what it affects.",
  lede: "Classifyre scans your sources, runs your workflows and measures your Data Products, so it notices when one of them stops working. If that keeps happening, it opens an incident that lists everything affected and brings the evidence. Related failures share one incident. When everything works again and nobody has worked on it, it resolves itself. Otherwise it stays open until a person writes down what happened.",
  ctaPrimary: "Explore the live showcase",
  ctaSecondary: "Read the docs",
  points: {
    title: "From the first failure to the resolution.",
    items: [
      {
        title: "Noticed without you",
        body: "Three failed scans or scheduled runs in a row, a Data Product that is no longer healthy, or a sudden rise in findings open an incident by themselves. You can open one by hand at any time.",
        href: docs.automaticIncidents,
      },
      {
        title: "Not one alert each",
        body: "The source, the workflow and the Data Product built on it stand on one board, and lines show what feeds what. If it fails again, that counts up on the same incident.",
        href: docs.incidentBoard,
      },
      {
        title: "Look where it started",
        body: "Put tables and findings next to it as evidence, write down what you think happened, and weigh what speaks for and against it.",
        href: docs.hypotheses,
      },
      {
        title: "Nothing left open",
        body: "An incident nobody has touched resolves itself once everything works again. In all others a person writes the resolution, and a picture of the board is kept.",
        href: docs.resolving,
      },
    ],
    linkLabel: "Read the docs",
  },
  leak: {
    title: "Also for the day a file gets out.",
    items: [
      {
        title: "Find the copies",
        body: "After every scan, Classifyre finds files that are the same or almost the same, in all your systems.",
      },
      {
        title: "See who read it",
        body: "The log names the person, the table, the tool and the time of every read through Classifyre.",
      },
      {
        title: "Keep watching",
        body: "A watch looks for matching findings in every new scan and can add them to the incident.",
      },
      {
        title: "Let agents prepare it",
        body: "They suggest evidence and explanations, with a reason for each. You accept or dismiss them.",
      },
    ],
  },
  faq: [
    {
      q: "What opens an incident by itself?",
      a: "Three failed scans of a source in a row, three failed scheduled runs of a workflow in a row, an active Data Product whose measured health is degraded, blocked or not available, and a scan that finds far more than usual. In each workspace you can switch these off one by one and change the number of failures.",
    },
    {
      q: "Does every failure become an incident of its own?",
      a: "No. A failure joins the open incident about the same source, workflow or Data Product, or about something connected to it. If several sources fail within an hour, for example because of a broken network, they share one incident too.",
    },
    {
      q: "Can an incident reveal data somebody may not see?",
      a: "It does not copy error messages, because they can contain the data a job was reading. The incident says what failed and links to the scan or run, where the usual rights apply.",
    },
    {
      q: "Can we send incidents to Slack, Teams or our ticket system?",
      a: "Yes, with webhooks. They report when an incident opens, changes or is resolved, signed for your own tools, or as a message in Slack and Microsoft Teams.",
      href: "/webhooks/",
      linkLabel: "How webhooks work",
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
  spotlight: enSpotlight,
  tin: enTin,
  readers: enReaders,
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

export const getLandingCopy = localized<LandingCopy>(en, {
  de,
  es,
  it,
  fr,
  sv,
  pl,
});

export const landingLinks = {
  routes,
  docs,
} as const;
