import { localized } from "./localized";
import de from "./texts/de/pillars.json";
import es from "./texts/es/pillars.json";
import it from "./texts/it/pillars.json";
import fr from "./texts/fr/pillars.json";
import sv from "./texts/sv/pillars.json";
import pl from "./texts/pl/pillars.json";
import { docs } from "../lib/site";

/** The six capabilities on the About page. */
export const en = {
  marker: "What Classifyre does",
  title: "End-to-end data governance on your own infrastructure",
  lede: "Six connected capabilities that integrate with the systems and tools you already operate.",
  pillars: [
    {
      marker: "01 · Connect & detect",
      title: "40+ sources and flexible detectors",
      body: "Connect databases, Iceberg, Delta, Parquet, object storage, and collaboration platforms — or plug in custom sources. Detect personal data, secrets, and business-specific signals with regex, Python rules, local CPU AI extraction models, or private LLMs.",
      href: docs.detectors,
      hrefLabel: "Explore detectors",
    },
    {
      marker: "02 · Group access",
      title: "Permissions driven by your directory",
      body: "Integrate Entra ID, Active Directory, Okta, or any OIDC/SAML directory. Grants apply to groups with optional expiration dates, owner-approved access requests, and row-level filters per department or region.",
      href: docs.whoMayQuery,
      hrefLabel: "How access control works",
    },
    {
      marker: "03 · Multi-level masking",
      title: "Column and row protection per group",
      body: "Mask sensitive columns as redacted, last-four, deterministic hashed pseudonymisation, empty, or hidden, and hard-block Restricted fields — enforced inside the query engine on both source tables and Data Products. Admins do not get unmasked values by default.",
      href: docs.masking,
      hrefLabel: "How masking works",
    },
    {
      marker: "04 · SQL, BI & MCP access",
      title: "Power BI, Excel, Tableau, ODBC & AI agents",
      body: "Expose governed tables and Data Products over a PostgreSQL-compatible TLS endpoint with personal, expiring connections — plus MCP context contracts for Claude, ChatGPT, and Copilot without shared passwords.",
      href: docs.sqlConnections,
      hrefLabel: "SQL & BI connections",
    },
    {
      marker: "05 · Governed Data Products",
      title: "Data Products and what their numbers mean",
      body: "Build Data Products with a live query, a Python workflow, Spark, or a table dbt or Databricks already builds, with owner approval, masks that stay on, and versions side by side. Define metrics and business objects once, and take everything along as ODPS, ODCS and Apache Ossie files.",
      href: "/data-products/",
      hrefLabel: "Explore Data Products",
    },
    {
      marker: "06 · Trust, audit & contracts",
      title: "Self-policing Certification & open contracts",
      body: "Every table read with SQL, export, permission change, and owner approval is logged with user and tool. Named owners, scheduled quality checks, self-suspending Certified badges, and Bitol ODCS v3.2 + ODPS v1.1 contracts keep audits straightforward.",
      href: docs.governance,
      hrefLabel: "Governance & audit",
    },
  ],
};

export const getPillars = localized(en, { de, es, it, fr, sv, pl });
