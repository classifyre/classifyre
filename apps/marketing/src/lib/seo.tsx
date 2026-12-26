type SiteLikeSchema = {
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
        ? "Souveräne Data-Governance-Plattform für Ihre bestehenden Systeme. Sensible Daten klassifizieren, Zeilen- und Spaltenmaskierung nach Gruppen durchsetzen, Datenprodukte teilen und SQL, Power BI sowie Excel protokollieren."
        : "Sovereign data governance platform for the systems you already run. Classify sensitive data, enforce row and column masking by group, publish governed data products, and serve SQL, Power BI, and Excel with full audit logging.",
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
    // Where the project is built. Search and AI answer engines read this to
    // answer "who makes it / where are they", which the About page says in
    // prose — the two must not drift apart.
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

export function generateBlogSchema(
  siteUrl: string,
  locale: "en" | "de" = "en",
): SiteLikeSchema {
  return {
    "@context": "https://schema.org",
    "@type": "Blog",
    "@id": `${siteUrl}/#blog`,
    name: "Classifyre Journal",
    description:
      locale === "de"
        ? "Produkt-Updates, Engineering-Notizen, Deployment-Anleitungen und Detektor-Designs von Classifyre."
        : "Product updates, engineering notes, deployment guidance, and detector design write-ups from Classifyre.",
    url: siteUrl,
    inLanguage: locale === "de" ? "de-DE" : "en-US",
    publisher: {
      "@type": "Organization",
      "@id": `${siteUrl}/#organization`,
    },
  };
}

/**
 * The product, as structured data: free, Apache-2.0, running on the reader's
 * own infrastructure. The description and feature list tell the same story as
 * the page, in the same order: access by organisation first, then masking,
 * data products, tools, the read log; discovery is the first step of
 * masking, not the lead.
 */
export function generateSoftwareSchema(
  siteUrl: string,
  locale: "en" | "de" = "en",
): SiteLikeSchema {
  const de = locale === "de";
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": `${siteUrl}/#software`,
    name: de
      ? "Classifyre – Souveräne Data-Governance-Plattform"
      : "Classifyre – Sovereign Data Governance Platform",
    applicationCategory: "BusinessApplication",
    applicationSubCategory: de
      ? "Souveräne Data-Governance-Plattform"
      : "Sovereign Data Governance Platform",
    operatingSystem: "Docker, Linux, macOS, Windows, Kubernetes, OpenShift",
    url: de ? `${siteUrl}/de/` : `${siteUrl}/`,
    inLanguage: de ? "de" : "en",
    license: "https://www.apache.org/licenses/LICENSE-2.0",
    isAccessibleForFree: true,
    downloadUrl: "https://hub.docker.com/r/classifyre/all-in-one",
    codeRepository: "https://github.com/classifyre/classifyre",
    description: de
      ? "Souveräne Open-Source-Plattform für Data Governance und Data Products (Apache-2.0): Live-Abfragen und externe Tabellen aus dbt, Databricks oder Spark als versionierte Data Products mit Bitol ODPS v1.1 & ODCS v3.2 zur Laufzeit durchsetzen – für Power BI, Excel, SQL und KI-Agenten via MCP."
      : "Apache-2.0 open-source sovereign data governance and Data Products platform: enforces Bitol ODPS v1.1 Data Products and ODCS v3.2 Data Contracts at query time across 40+ sources, Live query and dbt/Databricks/Spark tables, Power BI, Excel, SQL, and AI agents over MCP.",
    featureList: de
      ? [
          "Integration mit bestehenden Systemen (40+ Datenbanken, Iceberg, Delta, Parquet, dbt/Databricks/Spark, Cloud-Speicher) und bestehendem IAM (Entra ID, Active Directory, Okta, OIDC/SAML)",
          "Flexible Detektoren: PII, Secrets, Spalten-Lineage und eigene Geschäftsregeln von Regex bis zu lokalen KI-Modellen und LLMs",
          "Gruppenbasierte Zugriffssteuerung mit befristeten Freigaben, Owner-Zustimmung und Zeilenfiltern",
          "Unabschwächbare Spaltenmaskierung (geschwärzt, letzte vier, gehasht, leer, ausgeblendet) und hart gesperrte Restricted-Felder über SQL und Lineage",
          "Live-Abfrage- und externe Data Products (dbt, Databricks, Spark) mit 5-Hop-Lineage, sich selbst prüfender Zertifizierung und unterbrechungsfreiem v2-Versioning",
          "Direkter SQL-, Power-BI-, Excel-, Tableau- und ODBC-Zugriff sowie MCP-Kontextverträge für KI-Agenten (Claude, ChatGPT, Copilot)",
          "Native Bitol ODPS v1.1.0 Data-Product-Manifeste und ODCS v3.2.0 Datenverträge sowie lückenloses SQL-Leseprotokoll",
          "100 % Open Source unter Apache-2.0 für Docker, Kubernetes und OpenShift",
        ]
      : [
          "Integrates with existing systems (40+ databases, Iceberg, Delta, Parquet, dbt/Databricks/Spark, cloud storage) and existing IAM (Entra ID, Active Directory, Okta, OIDC/SAML)",
          "Flexible detection: built-in PII and secret packs, column-level lineage, and custom business detectors from regex to local AI models and LLMs",
          "Group-based access control with time-bound owner sign-off, approve-by-exception agents, and row-level filtering",
          "Unbreakable strict-floor column masking (redacted, last four, hashed pseudonymisation, empty, hidden) and hard-blocked Restricted fields across SQL and lineage",
          "Unified Data Products storefront for live queries (up to 8 sources) and externally built dbt, Databricks, Spark, and Airflow tables with 5-hop lineage, self-suspending certification, and zero-downtime v2 versioning",
          "Governed Power BI, Excel, Tableau, psql, and ODBC access plus MCP context contracts for Claude, ChatGPT, and Copilot under signed-in user permissions",
          "Native Bitol ODPS v1.1.0 Data Product manifests and ODCS v3.2.0 Data Contracts enforced at runtime with full SQL table read audit logging",
          "100% open source under Apache-2.0 for Docker, Kubernetes, and OpenShift",
        ],
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "EUR",
      availability: "https://schema.org/InStock",
    },
    publisher: { "@type": "Organization", "@id": `${siteUrl}/#organization` },
  };
}

/** A list of things that each have a page of their own. */
export function generateItemListSchema(
  name: string,
  items: readonly { name: string; url: string }[],
) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      url: item.url,
    })),
  };
}

/** The steps a visitor sees on the page, in order, for search and AI. */
export function generateHowToSchema({
  name,
  url,
  steps,
}: {
  name: string;
  url: string;
  steps: readonly { name: string; title: string; say: string }[];
}) {
  return {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name,
    url,
    step: steps.map((step, index) => ({
      "@type": "HowToStep",
      position: index + 1,
      name: step.name,
      text: `${step.title} ${step.say}`,
    })),
  };
}

/** FAQPage structured data from a list of questions and answers. */
export function generateFaqSchema(
  items: readonly { q: string; a: string }[],
): SiteLikeSchema {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };
}

/** BreadcrumbList for a page one level below a locale's home. */
export function generateBreadcrumbSchema(
  siteUrl: string,
  trail: readonly { name: string; path: string }[],
): SiteLikeSchema {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: `${siteUrl}${crumb.path}`,
    })),
  };
}

/** TechArticle structured data for evergreen governance & comparison pages (SEO + AI search). */
export function generateTechArticleSchema({
  siteUrl,
  path,
  headline,
  description,
  locale = "en",
  keywords,
  dateModified = "2026-11-22",
}: {
  siteUrl: string;
  path: string;
  headline: string;
  description: string;
  locale?: "en" | "de";
  keywords?: readonly string[];
  dateModified?: string;
}): SiteLikeSchema {
  return {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    "@id": `${siteUrl}${path}#article`,
    headline,
    description,
    url: `${siteUrl}${path}`,
    inLanguage: locale === "de" ? "de" : "en",
    datePublished: "2026-11-01",
    dateModified,
    ...(keywords?.length ? { keywords: keywords.join(", ") } : {}),
    author: {
      "@type": "Organization",
      "@id": `${siteUrl}/#organization`,
      name: "Classifyre",
    },
    publisher: {
      "@type": "Organization",
      "@id": `${siteUrl}/#organization`,
      name: "Classifyre",
    },
    mainEntityOfPage: { "@type": "WebPage", "@id": `${siteUrl}${path}` },
  };
}

/** AboutPage structured data for the About Classifyre page. */
export function generateAboutPageSchema(
  siteUrl: string,
  path: string,
  locale: "en" | "de" = "en",
): SiteLikeSchema {
  return {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    "@id": `${siteUrl}${path}#about`,
    url: `${siteUrl}${path}`,
    name: locale === "de" ? "Über Classifyre" : "About Classifyre",
    inLanguage: locale === "de" ? "de" : "en",
    mainEntity: { "@type": "Organization", "@id": `${siteUrl}/#organization` },
  };
}

/** ContactPage structured data for the Support & Tailoring page. */
export function generateContactPageSchema(
  siteUrl: string,
  path: string,
  locale: "en" | "de" = "en",
): SiteLikeSchema {
  return {
    "@context": "https://schema.org",
    "@type": "ContactPage",
    "@id": `${siteUrl}${path}#contact`,
    url: `${siteUrl}${path}`,
    name:
      locale === "de"
        ? "Classifyre Support & individuelle Anpassung"
        : "Classifyre Support & Tailored Deployments",
    inLanguage: locale === "de" ? "de" : "en",
    mainEntity: {
      "@type": "Organization",
      "@id": `${siteUrl}/#organization`,
      email: "contact@classifyre.com",
    },
  };
}

/** The site's public origin, from the build environment. */
export function siteOrigin(): string {
  return normalizeSiteUrl(
    (typeof process !== "undefined" &&
      (process.env.MARKETING_SITE_URL ??
        process.env.NEXT_PUBLIC_BLOG_SITE_URL)) ||
      "https://www.classifyre.com",
  );
}

/** One `<script type="application/ld+json">` payload per schema. */
export function JsonLdScripts({ schemas }: { schemas: readonly unknown[] }) {
  return schemas.map((schema, index) => (
    <script
      key={index}
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJsonLdStringify(schema) }}
    />
  ));
}
