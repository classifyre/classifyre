import { getSite } from "@site/src/content/site";
import { siteLocale } from "@site/src/lib/locale";
import * as React from "react";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import Layout from "@theme/Layout";
import SearchMetadata from "@theme/SearchMetadata";
import BlogListPageStructuredData from "@theme/BlogListPage/StructuredData";
import type { Props } from "@theme/BlogListPage";

import { ArticlesPage } from "@site/src/components/blog/articles-page";
import { CasesPage } from "@site/src/components/blog/cases-page";
import type { BlogPostSummary } from "@site/src/lib/posts";

/**
 * Custom editorial list views:
 * - `/blog/cases/` & `/de/blog/cases/`: the live workspaces with topic filters,
 *   then the case files whose workspaces are offline.
 * - `/blog/articles/` & `/de/blog/articles/`: the newest one large, then a grid.
 *
 * Preserves Docusaurus SEO metadata, JSON-LD structured data, and search tags.
 */
export default function BlogListPage(props: Props) {
  const { metadata, items } = props;
  const { i18n } = useDocusaurusContext();
  const locale = siteLocale(i18n.currentLocale);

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
    const { title: pageTitle, description: pageDescription } =
      getSite(locale).pages.cases;

    return (
      <>
        <SearchMetadata tag="blog_posts_list" />
        <BlogListPageStructuredData {...props} />
        <Layout
          title={pageTitle}
          description={pageDescription}
          wrapperClassName="blog-wrapper blog-list-page"
        >
          <CasesPage posts={posts} locale={locale} />
        </Layout>
      </>
    );
  }

  return (
    <>
      <SearchMetadata tag="blog_posts_list" />
      <BlogListPageStructuredData {...props} />
      <Layout
        title={metadata.blogTitle}
        description={metadata.blogDescription}
        wrapperClassName="blog-wrapper blog-list-page"
      >
        <ArticlesPage
          description={metadata.blogDescription}
          posts={posts}
          locale={locale}
        />
      </Layout>
    </>
  );
}
