export type SiteLikeSchema = {
  "@context": "https://schema.org";
  "@type": string;
  [key: string]: unknown;
};

export function safeJsonLdStringify(payload: unknown): string {
  return JSON.stringify(payload).replace(/</g, "\\u003c");
}

export function normalizeSiteUrl(siteUrl: string): string {
  return siteUrl.replace(/\/$/, "");
}

export function generateBlogSiteSchema(
  siteUrl: string,
  locale: "en" | "de" = "en",
): SiteLikeSchema {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${siteUrl}/#website`,
    name: "Classifyre",
    description:
      locale === "de"
        ? "Souveräne Data-Governance- & Data-Products-Plattform (Apache-2.0): Live-Abfragen und Tabellen aus dbt, Databricks oder Spark als versionierte Data Products mit Bitol ODPS v1.1 & ODCS v3.2 durchsetzen – für Power BI, Excel, SQL und KI-Agenten via MCP."
        : "Sovereign data governance & Data Products platform (Apache-2.0): enforce Bitol ODPS v1.1 Data Products and ODCS v3.2 Data Contracts at query time across live queries and dbt/Databricks/Spark tables for Power BI, Excel, SQL, and MCP AI agents.",
    url: siteUrl,
    inLanguage: locale === "de" ? "de-DE" : "en-US",
  };
}

export function generateOrganizationSchema(
  siteUrl: string,
  locale: "en" | "de" = "en",
): SiteLikeSchema {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${siteUrl}/#organization`,
    name: "Classifyre",
    url: siteUrl,
    description:
      locale === "de"
        ? "Classifyre entwickelt eine souveräne Data-Governance-Plattform unter Apache-2.0. Entwickelt in Österreich nach europäischen Datenschutz- und Sicherheitsstandards, im Einsatz in Europa, Nordamerika und weltweit."
        : "Classifyre develops a sovereign data governance platform under Apache-2.0. Built in Austria to European privacy and security standards, deployed by organisations across Europe, North America, and worldwide.",
    foundingLocation: {
      "@type": "Place",
      address: {
        "@type": "PostalAddress",
        addressCountry: "AT",
      },
    },
    address: {
      "@type": "PostalAddress",
      addressCountry: "AT",
    },
    areaServed: ["EU", "US", "Worldwide"],
    sameAs: ["https://github.com/classifyre/classifyre"],
  };
}
