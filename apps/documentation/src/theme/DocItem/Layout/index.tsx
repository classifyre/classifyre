import * as React from "react";
import Head from "@docusaurus/Head";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import { useDoc } from "@docusaurus/plugin-content-docs/client";
import Layout from "@theme-original/DocItem/Layout";
import type LayoutType from "@theme/DocItem/Layout";
import type { WrapperProps } from "@docusaurus/types";

import {
  generateTechArticleSchema,
  safeJsonLdStringify,
} from "@site/src/lib/seo";

// The BreadcrumbList comes from Docusaurus (DocBreadcrumbs/StructuredData),
// built from the sidebar, so it only names pages that exist.

type Props = WrapperProps<typeof LayoutType>;

export default function DocItemLayoutWrapper(props: Props) {
  const { metadata } = useDoc();
  const { siteConfig } = useDocusaurusContext();

  const origin = siteConfig.url.replace(/\/$/, "");
  const basePath = siteConfig.baseUrl.replace(/\/$/, "");
  const siteUrl = `${origin}${basePath}`;
  const pageUrl = `${origin}${metadata.permalink}`;
  const isHome =
    metadata.slug === "/" || metadata.permalink === siteConfig.baseUrl;

  const techArticle = generateTechArticleSchema({
    siteUrl,
    pageUrl,
    title: metadata.title,
    description: metadata.description,
    dateModified: metadata.lastUpdatedAt
      ? new Date(metadata.lastUpdatedAt).toISOString()
      : undefined,
  });

  return (
    <>
      <Head>
        <script type="application/ld+json">
          {safeJsonLdStringify(techArticle)}
        </script>
      </Head>
      <Layout {...props}>{props.children}</Layout>
      {/* The home page's title already names the site; skip the " | Classifyre Docs" suffix. */}
      {isHome ? (
        <Head>
          <title>{metadata.title}</title>
          <meta property="og:title" content={metadata.title} />
        </Head>
      ) : null}
    </>
  );
}
