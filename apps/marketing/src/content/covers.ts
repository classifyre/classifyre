import { localized } from "./localized";
import de from "./texts/de/covers.json";
import es from "./texts/es/covers.json";
import it from "./texts/it/covers.json";
import fr from "./texts/fr/covers.json";
import sv from "./texts/sv/covers.json";
import pl from "./texts/pl/covers.json";

/** The words on the covers of the showcase posts (`scripts/covers`). */
export const en = {
  "crm-revenue-governance": {
    title: ["Renewals", "at risk"],
    days: "90 DAYS",
  },
  "approve-by-exception": {
    title: ["Yes. Yes.", "Ask first."],
    orders: "Orders",
    deliveries: "Deliveries",
    accounts: "Bank accounts",
    until: "until 31 March",
    ask: "a person decides",
  },
  "multi-entity-reporting": {
    title: ["Three", "countries,", "one total"],
    countries: ["Austria", "Germany", "UK"],
  },
  "zero-copy-data-sharing": {
    title: ["Live", "rows,", "not files"],
    columns: ["Shipment", "Customer", "City"],
    notice: "Only your rows, until 31 March",
    ended: "Access ended",
  },
  "ai-agent-data-access": {
    title: ["What AI", "may read"],
    rows: [
      ["Ticket", "4711"],
      ["Customer", "Lena Vogt"],
      ["Email", "lena@vogt.eu"],
      ["IBAN", "AT61 1904 3002"],
      ["Problem", "Parcel lost"],
    ],
  },
  "mcp-for-every-team": {
    title: ["One", "socket", "for all"],
  },
  "sensitive-data-leak-triage": {
    title: ["Where", "did it", "spread?"],
    files: [
      "Customers",
      "Offer",
      "Copy 2",
      "Notes",
      "Plan",
      "Export",
      "Photos",
      "Old list",
      "Budget",
      "Menu",
      "Logo",
      "Minutes",
    ],
  },
  "dach-betriebsrat-dsgvo-bi": {
    title: ["HR reports.", "No names."],
    teams: ["Stores", "IT", "Office", "Sales"],
    salary: "Salary",
  },
  "dach-supplier-insolvency-nis2": {
    title: ["Who falls", "next?"],
    checked: "Checked",
  },
  "open-lakehouse-multi-source": {
    title: ["Every", "format,", "one rule"],
  },
  "file-formats": {
    title: ["40 file types.", "One scan."],
  },
  "data-products": {
    title: ["Data with", "a label"],
    product: "Orders",
    sides: [
      {
        title: "Contract",
        rows: [
          {
            key: "Owner",
            value: "Sales",
          },
          {
            key: "Version",
            value: "2.1",
          },
          {
            key: "Fresh",
            value: "daily",
          },
          {
            key: "Health",
            value: "good",
            mark: "ok",
          },
        ],
      },
      {
        title: "Inside",
        rows: [
          {
            key: "customer",
            value: "hashed",
          },
          {
            key: "email",
            value: "masked",
          },
          {
            key: "total",
            value: "clear",
          },
        ],
      },
      {
        title: "Access",
        rows: [
          {
            key: "Finance",
            value: "to June",
          },
          {
            key: "Support",
            value: "UK only",
          },
          {
            key: "AI",
            value: "masked",
          },
        ],
      },
      {
        title: "Ways in",
        rows: [
          {
            key: "Excel",
            value: "yes",
          },
          {
            key: "Power BI",
            value: "yes",
          },
          {
            key: "SQL",
            value: "yes",
          },
          {
            key: "MCP",
            value: "yes",
          },
        ],
      },
    ],
    checked: "Checked",
  },
};

export const getCovers = localized(en, { de, es, it, fr, sv, pl });
