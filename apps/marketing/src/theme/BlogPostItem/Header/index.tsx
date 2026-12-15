import Header from "@theme-original/BlogPostItem/Header";
import { useBlogPost } from "@docusaurus/plugin-content-blog/client";

/**
 * On full blog post / case study detail pages, every Classifyre MDX post renders
 * its own `<ArticleHero>` with display typography, metadata, and artwork — suppress
 * Docusaurus's duplicate header there while keeping it on list/tag views.
 */
export default function BlogPostItemHeaderWrapper() {
  const { isBlogPostPage } = useBlogPost();
  if (isBlogPostPage) {
    return null;
  }
  return <Header />;
}
