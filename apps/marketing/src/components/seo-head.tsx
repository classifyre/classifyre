import { pagePath, type Locale } from "@site/src/lib/locale";
import Head from "@docusaurus/Head";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { safeJsonLdStringify } from "@site/src/lib/seo";

/** Title, description and social card of a page. hreflang lives in `theme/SiteMetadata`. */
export function MarketingHead({
  title,
  description,
  path,
  locale,
  keywords,
  ogImagePath,
  ogTitle,
  ogDescription,
  schemas,
}: {
  title: string;
  description: string;
  /** The English path; the canonical address follows from the language. */
  path: string;
  locale: Locale;
  keywords?: readonly string[];
  ogImagePath?: string;
  ogTitle?: string;
  ogDescription?: string;
  schemas?: readonly unknown[];
}) {
  const { siteConfig } = useDocusaurusContext();
  const origin = siteConfig.url.replace(/\/$/, "");
  const canonicalUrl = `${origin}${pagePath(locale, path)}`;
  const socialTitle = ogTitle ?? title;
  const socialDesc = ogDescription ?? description;
  const absoluteOgImage = ogImagePath
    ? ogImagePath.startsWith("http")
      ? ogImagePath
      : `${origin}${ogImagePath}`
    : undefined;

  return (
    <Head>
      <title>{title}</title>
      <meta name="description" content={description} />
      {keywords && keywords.length > 0 ? (
        <meta name="keywords" content={keywords.join(", ")} />
      ) : null}
      <link rel="canonical" href={canonicalUrl} />
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content="Classifyre" />
      <meta property="og:title" content={socialTitle} />
      <meta property="og:description" content={socialDesc} />
      <meta property="og:url" content={canonicalUrl} />
      {/* One condition per tag: <Head> silently drops tags inside a fragment. */}
      {absoluteOgImage ? (
        <meta property="og:image" content={absoluteOgImage} />
      ) : null}
      {absoluteOgImage ? (
        <meta property="og:image:width" content="1200" />
      ) : null}
      {absoluteOgImage ? (
        <meta property="og:image:height" content="630" />
      ) : null}
      {absoluteOgImage ? (
        <meta property="og:image:alt" content={socialTitle} />
      ) : null}
      {absoluteOgImage ? (
        <meta name="twitter:image" content={absoluteOgImage} />
      ) : null}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={socialTitle} />
      <meta name="twitter:description" content={socialDesc} />
      {schemas?.map((schema, idx) => (
        <script key={idx} type="application/ld+json">
          {safeJsonLdStringify(schema)}
        </script>
      ))}
    </Head>
  );
}
