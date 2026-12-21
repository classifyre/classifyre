import * as React from "react";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import Layout from "@theme/Layout";
import SearchMetadata from "@theme/SearchMetadata";
import BlogListPageStructuredData from "@theme/BlogListPage/StructuredData";
import type { Props } from "@theme/BlogListPage";

import { BlogSectionPage } from "@site/src/components/blog-section-page";
import { ShowcaseCasesHub } from "@site/src/components/showcase-cases-hub";
import type { BlogPostSummary } from "@site/src/lib/posts";

/**
 * Custom editorial list views:
 * - `/blog/cases/` & `/de/blog/cases/`: the interactive Showcase Cases Hub
 *   (12 live workspaces on top with topic filters + 6 retired on-demand cases below).
 * - `/blog/articles/` & `/de/blog/articles/`: the editorial card grid.
 *
 * Preserves Docusaurus SEO metadata, JSON-LD structured data, and search tags.
 */
export default function BlogListPage(props: Props) {
  const { metadata, items } = props;
  const { i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";
  const de = locale === "de";

  const isCases = metadata.permalink.includes("/blog/cases");
  const section: "articles" | "cases" = isCases ? "cases" : "articles";

  const posts: BlogPostSummary[] = items.map(({ content: BlogPostContent }) => {
    const fm = BlogPostContent.frontMatter as Record<string, unknown>;
    const meta = BlogPostContent.metadata;
    const rawTags = Array.isArray(meta.tags)
      ? meta.tags.map((tag) => tag.label)
      : [];
    const rawCategories = Array.isArray(fm.categories)
      ? fm.categories.map((cat) => String(cat))
      : [];

    const toStringArray = (val: unknown): string[] | undefined =>
      Array.isArray(val) ? val.map((v) => String(v)) : undefined;

    return {
      slug: meta.permalink.split("/").filter(Boolean).pop() ?? "",
      route: meta.permalink,
      section,
      title: meta.title,
      description:
        meta.description ||
        (typeof fm.description === "string" ? fm.description : ""),
      date: meta.date,
      image:
        typeof fm.image === "string"
          ? fm.image
          : typeof meta.frontMatter?.image === "string"
            ? meta.frontMatter.image
            : undefined,
      tags: rawTags,
      categories: rawCategories,
      showcaseSlug:
        typeof fm.showcaseSlug === "string" ? fm.showcaseSlug : undefined,
      showcaseCategories: toStringArray(fm.showcaseCategories),
      showcaseQuestion:
        typeof fm.showcaseQuestion === "string"
          ? fm.showcaseQuestion
          : undefined,
      showcaseAudience:
        typeof fm.showcaseAudience === "string"
          ? fm.showcaseAudience
          : undefined,
      showcaseSystems: toStringArray(fm.showcaseSystems),
      showcaseAngle:
        typeof fm.showcaseAngle === "string" ? fm.showcaseAngle : undefined,
      showcaseOrder:
        typeof fm.showcaseOrder === "number" ? fm.showcaseOrder : undefined,
      showcaseLive:
        typeof fm.showcaseLive === "boolean" ? fm.showcaseLive : undefined,
    };
  });

  if (isCases) {
    const pageTitle = de
      ? "Live-Showcase & Fallakten – 12 Governance-Workspaces"
      : "Live Showcase & Case Files – 12 Governance Workspaces";
    const pageDescription = de
      ? "Zwölf live prüfbare Data-Governance-Workspaces auf showcase.classifyre.com (Salesforce, Konzernreporting, Partner-Sharing, KI & MCP, DSGVO, NIS2, Lakehouses, 40+ Dateiformate, Datenprodukte) sowie frühere Fallakten auf Anfrage."
      : "Twelve live, read-only data governance workspaces on showcase.classifyre.com (Salesforce, group reporting, partner sharing, AI & MCP, GDPR, NIS2, lakehouses, 40+ file types, data products), plus archived case files on request.";

    return (
      <>
        <SearchMetadata tag="blog_posts_list" />
        <BlogListPageStructuredData {...props} />
        <Layout
          title={pageTitle}
          description={pageDescription}
          wrapperClassName="blog-wrapper blog-list-page"
        >
          <ShowcaseCasesHub posts={posts} locale={locale} />
        </Layout>
      </>
    );
  }

  const eyebrow = de ? "Artikel" : "Articles";

  return (
    <>
      <SearchMetadata tag="blog_posts_list" />
      <BlogListPageStructuredData {...props} />
      <Layout
        title={metadata.blogTitle}
        description={metadata.blogDescription}
        wrapperClassName="blog-wrapper blog-list-page"
      >
        <BlogSectionPage
          eyebrow={eyebrow}
          title={metadata.blogTitle}
          description={metadata.blogDescription}
          posts={posts}
          locale={locale}
        />
      </Layout>
    </>
  );
}
