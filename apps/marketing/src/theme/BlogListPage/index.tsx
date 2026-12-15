import * as React from "react";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import Layout from "@theme/Layout";
import SearchMetadata from "@theme/SearchMetadata";
import BlogListPageStructuredData from "@theme/BlogListPage/StructuredData";
import type { Props } from "@theme/BlogListPage";

import { BlogSectionPage } from "@site/src/components/blog-section-page";
import type { BlogPostSummary } from "@site/src/lib/posts";

/**
 * Custom editorial card-grid list view for `/blog/articles/` and `/blog/cases/`
 * (EN & DE), preserving Docusaurus SEO metadata, JSON-LD structured data, and
 * search indexing tags.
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
    };
  });

  const eyebrow = isCases
    ? de
      ? "Fallakten"
      : "Case files"
    : de
      ? "Artikel"
      : "Articles";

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
