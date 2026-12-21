import type { Locale } from "@site/src/lib/locale";

export type ShowcaseCategoryId =
  | "CRM & Revenue"
  | "AI & Automation"
  | "Reporting & Sharing"
  | "Risk & Compliance"
  | "DACH & EU Compliance"
  | "Lakehouses & Sources"
  | "Data Products";

export type ShowcaseCategoryMeta = {
  id: ShowcaseCategoryId;
  label: Record<Locale, string>;
  description: Record<Locale, string>;
};

export const SHOWCASE_CATEGORIES: readonly ShowcaseCategoryMeta[] = [
  {
    id: "CRM & Revenue",
    label: {
      en: "CRM & Revenue",
      de: "CRM & Umsatz",
    },
    description: {
      en: "Join CRM, billing, and product usage data while customer contact details and deal terms stay protected.",
      de: "CRM-, Abrechnungs- und Nutzungsdaten verbinden, während Kundendaten und Deal-Konditionen geschützt bleiben.",
    },
  },
  {
    id: "AI & Automation",
    label: {
      en: "AI & Automation",
      de: "KI & Automatisierung",
    },
    description: {
      en: "Fewer routine access tickets, and company data that is safe for Claude, ChatGPT, and Copilot over MCP.",
      de: "Weniger Routine-Tickets beim Datenzugriff und Firmendaten, die für Claude, ChatGPT und Copilot über MCP sicher bleiben.",
    },
  },
  {
    id: "Reporting & Sharing",
    label: {
      en: "Reporting & Sharing",
      de: "Reporting & Datenaustausch",
    },
    description: {
      en: "One group report across countries without moving data, and live tables for partners instead of CSV exports.",
      de: "Ein Konzernbericht über Ländergrenzen ohne Datenkopien und Live-Tabellen für Partner statt CSV-Exporte.",
    },
  },
  {
    id: "Risk & Compliance",
    label: {
      en: "Risk & Compliance",
      de: "Risiko & Compliance",
    },
    description: {
      en: "Find personal data, leaked exports, and secrets across databases, wikis, and 40+ file types, then track them in cases.",
      de: "Personendaten, verstreute Exporte und Secrets in Datenbanken, Wikis und über 40 Dateiformaten finden und als Fall nachverfolgen.",
    },
  },
  {
    id: "DACH & EU Compliance",
    label: {
      en: "DACH & EU Compliance",
      de: "DACH & EU-Compliance",
    },
    description: {
      en: "Works council (Betriebsrat), DSGVO Art. 15 requests, NIS2 supply chain checks, and Austrian/German company registers.",
      de: "Betriebsrat, Auskunftsersuchen nach Art. 15 DSGVO, NIS2-Lieferkettenprüfung und Firmenbuch-Monitoring.",
    },
  },
  {
    id: "Lakehouses & Sources",
    label: {
      en: "Lakehouses & Sources",
      de: "Lakehouses & Quellen",
    },
    description: {
      en: "One catalog and one set of masking rules across Delta, Iceberg, DuckLake, PostgreSQL, S3, Azure, Databricks, and file shares.",
      de: "Ein Katalog und ein Regelwerk über Delta, Iceberg, DuckLake, PostgreSQL, S3, Azure, Databricks und Dateifreigaben.",
    },
  },
  {
    id: "Data Products",
    label: {
      en: "Data Products",
      de: "Datenprodukte",
    },
    description: {
      en: "Products with an owner, versions and consent: one SQL address for BI tools and AI agents, from live SQL to dbt marts.",
      de: "Produkte mit Eigentümer, Versionen und Zustimmung: eine SQL-Adresse für BI-Tools und KI-Agenten, von Live-SQL bis zu dbt-Marts.",
    },
  },
];

export function getCategoryLabel(id: string, locale: Locale): string {
  const match = SHOWCASE_CATEGORIES.find((c) => c.id === id);
  return match ? match.label[locale] : id;
}

export function getCategoryDescription(id: string, locale: Locale): string {
  const match = SHOWCASE_CATEGORIES.find((c) => c.id === id);
  return match ? match.description[locale] : "";
}
