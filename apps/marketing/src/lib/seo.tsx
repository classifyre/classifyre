import { getSite } from "@site/src/content/site";
import { LOCALE_INFO, pagePath, type Locale } from "@site/src/lib/locale";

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
  locale: Locale = "en",
): SiteLikeSchema {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${siteUrl}/#website`,
    name: "Classifyre",
    description: getSite(locale).schema.siteLong,
    url: siteUrl,
    inLanguage: LOCALE_INFO[locale].tag,
  };
}

export function generateOrganizationSchema(
  siteUrl: string,
  locale: Locale = "en",
): SiteLikeSchema {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${siteUrl}/#organization`,
    name: "Classifyre",
    url: siteUrl,
    description: getSite(locale).schema.organization,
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
  locale: Locale = "en",
): SiteLikeSchema {
  return {
    "@context": "https://schema.org",
    "@type": "Blog",
    "@id": `${siteUrl}/#blog`,
    name: "Classifyre Journal",
    description: getSite(locale).schema.blog,
    url: siteUrl,
    inLanguage: LOCALE_INFO[locale].tag,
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
  locale: Locale = "en",
): SiteLikeSchema {
  const words = getSite(locale).schema;
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": `${siteUrl}/#software`,
    name: words.softwareName,
    applicationCategory: "BusinessApplication",
    applicationSubCategory: words.softwareCategory,
    operatingSystem: "Docker, Linux, macOS, Windows, Kubernetes, OpenShift",
    url: `${siteUrl}${pagePath(locale, "/")}`,
    inLanguage: locale,
    license: "https://www.apache.org/licenses/LICENSE-2.0",
    isAccessibleForFree: true,
    downloadUrl: "https://hub.docker.com/r/classifyre/all-in-one",
    codeRepository: "https://github.com/classifyre/classifyre",
    description: words.software,
    featureList: words.features,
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
  locale?: Locale;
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
    inLanguage: locale,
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
  locale: Locale = "en",
): SiteLikeSchema {
  return {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    "@id": `${siteUrl}${path}#about`,
    url: `${siteUrl}${path}`,
    name: getSite(locale).schema.about,
    inLanguage: locale,
    mainEntity: { "@type": "Organization", "@id": `${siteUrl}/#organization` },
  };
}

/** ContactPage structured data for the Support & Tailoring page. */
export function generateContactPageSchema(
  siteUrl: string,
  path: string,
  locale: Locale = "en",
): SiteLikeSchema {
  return {
    "@context": "https://schema.org",
    "@type": "ContactPage",
    "@id": `${siteUrl}${path}#contact`,
    url: `${siteUrl}${path}`,
    name: getSite(locale).schema.contact,
    inLanguage: locale,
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
