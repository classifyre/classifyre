/**
 * Every post writes its own, richer BlogPosting through `<ArticleJsonLd>`.
 * Docusaurus's version would describe the same post a second time, with a
 * different author and no modified date. `scripts/site/check.mjs` fails the
 * build for a post without exactly one BlogPosting.
 */
export default function BlogPostStructuredData() {
  return null;
}
