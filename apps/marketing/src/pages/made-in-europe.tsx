import type { ComponentType } from "react";
import { getSite } from "@site/src/content/site";
import { siteLocale, type Locale } from "@site/src/lib/locale";
import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { MarketingHead } from "@site/src/components/seo-head";
import AboutEn from "@site/src/views/en/made-in-europe";
import AboutDe from "@site/src/views/de/made-in-europe";

const VIEWS: Record<Locale, ComponentType> = { en: AboutEn, de: AboutDe };

export default function MadeInEuropeRoute() {
  const { i18n } = useDocusaurusContext();
  const locale = siteLocale(i18n.currentLocale);

  const { title, description } = getSite(locale).pages.about;

  const View = VIEWS[locale];

  return (
    <Layout>
      <MarketingHead
        title={title}
        description={description}
        path="/made-in-europe/"
        locale={locale}
      />
      <View />
    </Layout>
  );
}
