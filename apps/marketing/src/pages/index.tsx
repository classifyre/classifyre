import { getSite } from "@site/src/content/site";
import { pagePath, siteLocale } from "@site/src/lib/locale";
import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { getHome } from "@site/src/content/home";
import { getLandingCopy } from "@site/src/content/landing";
import { LandingPage } from "@site/src/components/landing";
import { MarketingHead } from "@site/src/components/seo-head";
import { ogImage } from "@site/src/lib/og-image";
import {
  generateFaqSchema,
  generateHowToSchema,
  generateSoftwareSchema,
} from "@site/src/lib/seo";

export default function HomePage() {
  const { siteConfig, i18n } = useDocusaurusContext();
  const locale = siteLocale(i18n.currentLocale);
  const copy = getLandingCopy(locale);
  const origin = siteConfig.url.replace(/\/$/, "");

  const meta = getSite(locale).pages.home;
  const { title, description } = meta;
  const img = ogImage(locale, "home", title);

  return (
    <Layout>
      <MarketingHead
        title={title}
        description={description}
        path="/"
        locale={locale}
        keywords={meta.keywords}
        ogImagePath={img.url}
        schemas={[
          generateSoftwareSchema(origin, locale),
          generateHowToSchema({
            name: meta.howTo,
            url: `${origin}${pagePath(locale, "/")}#how-it-works`,
            steps: getHome(locale).chain.stations,
          }),
          generateFaqSchema(copy.faq.items),
        ]}
      />
      <LandingPage locale={locale} />
    </Layout>
  );
}
