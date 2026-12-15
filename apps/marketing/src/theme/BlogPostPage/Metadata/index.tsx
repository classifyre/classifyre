import Head from "@docusaurus/Head";
import { useBlogPost } from "@docusaurus/plugin-content-blog/client";
import Original from "@theme-original/BlogPostPage/Metadata";

/** Optional `social:` front matter: what a shared link shows, when it should differ from the page. */
type Social = {
  description?: string;
  twitterTitle?: string;
  twitterDescription?: string;
  /** Topics as words ("dynamic data masking"), not as tag slugs. */
  tags?: string[];
};

/**
 * Docusaurus writes all tags into one comma-joined `article:tag` and the
 * author as a URL. Open Graph wants one `article:tag` per topic and accepts
 * the author by name. A post's `social:` front matter sets the shared-link
 * text. These tags replace Docusaurus's (a later <Head> wins).
 * `article:modified_time` and `article:section` come from <ArticleJsonLd>.
 */
export default function BlogPostPageMetadata() {
  const { metadata, frontMatter } = useBlogPost();
  const social = ((frontMatter as { social?: Social }).social ?? {}) as Social;
  const authors = metadata.authors.flatMap((author) =>
    author.name ? [author.name] : [],
  );
  const topics = social.tags ?? metadata.tags.map((tag) => tag.label);

  return (
    <>
      <Original />
      <Head>
        {social.description ? (
          <meta property="og:description" content={social.description} />
        ) : null}
        {social.twitterTitle ? (
          <meta name="twitter:title" content={social.twitterTitle} />
        ) : null}
        {(social.twitterDescription ?? social.description) ? (
          <meta
            name="twitter:description"
            content={social.twitterDescription ?? social.description}
          />
        ) : null}
        {authors.map((name) => (
          <meta key={name} property="article:author" content={name} />
        ))}
        {topics.map((topic) => (
          <meta key={topic} property="article:tag" content={topic} />
        ))}
      </Head>
    </>
  );
}
