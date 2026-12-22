import de from "@site/src/content/posters-de";
import type { Locale } from "@site/src/lib/locale";
import type { TopicId } from "@site/src/content/topics/types";

/**
 * Copy of the poster sections: the home page below the opening, and the
 * pictures at the top of the topic pages.
 *
 * Each section answers one question a visitor has, with something to try.
 * What the examples do is what the product does, as documented at
 * docs.classifyre.com: change them only together with the docs.
 */

const copies = {
  title: "One customer list. How many copies?",
  lede: "Someone needs the data, so someone exports it. Then it is mailed, renamed and pasted, and nobody can say who has it.",
  label: "Compare today with Classifyre",
  before: "Today",
  after: "With Classifyre",
  beforeCount: "copies. No rules on any of them.",
  afterCount: "table. One set of rules, read in place.",
  files: [
    { name: "customers.xlsx", where: "Shared drive" },
    { name: "customers_final.xlsx", where: "Email attachment" },
    { name: "customers_final_v2.csv", where: "A laptop" },
    { name: "customers_for_AI.csv", where: "Pasted into a chatbot" },
    { name: "customers_backup.sql", where: "Old test server" },
    { name: "customers_agency.zip", where: "Outside the company" },
  ],
  table: "customers",
  tableWhere: "Stays in your database",
  fyreAlt: "Mr. Fyre running after the copies",
  staysTitle: "What stays as it is",
  stays: [
    "Your databases, lakehouse and files",
    "Your pipelines: dbt, Databricks, Airflow",
    "Your directory: Entra ID, Active Directory, Okta",
    "Your tools: Power BI, Excel, Tableau",
  ],
  newTitle: "What Classifyre adds",
  adds: [
    "It finds the personal data and secrets inside",
    "One place for owners, masks and row rules",
    "One address that every tool and AI agent reads from",
    "A record of who read which table",
  ],
  more: "More on how it fits in",
} as const;

const sources = {
  title: "Does it read yours?",
  lede: (n: number) =>
    `${n} connectors are built in. They read your data where it is, without moving it.`,
  label: "Search the connectors",
  placeholder: "Type a system, like Oracle",
  found: (n: number) => (n === 1 ? "1 match" : `${n} matches`),
  none: "Not built in yet. You can write it in Python with the SDK, or tell us about it.",
  sdk: "Write your own",
  ask: "Tell us",
  all: "All sources",
} as const;

const scan = {
  title: "Paste something. See what is in it.",
  lede: "A column called “notes” can hold anything, so Classifyre reads the values, not just the names. Try the idea here: this box runs in your browser and sends nothing.",
  examples: [
    {
      name: "A support ticket",
      text: "Hi, Emma Clarke here. Please refund NL91 ABNA 0417 1643 00, not my old card 4111 1111 1111 1111. Reach me at emma@example.com or +31 20 555 0142.\n\nOrder number 4111 1111 1111 1112",
    },
    {
      name: "A config file",
      text: "DB_HOST=10.0.0.12\nAWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE\npassword=winter-2026\nowner=ops@example.com",
    },
    {
      name: "A table export",
      text: "17;Lucas Martin;call +32 2 555 01 88\n18;Sofia Rossi;IBAN DK50 0040 0440 1162 43\n19;Noah Jensen;IBAN NL69 INGB 0123 4567 88",
    },
  ],
  examplesLabel: "Start from an example",
  inputLabel: "Text to check",
  outputLabel: "What it found",
  count: (n: number) => (n === 1 ? "1 finding" : `${n} findings`),
  nothing: "Nothing found. Try an email address or an IBAN.",
  kinds: {
    iban: { name: "IBAN", why: "The check digits are right." },
    card: { name: "Card number", why: "The check digit is right." },
    email: { name: "Email", why: "A complete address." },
    phone: { name: "Phone", why: "An international number." },
    ssn: {
      name: "US social security number",
      why: "A number that can be issued.",
    },
    cloudKey: {
      name: "Cloud key",
      why: "Starts like an AWS key and has its length.",
    },
    token: { name: "GitHub token", why: "Starts like one and has its length." },
    password: { name: "Password", why: "It says so right in front." },
  },
  lookalike: "Looks like one, but the check digits are wrong. Left alone.",
  factsTitle: "The real detectors go further",
  facts: [
    { big: "42", small: "kinds of personal data, from 10 jurisdictions" },
    { big: "Secrets", small: "keys, tokens and passwords in files and tables" },
    {
      big: "Yours",
      small:
        "customer numbers, project names: with a pattern, Python or a local AI model",
    },
  ],
  more: "More on detectors",
} as const;

const masks = {
  title: "Hide the value. Keep it useful.",
  lede: "A mask works inside the query, so no filter or join gets around it. Pick one and see what an analyst can still do.",
  label: "Choose a mask for the IBAN column",
  column: "iban",
  gone: "No such column",
  questions: [
    "Read it",
    "Join tables on it",
    "Count different values",
    "Find a customer by it",
  ],
  clearLabel: "Who still sees the real value",
  kinds: [
    {
      name: "In clear",
      show: "clear",
      can: [true, true, true, true],
      say: "No mask. Fine for a city, not for an account number.",
      clear: "Everyone who may query the table.",
    },
    {
      name: "Last four",
      show: "partial",
      can: [false, false, false, false],
      say: "Enough to confirm an account on the phone.",
      clear: "People with unmasked rights, the owner and the stewards.",
    },
    {
      name: "Redacted",
      show: "redact",
      can: [false, false, false, false],
      say: "The column is there, its content is not.",
      clear: "People with unmasked rights, the owner and the stewards.",
    },
    {
      name: "Hashed",
      show: "hash",
      can: [false, true, true, false],
      say: "The same value always gives the same code. Analysts join and count customers without knowing who they are.",
      clear: "People with unmasked rights, the owner and the stewards.",
    },
    {
      name: "Hidden",
      show: "hidden",
      can: [false, false, false, false],
      say: "The column is missing from the table. Asking for it by name gives an error.",
      clear: "People with unmasked rights, the owner and the stewards.",
    },
    {
      name: "Restricted",
      show: "restricted",
      can: [false, false, false, false],
      say: "For a national ID: hidden even from people who may read the rest of the table in clear.",
      clear: "Only the owner and the stewards.",
    },
  ],
  yes: "yes",
  no: "no",
  rows: "Rows work the same way. A rule gives the Amsterdam office its Amsterdam customers. Without a rule for your group, you get no rows.",
  note: "Masking is not anonymisation: who can read the other columns may still work out who it is.",
  more: "More on access and masks",
} as const;

const plug = {
  title: "Keep your tool. Change the address.",
  lede: "To your tools, Classifyre looks like a PostgreSQL database. To an AI assistant, it is an MCP server. Pick yours and follow the steps.",
  label: "Choose your tool",
  copy: "Copy",
  copied: "Copied",
  tools: [
    {
      name: "Power BI",
      steps: [
        "In Classifyre, open Settings, SQL connections, and choose New connection. The password is shown once.",
        "In Power BI: Get data, PostgreSQL database. Paste the server and database.",
        "Sign in with the connection’s user and password. Import mode works best.",
      ],
      code: "Server:   sql.example.com:5432\nDatabase: finance",
    },
    {
      name: "Excel",
      steps: [
        "In Classifyre, make a SQL connection and name it Excel.",
        "Install the PostgreSQL ODBC driver.",
        "In Excel: Data, Get Data, From Other Sources, From ODBC. Paste the line.",
      ],
      code: "Driver={PostgreSQL Unicode};Server=sql.example.com;Port=5432;Database=finance;Uid=lena_excel;Pwd=…;SSLMode=verify-full;",
    },
    {
      name: "SQL",
      steps: [
        "In Classifyre, make a SQL connection. It reads what you may read, and nothing else.",
        "Paste the line into a terminal. DBeaver, Tableau and Metabase take the same host, user and password.",
        "Query as usual. Masked columns stay masked.",
      ],
      code: 'psql "host=sql.example.com port=5432 dbname=finance user=lena_sql sslmode=verify-full sslrootcert=system"',
    },
    {
      name: "AI agent",
      steps: [
        "In Classifyre, open your account menu, MCP connections, and create a token. It acts as you.",
        "Add the address and the token to Claude, ChatGPT, Copilot or Cursor.",
        "Ask in plain words. The agent gets your rights, your rows and your masks.",
      ],
      code: "https://your-host/mcp/\nAuthorization: Bearer cfmcp_…",
    },
  ],
  guide: "Full guide",
  more: "More on connections",
} as const;

const receipt = {
  title: "Who read that? Look at the receipt.",
  lede: "Every read of a table is written down: who, which table, when, and through which tool. Ask it something.",
  label: "Questions for the log",
  head: "Activity, 22 December",
  total: (n: number, all: number) => `${n} of ${all} entries`,
  questions: [
    { ask: "Everything", match: "all" },
    { ask: "What did the AI read?", match: "ai" },
    { ask: "What did Lena read?", match: "lena" },
    { ask: "Who exported data?", match: "export" },
    { ask: "Who got access?", match: "access" },
  ],
  rows: [
    {
      time: "09:02",
      who: "Lena",
      what: "read customers",
      how: "Power BI",
      tags: ["lena"],
    },
    {
      time: "09:14",
      who: "Tom",
      what: "read customers",
      how: "psql",
      tags: [],
    },
    {
      time: "09:31",
      who: "Claude, for Lena",
      what: "read customers",
      how: "MCP",
      tags: ["ai", "lena"],
    },
    {
      time: "10:05",
      who: "Anna",
      what: "gave Finance access to invoices",
      how: "until 30 June",
      tags: ["access"],
    },
    {
      time: "11:40",
      who: "Tom",
      what: "exported invoices",
      how: "Excel file",
      tags: ["export"],
    },
    {
      time: "14:20",
      who: "Claude, for Tom",
      what: "read invoices",
      how: "MCP",
      tags: ["ai"],
    },
    {
      time: "16:48",
      who: "Lena",
      what: "read orders",
      how: "SQL workbench",
      tags: ["lena"],
    },
  ],
  foot: "The log names tables, never the rows inside them.",
  note: "It covers reads that go through Classifyre. To close the side door, take direct database logins away from people and give one to Classifyre.",
  more: "More on quality checks, owners and contracts",
} as const;

const start = {
  title: "What are you using today?",
  lede: "Find your situation. Each answer says when Classifyre fits, and when the other tool is the better choice.",
  toolsTitle: "A governance or sharing tool",
  tools: [
    { name: "Microsoft Purview", href: "/microsoft-purview-alternative" },
    {
      name: "DataHub or OpenMetadata",
      href: "/datahub-openmetadata-comparison",
    },
    { name: "Unity Catalog", href: "/unity-catalog-alternative" },
    { name: "Immuta", href: "/immuta-alternative" },
    { name: "Delta Sharing", href: "/delta-sharing-alternative" },
  ],
  topicsTitle: "No tool yet, but a problem",
  topics: [
    { name: "Everyone can read everything", href: "/data-access-governance" },
    { name: "Access requests pile up", href: "/automated-data-governance" },
    { name: "We export from Salesforce", href: "/salesforce-data-governance" },
    { name: "We have several CRMs", href: "/crm-data-governance" },
    { name: "Nobody trusts the tables", href: "/data-products" },
    { name: "Something has leaked", href: "/use-cases/incident-response" },
  ],
  more: "Examples by industry",
} as const;

const run = {
  title: "Try it on your own laptop.",
  lede: "One command starts everything. No sign-up, no licence key, nothing locked.",
  steps: [
    "Run this. You need Docker.",
    "Open localhost:3000 and sign in as classifyre, password classifyre. You choose a new one right away.",
    "Connect a source and start a scan. Its findings show what needs a rule.",
  ],
  clusterTitle: "Then move it to your cluster",
  clusterSay:
    "The same software, installed with Helm on Kubernetes or OpenShift: on your premises or in your own cloud account.",
  askTitle: "Not sure it fits?",
  askSay:
    "Ask us about your sources, your directory or a setup the docs do not cover. You get an honest answer, also when it is no.",
  ask: "Ask a question",
  guide: "Installation guide",
  github: "Code on GitHub",
  fyreAlt: "Mr. Fyre waving",
} as const;

/* ── The pictures on the topic pages ────────────────────────────────────── */

const access = {
  label: "Choose who opens the table",
  sceneLabel:
    "A steel cabinet with a table of payments in it. A group puts in its key card, and shutters close over the rows it may not read and slabs over the masked columns.",
  table: "payments",
  groups: [
    {
      name: "Amsterdam office",
      cities: ["Amsterdam"],
      masked: true,
      say: "The row rule gives this group its own city. Names and IBANs are masked.",
    },
    {
      name: "Finance",
      cities: "all",
      masked: false,
      say: "A grant to read in clear, with an end date. After 30 June the masks are back.",
    },
    {
      name: "AI agent of the Amsterdam office",
      cities: ["Amsterdam"],
      masked: true,
      say: "It asks with the rights of the person behind it. Same rows, same masks.",
    },
    {
      name: "New group, no rule yet",
      cities: [],
      masked: true,
      say: "Row rules are on and none is for this group, so it gets nothing.",
    },
  ],
  count: (n: number, all: number) => `${n} of ${all} rows`,
} as const;

const sorter = {
  label: "Choose a request",
  sceneLabel:
    "A small steel robot at a conveyor belt reads access requests, stamps them, and approves them or passes them on to a person.",
  agent: "Your agent",
  requests: [
    {
      name: "Orders, masked, for 90 days",
      fails: [],
      why: "It is in the log, with an end date.",
    },
    {
      name: "Orders, with emails in clear",
      fails: [2],
      why: "Personal data in clear needs a person.",
    },
    {
      name: "Orders, but every column",
      fails: [1],
      why: "The request does not name its columns.",
    },
    {
      name: "Orders, with no end date",
      fails: [3],
      why: "Access has to end within a year.",
    },
  ],
  checks: [
    "Says what it is for",
    "Names each column",
    "No personal data in clear",
    "Ends within a year",
    "The team may see some rows",
  ],
  approved: "Approved",
  approvedSay: "Your agent said yes, on your behalf. It is in the log.",
  asked: "Over to you",
  askedSay:
    "The agent may not decide this. It lands on the owner’s desk, with the reason.",
  note: "These limits are in the code, not in the prompt. The agent can approve or pass on. It can never reject.",
} as const;

const scrub = {
  label: "Choose where you read the case",
  sceneLabel:
    "A support case on a steel stand. A bar of light goes down over the text, and plates snap onto the card number, the IBAN, the phone number, the email address and the password.",
  views: [
    {
      name: "In Salesforce",
      say: "The case as the support agent typed it. Classifyre does not change anything in Salesforce.",
    },
    {
      name: "In SQL and Power BI",
      say: "The text stays readable, so you can still count reasons for calls. Names stay too: this mask removes identifiers, it does not anonymise.",
    },
  ],
  field: "Case 00184, description",
  parts: [
    "Emma called about a double charge. Card ",
    { value: "4111 1111 1111 1111", tag: "card number" },
    ", refund to ",
    { value: "NL91 ABNA 0417 1643 00", tag: "iban" },
    ". Call back on ",
    { value: "+31 20 555 0142", tag: "phone" },
    " or write to ",
    { value: "emma@example.com", tag: "email" },
    ". Portal password is ",
    { value: "winter-2026", tag: "secret" },
    ".",
  ],
} as const;

const same = {
  label: "Choose how you look at the records",
  sceneLabel:
    "Four steel plates, one record from each CRM. They turn over from email address to code, and the three with the same code slide together as one person.",
  records: [
    { crm: "Salesforce", email: "emma@example.com" },
    { crm: "HubSpot", email: "Emma@Example.com" },
    { crm: "Dynamics", email: "lucas@example.com" },
    { crm: "Attio", email: "EMMA@example.com" },
  ],
  views: [
    {
      name: "As stored",
      say: "Four CRMs, four records. Is that four customers?",
    },
    {
      name: "As an analyst sees it",
      say: "The hashed mask turns each address into a code. Upper and lower case do not matter.",
    },
    {
      name: "Joined",
      say: "Equal codes join, so three of the records are one person. Nobody had to read an address.",
    },
  ],
  yes: "Same person",
  note: "The codes shown here are simplified; Classifyre adds a secret salt.",
} as const;

/** The systems on the belt of the Sources page. What each can do is looked up. */
const drums = {
  label: "Choose a kind of system",
  sceneLabel:
    "Steel drums with the logos of databases, lakehouses, file stores and business apps ride in on a conveyor belt. A lamp goes over them, and a flag says what Classifyre can do with each.",
  scan: "Scan",
  sql: "Scan + SQL",
  families: [
    {
      name: "Databases",
      say: "Classifyre reads the tables where they are and samples the values, not just the column names.",
      drums: [
        { type: "POSTGRESQL", name: "PostgreSQL" },
        { type: "MSSQL", name: "SQL Server" },
        { type: "ORACLE", name: "Oracle" },
        { type: "MYSQL", name: "MySQL" },
        { type: "MONGODB", name: "MongoDB" },
      ],
    },
    {
      name: "Lakehouses",
      say: "Iceberg, Delta and Parquet tables included. Nothing is copied into Classifyre first.",
      drums: [
        { type: "SNOWFLAKE", name: "Snowflake" },
        { type: "DATABRICKS", name: "Databricks" },
        { type: "BIGQUERY", name: "BigQuery" },
        { type: "ICEBERG_REST", name: "Iceberg" },
        { type: "TRINO", name: "Trino" },
      ],
    },
    {
      name: "File stores",
      say: "Documents, spreadsheets and exports are opened and read, also the ones everybody has forgotten.",
      drums: [
        { type: "S3_COMPATIBLE_STORAGE", name: "S3" },
        { type: "AZURE_BLOB_STORAGE", name: "Azure Blob" },
        { type: "GOOGLE_CLOUD_STORAGE", name: "Google Cloud" },
        { type: "DROPBOX", name: "Dropbox" },
        { type: "LOCAL_FOLDER", name: "Folder" },
      ],
    },
    {
      name: "CRMs",
      say: "Standard and custom objects, with what people typed into the free text fields.",
      drums: [
        { type: "SALESFORCE", name: "Salesforce" },
        { type: "HUBSPOT", name: "HubSpot" },
        { type: "DYNAMICS_365", name: "Dynamics" },
        { type: "ATTIO", name: "Attio" },
      ],
    },
    {
      name: "Wikis, tickets, code",
      say: "Passwords in a wiki page, an API key in a commit: the scan finds those too.",
      drums: [
        { type: "CONFLUENCE", name: "Confluence" },
        { type: "JIRA", name: "Jira" },
        { type: "GIT", name: "Git" },
        { type: "MICROSOFT_365", name: "Microsoft 365" },
        { type: "KAFKA", name: "Kafka" },
      ],
    },
  ],
} as const;

const rack = {
  label: "Choose a step",
  sceneLabel:
    "A leaked file drops into a steel rack. A lamp goes along a drawer and lifts out three copies, they join the leaked file as one case, and a drafted report lands on it.",
  short:
    "A customer list is out, or a key is in a public place. Classifyre finds the copies, collects the evidence, and you decide what it means.",
  steps: ["Alert", "Copies", "Case", "Report"],
  leaked: "Customers export",
  tag: "Leaked",
  files: [
    { name: "Contracts 2025", copy: false },
    { name: "Customers list", copy: true },
    { name: "Customers old", copy: true },
    { name: "Menu plan", copy: false },
    { name: "Customers test", copy: true },
  ],
  caseName: "Case 042",
  draft: "Draft ready. You decide.",
} as const;

const making = {
  label: "Choose a step",
  sceneLabel:
    "A Data Product being made on a production line: a tin drawn in light, then filled from two tables, sealed under a steel bell, and connected to Power BI, SQL and an AI agent.",
  proposal: "Wanted: 5 columns",
  tables: [
    { name: "orders", source: "PostgreSQL" },
    { name: "accounts", source: "Salesforce" },
  ],
  agreed: "Owner agrees",
} as const;

const versus = {
  fits: "Which one fits you?",
  follow: "Follow the data",
  step: "Step",
  calendar: {
    month: "November 2027",
    day: "12",
    say: "Purview Data Governance ends",
  },
} as const;

/** One or two sentences under the H1. The long lede is folded below it. */
const topics: Record<TopicId, string> = {
  "data-access-governance":
    "You decide which group may read which rows and columns. Classifyre applies that to every query, in every tool.",
  "automated-data-governance":
    "Harmless requests get an answer at once. The ones that need a person get a person.",
  "salesforce-data-governance":
    "Query Salesforce next to your other data, live and without an export. What support agents typed into a case stays protected.",
  "crm-data-governance":
    "Query Salesforce, HubSpot, Dynamics 365 and Attio together, and recognise the same customer without reading their address.",
  "microsoft-purview-alternative":
    "Unified Catalog and Data Map end; Microsoft 365 compliance stays. Here is who should move to Fabric, and who should look at Classifyre.",
  "immuta-alternative":
    "Immuta writes your policies into the warehouse. Classifyre sits in front of all your systems and is open source.",
  "unity-catalog-alternative":
    "Unity Catalog governs what lives in Databricks. Classifyre governs what lives next to it as well.",
  "datahub-openmetadata-comparison":
    "Catalogs describe your data. Classifyre also serves it, with masks on. Often the question is which part you are missing.",
  "delta-sharing-alternative":
    "Delta Sharing hands over files. Classifyre hands over answers, with masks on. They also work together.",
};

/** The Data Products page. Its longer copy lives in `data-products.ts`. */
const products = {
  short:
    "A Data Product is a dataset with an owner, a contract and rules that hold. Teams find it, ask for it, and use it in Power BI, in SQL or through an AI agent.",
  buildLabel: "Choose how it is built",
  live: "Join it here, with SQL",
  external: "Keep your dbt or Databricks table",
  guaranteesLabel: "Choose what you want to know",
  guarantees: [
    "Can someone take a mask off?",
    "Who agreed to this?",
    "Is it still good today?",
    "What breaks if we change it?",
    "How does an AI agent use it?",
  ],
  steps: [
    "A sketch",
    "Filled, and agreed",
    "Sealed",
    "Opened by everyone allowed",
  ],
  marks: { full: "Yes", partial: "In part", missing: "No" },
} as const;

export const en = {
  copies,
  sources,
  scan,
  masks,
  plug,
  receipt,
  start,
  run,
  access,
  sorter,
  scrub,
  same,
  drums,
  rack,
  making,
  versus,
  topics,
  longer: "The longer answer",
  docs: "Read the docs",
  products,
  try: "Try it yourself",
  practice: "More on this",
  table: "Every point in detail",
  sourcesLabel: "Sources",
  notDo: "What it does not do",
  next: "Read next",
} as const;

type Widen<T> = T extends string
  ? string
  : T extends boolean
    ? boolean
    : T extends (...args: infer A) => infer R
      ? (...args: A) => Widen<R>
      : T extends readonly (infer U)[]
        ? readonly Widen<U>[]
        : T extends object
          ? { [K in keyof T]: Widen<T[K]> }
          : T;

export type PostersCopy = Widen<typeof en>;

export function getPosters(locale: Locale): PostersCopy {
  return locale === "de" ? de : en;
}
