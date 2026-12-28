import de from "@site/src/content/texts/de/home.json";
import es from "@site/src/content/texts/es/home.json";
import it from "@site/src/content/texts/it/home.json";
import fr from "@site/src/content/texts/fr/home.json";
import sv from "@site/src/content/texts/sv/home.json";
import pl from "@site/src/content/texts/pl/home.json";
import { localized, phrase } from "@site/src/content/localized";

/**
 * Copy of the home page below the opening: where Classifyre sits (layer), what
 * happens to one table (chain), what agents may do (agents), and three hard
 * cases. What the examples do is what the product does, as documented at
 * docs.classifyre.com and in `apps/api/src/agents/agent-templates.ts`: change
 * them only together with it.
 */

const layer = {
  title: "One layer between your data and everyone who needs it.",
  lede: "Classifyre is open-source data governance software that you run yourself. Your databases stay and your tools stay. It goes in between.",
  sourcesTitle: "Your data stays put",
  sourcesAll: phrase<[n: number]>(["n"], "All {{n}} sources"),
  toolsTitle: "Your tools stay the same",
  tools: [
    { id: "bi", name: "Power BI, Tableau" },
    { id: "sheet", name: "Excel" },
    { id: "sql", name: "SQL, notebooks" },
    { id: "ai", name: "Claude, ChatGPT, Copilot" },
  ],
  label: "What Classifyre does",
  features: [
    {
      name: "Finds personal data",
      say: "Scans tables, files, wikis and tickets, and marks names, IBANs, passwords and anything you define yourself.",
      link: "What it can read",
      href: "/sources",
    },
    {
      name: "Sets who sees what",
      say: "Rows and columns per group. The groups come from the directory you already have.",
      link: "Data access governance",
      href: "/data-access-governance",
    },
    {
      name: "Packs Data Products",
      say: "Datasets with an owner, a contract and a version. Built with SQL, Python or Spark, or by the pipeline you have.",
      link: "Data Products",
      href: "/data-products",
    },
    {
      name: "Says what numbers mean",
      say: "Revenue, refund rate, active customer: defined once, and the same for every report and every AI agent.",
      link: "Semantic layer",
      href: "/semantic-layer",
    },
    {
      name: "Puts agents to work",
      say: "They answer the harmless requests and repair failed scans. The rest comes to you.",
      link: "Approve by exception",
      href: "/automated-data-governance",
    },
    {
      name: "Remembers who read what",
      say: "Person, table, tool and time. When something leaks, you start from facts.",
      link: "Incident response",
      href: "/use-cases/incident-response",
    },
  ],
  base: "Sign-in and groups from Entra ID, Active Directory or Okta",
  host: "Runs on your servers",
} as const;

const chain = {
  title: "Follow one table down the line.",
  sceneLabel:
    "A steel tin on a conveyor belt. It passes three machines that scan it, print its rules and seal it, and ends where Power BI, SQL and an AI agent read from it.",
  label: "Stations",
  play: "Play",
  pause: "Pause",
  machines: ["Scan", "Rules", "Seal"],

  screens: { bi: "Power BI", sql: "SQL", ai: "AI agent" },
  question: "What changed today?",
  tables: [
    {
      name: "Orders",
      source: "PostgreSQL",
      type: "POSTGRESQL",
      owner: "Anna Müller",
      columns: [
        { key: "customer", found: "person", seen: "redacted" },
        { key: "email", found: "email", seen: "hashed" },
        { key: "address", found: "address", seen: "redacted" },
        { key: "amount", found: "", seen: "clear" },
        { key: "status", found: "", seen: "clear" },
      ],
      access: [
        { key: "Analysts", value: "masked" },
        { key: "Finance", value: "in clear" },
        { key: "AI agents", value: "as the asker" },
        { key: "Everyone else", value: "ask first", mark: "stop" },
      ],
    },
    {
      name: "Support cases",
      source: "Salesforce",
      type: "SALESFORCE",
      owner: "Jonas Berg",
      columns: [
        { key: "contact", found: "person", seen: "redacted" },
        { key: "phone", found: "phone", seen: "last four" },
        { key: "message", found: "card number", seen: "scrubbed" },
        { key: "product", found: "", seen: "clear" },
        { key: "status", found: "", seen: "clear" },
      ],
      access: [
        { key: "Support", value: "in clear" },
        { key: "Analysts", value: "masked" },
        { key: "AI agents", value: "as the asker" },
        { key: "Everyone else", value: "ask first", mark: "stop" },
      ],
    },
    {
      name: "Payroll",
      source: "Oracle",
      type: "ORACLE",
      owner: "Maria Costa",
      columns: [
        { key: "employee", found: "person", seen: "redacted" },
        { key: "iban", found: "IBAN", seen: "last four" },
        { key: "tax_id", found: "tax number", seen: "blocked" },
        { key: "department", found: "", seen: "clear" },
        { key: "month", found: "", seen: "clear" },
      ],
      access: [
        { key: "HR", value: "in clear" },
        { key: "Finance", value: "masked" },
        { key: "AI agents", value: "as the asker" },
        { key: "Everyone else", value: "ask first", mark: "stop" },
      ],
    },
  ],
  others: [
    {
      name: "Deliveries",
      source: "Snowflake",
      type: "SNOWFLAKE",
      owner: "Anna Müller",
      columns: [
        { key: "driver", found: "person", seen: "redacted" },
        { key: "address", found: "address", seen: "redacted" },
        { key: "weight", found: "", seen: "clear" },
        { key: "route", found: "", seen: "clear" },
        { key: "arrived", found: "", seen: "clear" },
      ],
    },
    {
      name: "Machine data",
      source: "S3",
      type: "S3_COMPATIBLE_STORAGE",
      owner: "Anna Müller",
      columns: [
        { key: "machine", found: "", seen: "clear" },
        { key: "operator", found: "person", seen: "redacted" },
        { key: "temperature", found: "", seen: "clear" },
        { key: "error", found: "", seen: "clear" },
        { key: "shift", found: "", seen: "clear" },
      ],
    },
    {
      name: "Invoices",
      source: "SQL Server",
      type: "MSSQL",
      owner: "Anna Müller",
      columns: [
        { key: "company", found: "", seen: "clear" },
        { key: "contact", found: "person", seen: "redacted" },
        { key: "iban", found: "IBAN", seen: "last four" },
        { key: "amount", found: "", seen: "clear" },
        { key: "due", found: "", seen: "clear" },
      ],
    },
  ],
  nothing: "nothing",
  titles: [
    "A table",
    "What is inside",
    "What analysts see",
    "Who vouches for it?",
  ],
  owner: "Owner",
  contract: "Contract",
  metrics: "Metrics",
  tablesLabel: "Table on the line",
  seal: "Certified",
  stations: [
    {
      name: "Source",
      title: "It starts in your own system.",
      say: "Classifyre reads the table where it is. You do not have to move it into another warehouse first.",
      facts: [
        "Databases, lakehouses, files, wikis, CRMs",
        "Missing one? Write it in Python",
      ],
    },
    {
      name: "Findings",
      title: "The scan says what is inside.",
      say: "It reads the values, not just the column names. Every finding has a score and a reason.",
      facts: [
        "42 kinds of personal data, plus keys and passwords",
        "Your own: a pattern, Python or an AI model",
      ],
    },
    {
      name: "Rules",
      title: "The owner decides who sees what.",
      say: "Columns with personal data are masked from the next query on. Groups get their rows, for as long as you say.",
      facts: ["Masks work inside the query", "A grant can end on a date"],
    },
    {
      name: "Data Product",
      title: "It gets a name, a contract and a seal.",
      say: "Built with SQL, Python or Spark, or by dbt. If the data goes stale, the seal comes off by itself.",
      facts: [
        "Table owners agree before anyone reads",
        "Its numbers are defined once, for everybody",
      ],
    },
    {
      name: "Use",
      title: "Everyone reads from one address.",
      say: "Each person gets their own rows and masks, in whatever tool they open. An AI agent gets those of the person who asked.",
      facts: [
        "Looks like PostgreSQL to your tools",
        "An MCP server for AI assistants",
      ],
    },
  ],
  /** What runs along: from which station to which, counted from 1. */
  spans: [
    { name: "Owner and contract", from: 3, to: 5 },
    { name: "A log of every change and every read", from: 1, to: 5 },
  ],
} as const;

const agents = {
  title: "Claude, ChatGPT or your own agent. Same rules.",
  lede: "AI assistants connect over MCP, the open standard for giving AI access to tools. Each one works with the rights of the person it works for, and not one row more.",
  sceneLabel:
    "A small steel robot at a conveyor belt. It reads a request on a card, stamps it, and the card turns round to show the answer.",
  label: "Which AI?",
  who: [
    {
      name: "Claude",
      say: "Give it an address and a token of yours, then ask in plain words. It reads your tables with your masks on.",
    },
    {
      name: "ChatGPT",
      say: "The same address, the same rules. Copilot, Cursor and any other MCP client connect this way too.",
    },
    {
      name: "Your own agent",
      say: "Build it inside Classifyre, in a sentence or two. It wakes up when something happens and does the routine work.",
    },
  ],
  prompt: "Approve masked requests for up to 90 days. Leave the rest to me.",
  promptLabel: "What you tell it",
  switchLabel: "May it act on its own?",
  on: "Yes, it may act",
  off: "No, it only suggests",
  sensitive: phrase<[n: number, all: number]>(["n", "all"], "{{n}} of {{all}}"),
  asks: {
    metric: "What is our refund rate?",
    metricAnswer: "5.8 %",
    metricNote: "Calculated the way Finance defined it. No guessing.",
    summary: phrase<[t: string]>(["t"], "Summarise {{t}} for this week"),
    summaryAnswer: "Here you go",
    summaryNote: "Read with Lena’s rights. The log says so.",
    who: phrase<[t: string]>(["t"], "Who is in {{t}}?"),
    whoAnswer: "Names stay masked",
    whoNote: "Lena may not see them, so neither may Claude.",
    export: phrase<[t: string]>(["t"], "Export {{t}} with all names"),
    exportAnswer: "Without the names",
    exportNote: "Asking an AI is not a way around a mask.",
    count: phrase<[t: string]>(["t"], "Which columns in {{t}} are personal?"),
    countNote: "It answers from the scan, with the reasons.",
    request: phrase<[t: string]>(["t"], "Lena wants {{t}}. Masked, 30 days."),
    requestAnswer: "Approved",
    requestNote: "With an end date, in your name, on the record.",
    requestHeld: "Your call",
    requestHeldNote: "It suggests: approve. You click.",
    clear: phrase<[t: string]>(["t"], "Tom wants {{t}} in clear. No reason."),
    clearAnswer: "Your call",
    clearNote: "You told it to leave these to you.",
    scan: "The night scan failed. Wrong port.",
    scanAnswer: "Repaired",
    scanNote: "Port corrected, connection tested, scan running.",
    scanHeldNote: "It found the wrong port. You correct it.",
  },
  facts: [
    {
      title: "Your rights, never more",
      say: "Take a role away from a person, and their AI loses it too.",
    },
    {
      title: "Everything on record",
      say: "Which AI read which table, for whom and when.",
    },
    {
      title: "Your choice of model",
      say: "Claude, Gemini, OpenAI, or a model you host yourself.",
    },
  ],
  link: "How agents approve by exception",
} as const;

const cases = {
  title: "Three problems you may know.",
  label: "Choose a problem",
  sceneLabel:
    "Objects on a conveyor belt: a support case whose card and phone number are covered by black slabs, two customer records that turn out to be the same person, and a drawer of files in which a lamp finds the copies.",
  items: [
    {
      name: "Card numbers in support cases",
      say: "People type anything into Salesforce. Classifyre finds the numbers inside the sentence and covers only those, so the text stays useful.",
      link: "Salesforce data governance",
      href: "/salesforce-data-governance",
    },
    {
      name: "One customer in two CRMs",
      say: "Equal addresses turn into equal codes. Your analysts can match Salesforce with HubSpot and never read an email address.",
      link: "CRM data governance",
      href: "/crm-data-governance",
    },
    {
      name: "A customer list got out",
      say: "Classifyre finds the other copies of it across your systems. You collect them in one case and see who had read the table.",
      link: "Data leak response",
      href: "/use-cases/incident-response",
    },
  ],
  scene: {
    note: [
      "Hi, my card",
      "[4111 1111 1111 1111]",
      "was charged twice.",
      "Call [+31 20 555 0142]",
    ],
    crms: ["Salesforce", "HubSpot"],
    emails: ["emma@example.com", "Emma@Example.com"],
    same: "Same person",
    files: [
      { name: "Contracts", copy: false },
      { name: "Customers", copy: true },
      { name: "Photos", copy: false },
      { name: "Customers 2", copy: true },
      { name: "Menu", copy: false },
      { name: "Cust. backup", copy: true },
    ],
  },
  compare: "Already looking at another tool?",
  tools: [
    { name: "Microsoft Purview", href: "/microsoft-purview-alternative" },
    { name: "DataHub, OpenMetadata", href: "/datahub-openmetadata-comparison" },
    { name: "Unity Catalog", href: "/unity-catalog-alternative" },
    { name: "Immuta", href: "/immuta-alternative" },
    { name: "Delta Sharing", href: "/delta-sharing-alternative" },
  ],
} as const;

export const en = { layer, chain, agents, cases } as const;

type Widen<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends (...args: infer A) => infer R
      ? (...args: A) => Widen<R>
      : T extends readonly (infer U)[]
        ? readonly Widen<U>[]
        : T extends object
          ? { [K in keyof T]: Widen<T[K]> }
          : T;

export type HomeCopy = Widen<typeof en>;

export const getHome = localized<HomeCopy>(en, { de, es, it, fr, sv, pl });
