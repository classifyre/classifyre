export function safeJsonLdStringify(payload: unknown): string {
  return JSON.stringify(payload).replace(/</g, "\\u003c");
}

export function generateDocsSiteSchema(docsSiteUrl: string) {
  const clean = docsSiteUrl.replace(/\/$/, "");
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${clean}/#website`,
    name: "Classifyre Docs – Sovereign Data Governance Platform",
    description:
      "Documentation for Classifyre, the sovereign data governance platform: architecture notes, deployment patterns, and practical implementation guides.",
    url: `${clean}/`,
    inLanguage: "en-US",
  };
}

export function generateDocsCollectionSchema(docsSiteUrl: string) {
  const clean = docsSiteUrl.replace(/\/$/, "");
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${clean}/#collection`,
    name: "Classifyre Documentation",
    description:
      "Technical documentation for Classifyre, the sovereign data governance platform: sources, masking, access control, SQL/BI & MCP gateway, and deployment.",
    url: `${clean}/`,
    isPartOf: {
      "@type": "WebSite",
      "@id": `${clean}/#website`,
    },
  };
}

export function generateTechArticleSchema(params: {
  siteUrl: string;
  pageUrl: string;
  title: string;
  description?: string;
  dateModified?: string;
}) {
  const cleanSite = params.siteUrl.replace(/\/$/, "");
  return {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: params.title,
    ...(params.description ? { description: params.description } : {}),
    url: params.pageUrl,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": params.pageUrl,
    },
    ...(params.dateModified ? { dateModified: params.dateModified } : {}),
    author: {
      "@type": "Organization",
      name: "Classifyre",
      url: "https://www.classifyre.com/",
    },
    publisher: {
      "@type": "Organization",
      name: "Classifyre",
      url: "https://www.classifyre.com/",
    },
    isPartOf: {
      "@type": "WebSite",
      "@id": `${cleanSite}/#website`,
    },
    inLanguage: "en-US",
  };
}

export function generateBreadcrumbSchema(
  items: Array<{ name: string; url: string }>,
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}
