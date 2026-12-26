import { localized, phrase } from "./localized";
import de from "./texts/de/demos.json";
import es from "./texts/es/demos.json";
import it from "./texts/it/demos.json";
import fr from "./texts/fr/demos.json";
import sv from "./texts/sv/demos.json";
import pl from "./texts/pl/demos.json";

/** The words of the played-out product scenes (`components/demos`). */
export const en = {
  accessDemo: {
    title: "crm.customers · Governance · Access",
    directory: "Groups from Entra ID · synced at sign-in",
    head: {
      group: "Group",
      grant: "Grant on this table",
      sees: "What they see",
    },
    rows: [
      {
        group: "Amsterdam team",
        people: "12 people",
        grant: "Data reader · rows: city = Amsterdam",
        rows: "1,140 of 4,215 rows",
        columns: "masked",
      },
      {
        group: "Brussels team",
        people: "9 people",
        grant: "Data reader · rows: city = Brussels",
        rows: "980 of 4,215 rows",
        columns: "masked",
      },
      {
        group: "Finance controlling",
        people: "4 people",
        grant: "Data reader, unmasked · until 30 June",
        rows: "4,215 of 4,215 rows",
        columns: "clear",
        clear: true,
      },
      {
        group: "Workspace admins",
        people: "2 people",
        grant: "Data reader · rows: all",
        rows: "4,215 of 4,215 rows",
        columns: "masked",
      },
    ],
    save: "Save access",
    saved: "Saved",
    log: "09:02 · Alex Morgan (owner) granted Finance controlling clear reading until 30 June",
  },
  agentsDemo: {
    governed: "Governed Data Products",
    frameTitle: "Settings · Automated Agents · Live workspace rules",
    tabs: {
      access: {
        num: "01",
        label: "Auto-approve vs. escalate",
        event: "access_request.created",
      },
      reuse: {
        num: "02",
        label: "Reuse before create",
        event: "data_product.proposed",
      },
      quality: {
        num: "03",
        label: "Quality & source triage",
        event: "governance.quality_failing · scan.failed",
      },
    },
    access: {
      ruleStrip:
        "Agents: Access Request & Data Product Consent Reviewer · Scope: Everything I govern · Owner: Clara Bauer",
      safe: {
        badge: "AUTO-APPROVED · 30 DAYS",
        requester: "Lukas Weber · /bi-analysts",
        request: "data-reader (masked) on shop.public.customers",
        reason:
          "“Monthly regional cohort retention dashboard for Q4 board pack; masked PII is fine.”",
        checks: [
          "email → personal · hashed in DuckDB",
          "name → restricted · hidden from analysts",
          "duration 30d ≤ 90d policy ceiling",
        ],
        sqlHead: "Live SQL result as Lukas (engine-enforced):",
        sqlRows: [
          ["1", "e8c91a4f7b02c11d", "DE", "— hidden"],
          ["2", "3f74b29e0a61d8e5", "DE", "— hidden"],
        ],
        sqlCols: ["id", "email (hashed)", "country", "name"],
        provenance:
          "Channel: Agent · Clara Bauer · via Access Request Reviewer",
      },
      risky: {
        badge: "ESCALATED TO HUMAN OWNER",
        requester: "Nina Keller · /finance",
        request: "data-reader-unmasked · 180 days on shop.public.customers",
        reason:
          "“Need full raw customer records for an ad-hoc spreadsheet export.”",
        checks: [
          "Unmasked PII requested (> 90 days)",
          "Table holds Restricted column (name)",
          "No compliance justification provided",
        ],
        reviewTitle: "Dashboard → Waiting on you · HIGH",
        reviewBody:
          "Held PENDING. Recommend denying or asking Nina for a masked 30-day request instead.",
        actions: ["Approve", "Deny", "Dismiss"],
      },
    },
    reuse: {
      ruleStrip: "Agent: Data Product Proposal Triage · Search before create",
      incomingLabel: "PROPOSED DATA PRODUCT",
      incomingTitle: "EU Customer Directory & Country Breakdown for BI",
      incomingMeta: "Proposed by Lukas Weber · No team yet",
      incomingCols: ["shop.public.customers.id", "email (masked)", "country"],
      scanLabel: "SEARCH BEFORE CREATE · list_data_products()",
      matchBadge: "CERTIFIED MATCH FOUND",
      matchName: "products.customers_eu.metrics",
      matchMeta:
        "Zero-copy live SQL view · Inherited floor: email hashed · name excluded",
      matchAudience: "Already shared with /bi-analysts (data-reader)",
      outcomeTitle: "Duplicate prevented: reuse recommended",
      outcomeBody:
        "Instead of creating a 6th copy of customers, the agent puts a note on the team’s dashboard that products.customers_eu.metrics already covers the proposal.",
      auditStrip:
        "Channel: Agent · flag_for_human_review · 0 duplicate tables created",
    },
    quality: {
      ruleStrip:
        "Agents: Data Quality Watchdog + Failed Scan Auto-Fixer · 0 writes to source DBs",
      odcsLabel: "ODCS QUALITY BREACH · 1-QUERY CHECK",
      odcsTitle: "Country code must be AT (eu_country_only_at)",
      odcsStat: "4,389 invalid rows · threshold 0 · severity HIGH",
      lineageLabel: "DOWNSTREAM IMPACT · list_data_product_uses()",
      impacted: "products.customers_eu.metrics",
      impactedNote:
        "Reads shop.public.customers unfiltered · flagged degraded in review brief",
      reviewLabel: "Dashboard → Waiting on you · Reversible recommendation",
      reviewBody:
        "Upstream scan succeeded cleanly — data content drift, not pipeline outage. Review country contract or block the Data Product input. Zero source tables modified.",
      scanLabel: "FAILED SCAN AUTO-FIXER · scan.failed",
      scanSteps: [
        "1. Read run logs: Lab · Broken ERP timed out on port 5439",
        "2. Updated Classifyre source config: port 5439 → 5432",
        "3. test_source_connection: PASS → queued recovery scan",
      ],
      boundaryBadge: "HARD BOUNDARY · NEVER WRITES BACK TO SOURCE DATABASES",
    },
  },
  biDemo: {
    tableHead: ["Email", "IBAN", "Total"],
    title: "Data Product Gateway · Power BI & MCP AI",
    fields: [
      ["Name", "Power BI · Revenue"],
      ["Product", "products.customer_revenue.main"],
      ["Expires", "in 90 days"],
    ],
    create: "Create connection",
    created: "Created",
    string:
      "Server=sql.example.com:5432;Database=revenue;User=lena_power_bi;SSL=verify-full",
    report: "Customer Revenue v1.0.0 · Certified · Lena (EU BI · masked)",
    mcpLabel: "Claude / ChatGPT · MCP",
    mcpStatus: "Healthy · Certified · Context contract attached · same masks",
    log: "09:14 · Lena read products.customer_revenue.main via Power BI & MCP",
  },
  crmDemo: {
    title: "Query data · live Salesforce",
    run: "Run",
    readers: [
      {
        who: "Nora · revenue operations",
        sees: "Every region · personal data masked",
      },
      { who: "Caleb · account executive", sees: "West only · in clear" },
    ],
    head: ["Company", "Email", "Phone", "Region"],
    log: "Recorded · Nora and Caleb read contact and account · SQL",
  },
  discoverDemo: {
    what: ["IBAN", "AWS access key", "National ID", "Email"],
    why: [
      "Valid checksum in 4,211 of 4,215 rows",
      "Key and secret on the same page",
      "Check digit valid, column named national_id",
      "Addresses in free text, 312 tickets",
    ],
    title: "Scan · 3 sources",
    scanning: "Scanning",
    done: "Scanned",
    findings: "Findings, ranked",
    classified:
      "crm.customers.iban classified as Personal · masked from the next query",
  },
  governDemo: {
    title: "crm.customers · Governance",
    status: {
      ungoverned: "Ungoverned",
      draft: "Draft",
      certified: "Certified",
    },
    done: phrase<[n: number]>(["n"], "{{n}} of 5 done"),
    ownership: "Ownership",
    assign: "Assign",
    nobody: "Nobody yet.",
    roles: [
      { role: "Owner", who: "Finance", query: "Fin" },
      { role: "Steward", who: "Data office", query: "Data" },
      { role: "Custodian", who: "IT platform", query: "IT" },
    ],
    group: "Group",
    columns: "Columns",
    columnHeads: ["Column", "Classification", "Access"],
    columnRows: [
      {
        name: "iban",
        cls: "Personal data",
        from: "Follow the classification",
        to: "Masked · shown as last four",
      },
      {
        name: "email",
        cls: "Personal data",
        from: "Follow the classification",
        to: "Masked · shown as hashed",
      },
      {
        name: "api_token",
        cls: "Secret",
        from: "Follow the classification",
        to: "Hidden",
      },
    ],
    reviewed: "Reviewed",
    quality: "Quality",
    addRule: "Add rule",
    rule: "Check a column · iban · Invalid values ≤ 0.5 %",
    runNow: "Run now",
    result: "0.1 % invalid · passed",
    rules: [
      { rule: "email · Missing values = 0", ok: true },
      { rule: "Row count ≥ 4,000 (4,215 rows)", ok: true },
    ],
    certify: "Certify",
    usage: "Usage · last 30 days",
    usageStats: [
      ["Reads", "1,284"],
      ["Exports", "37"],
      ["Readers", "14"],
    ],
    through: "Through: SQL connections, the app, MCP",
    export: "Export ODPS + ODCS",
    yaml: [
      "apiVersion: v1.1.0",
      "kind: DataProduct",
      "status: active",
      "outputPorts:",
      "  - name: main",
      "    contractId: odcs-v3.2.0",
      "# Linked ODCS v3.2.0 contract:",
      "apiVersion: v3.2.0",
      "kind: DataContract",
      "schema:",
      "  - name: customer_revenue",
      "    quality:",
      "      - metric: invalidValues",
      "        mustBeLessThan: 0.5",
    ],
  },
  queryDemo: {
    title: "Query data",
    run: "Run",
    running: "Running on 2 sources",
    rows: "3 rows · 2 sources joined · email hashed",
  },
  shareDemo: {
    title: "Data Products · Live SQL & External Tables",
    tabs: {
      liveSql: "Live SQL · Visual Canvas",
      external: "Built Elsewhere · dbt / Databricks",
    },
    columnsOnly: "locked · columns only",
    joinBadge: "INNER",
    joinAria:
      "Inner join from crm.public.customers.id to lake.sales.orders.customer_id",
    maskedTag: "hashed",
    restrictedTag: "restricted · blocked",
    filterTag: "= 'paid'",
    sqlTape: "Live SQL · generated from canvas",
    routed: "Owner sign-off · 90d expiry",
    audience: "Audience · Regional sales",
    floor:
      "Strict floor: c.email hashed · national_id hard-blocked across SQL & lineage",
    delivered: "Certified · v1.0.0",
    standards: "ODPS v1.1 · ODCS v3.2",
    ext: {
      sourceLabel: "External Gold table · dbt / Databricks",
      sourceTable: "dbt_gold.customer_orders",
      repoPath: "models/marts/customer_orders.sql",
      lineageBadge: "5-hop Column lineage verified",
      lineageTrace: "Traced to crm.public.customers → inherits masks & blocks",
      explicitRule: "Explicit columns only (no SELECT *)",
      cols: [
        { name: "order_id", type: "bigint", checked: true },
        {
          name: "customer_email",
          type: "text",
          checked: true,
          badge: "hashed · inherited",
          kind: "masked" as const,
        },
        { name: "region", type: "text", checked: true },
        { name: "order_total_eur", type: "numeric", checked: true },
        {
          name: "national_id",
          type: "text",
          checked: false,
          badge: "restricted in crm.customers",
          kind: "restricted" as const,
        },
      ],
      consent: "Table owner approved · 180d expiry",
      drift: "Hourly schema drift check active",
      stamp: "Built elsewhere · v1.0.0",
    },
  },
  trustDemo: {
    titleCert: "Self-Policing Health & Certification",
    titleVer: "Zero-Downtime Versioning & Blast-Radius",
    tabs: {
      certification: "Self-Policing Certification",
      versioning: "Zero-Downtime v2 Rollout",
    },
    product: "products.commerce.customer_orders",
    cert: {
      upstream: "Upstream input · erp.public.orders",
      stages: [
        {
          step: "01 · Steady state",
          health: "HEALTHY",
          badge: "CERTIFIED",
          note: "Freshness & quality rules passing. Readers and MCP agents trust v1.0.0.",
        },
        {
          step: "02 · Upstream goes stale (> 24h)",
          health: "DEGRADED",
          badge: "CERTIFIED · SUSPENDED",
          note: "Upstream erp.public.orders missed freshness target. Badge suspends itself automatically.",
        },
        {
          step: "03 · Upstream recovers",
          health: "HEALTHY",
          badge: "CERTIFIED",
          note: "Next scan passes freshness check. Suspended badge auto-restores with zero ticket noise.",
        },
        {
          step: "04 · Breaking v2.0.0 promoted to Main",
          health: "HEALTHY",
          badge: "CERTIFIED · NEEDS REVIEW",
          note: "Schema contract changed on Main. Human steward must re-certify — never auto-restored.",
        },
      ],
    },
    ver: {
      blastTitle: "Who uses this · last 30 days",
      blastStats: [
        "14 Power BI readers",
        "2 downstream Data Products",
        "38 MCP AI reads",
      ],
      v1Addr: "products.commerce.customer_orders",
      v2Addr: "products.commerce.customer_orders_v2_0_0",
      v1Label: "v1.0.0",
      v2Label: "v2.0.0",
      mainBadge: "MAIN",
      availBadge: "AVAILABLE",
      sunsetTag: "Ends 2027-06-30 · use v2.0.0",
      zeroBroken: "0 broken Power BI dashboards during migration",
      promoteBtn: "Make it the main version",
      promotedBtn: "✓ v2.0.0 is now Main",
      step1: "1. Publish v2.0.0 side-by-side at _v2_0_0 — v1.0.0 stays Main",
      step2: "2. Downstream teams & MCP validate _v2_0_0 with real masks",
      step3: "3. Promote v2.0.0 to Main; keep v1.0.0 readable until sunset",
    },
  },
  player: { pause: "Pause", play: "Play", replay: "Replay" },
};

export const getDemos = localized(en, { de, es, it, fr, sv, pl });
