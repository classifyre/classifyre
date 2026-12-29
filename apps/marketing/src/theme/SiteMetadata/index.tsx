import Head from "@docusaurus/Head";
import { useLocation } from "@docusaurus/router";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import SearchMetadata from "@theme/SearchMetadata";

import {
  DEFAULT_LOCALE,
  isTranslated,
  LOCALES,
  openGraphLocale,
  pagePath,
  stripLocalePrefix,
  type Locale,
} from "@site/src/lib/locale";

type ThemeMetadata = {
  image?: string;
  metadata?: Record<string, string>[];
};

/**
 * Replaces Docusaurus's SiteMetadata, which builds the URL of the other languages by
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
  const urlFor = (target: Locale) => `${origin}${pagePath(target, rest)}`;
  const canonical = urlFor(locale);
  const translations = isTranslated(rest) ? LOCALES : [];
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
        {translations.map((target) => (
          <link
            key={target}
            rel="alternate"
            href={urlFor(target)}
            hrefLang={target}
          />
        ))}
        {translations.length > 0 ? (
          <link
            rel="alternate"
            href={urlFor(DEFAULT_LOCALE)}
            hrefLang="x-default"
          />
        ) : null}
        <meta property="og:locale" content={openGraphLocale(locale)} />
        {translations
          .filter((target) => target !== locale)
          .map((target) => (
            <meta
              key={target}
              property="og:locale:alternate"
              content={openGraphLocale(target)}
            />
          ))}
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
