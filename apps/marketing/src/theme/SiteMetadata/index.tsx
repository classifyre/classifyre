import Head from "@docusaurus/Head";
import { useLocation } from "@docusaurus/router";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import SearchMetadata from "@theme/SearchMetadata";

import {
  stripLocalePrefix,
  withLocalePrefix,
  type Locale,
} from "@site/src/lib/locale";

const OG_LOCALE: Record<Locale, string> = { en: "en_US", de: "de_DE" };

type ThemeMetadata = {
  image?: string;
  metadata?: Record<string, string>[];
};

function withTrailingSlash(path: string): string {
  return path.endsWith("/") ? path : `${path}/`;
}

/**
 * Replaces Docusaurus's SiteMetadata, which builds the other language's URL by
 * swapping the locale prefix. Topic pages have translated slugs
 * (`/data-access-governance/` ↔ `/de/berechtigungskonzept-umsetzen/`), so the
 * stock hreflang links pointed at pages that do not exist. This is the only
 * place that writes hreflang.
 */
export default function SiteMetadata() {
  const { siteConfig, i18n } = useDocusaurusContext();
  const { pathname } = useLocation();
  const { image, metadata = [] } = siteConfig.themeConfig as ThemeMetadata;

  const origin = siteConfig.url.replace(/\/$/, "");
  const { locale, rest } = stripLocalePrefix(pathname);
  const urlFor = (target: Locale) =>
    `${origin}${withTrailingSlash(withLocalePrefix(target, rest))}`;
  const canonical = urlFor(locale);
  const imageUrl = image ? `${origin}/${image.replace(/^\//, "")}` : undefined;

  return (
    <>
      <Head>
        <meta name="twitter:card" content="summary_large_image" />
        <body />
      </Head>
      {imageUrl ? (
        <Head>
          <meta property="og:image" content={imageUrl} />
          <meta name="twitter:image" content={imageUrl} />
        </Head>
      ) : null}
      <Head>
        <meta property="og:url" content={canonical} />
        <link rel="canonical" href={canonical} />
        <link rel="alternate" href={urlFor("en")} hrefLang="en" />
        <link rel="alternate" href={urlFor("de")} hrefLang="de" />
        <link rel="alternate" href={urlFor("en")} hrefLang="x-default" />
        <meta property="og:locale" content={OG_LOCALE[locale]} />
        <meta
          property="og:locale:alternate"
          content={OG_LOCALE[locale === "de" ? "en" : "de"]}
        />
      </Head>
      <SearchMetadata tag="default" locale={i18n.currentLocale} />
      {/* A later <Head> overrides the defaults above. */}
      <Head>
        {metadata.map((entry, index) => (
          <meta key={index} {...entry} />
        ))}
      </Head>
    </>
  );
}
