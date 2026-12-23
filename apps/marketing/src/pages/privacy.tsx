import type { ComponentType } from "react";
import { getSite } from "@site/src/content/site";
import { siteLocale, type Locale } from "@site/src/lib/locale";
import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { MarketingHead } from "@site/src/components/seo-head";
import PrivacyEn from "@site/src/views/en/privacy";
import PrivacyDe from "@site/src/views/de/privacy";

const VIEWS: Record<Locale, ComponentType> = { en: PrivacyEn, de: PrivacyDe };

export default function PrivacyRoute() {
  const { i18n } = useDocusaurusContext();
  const locale = siteLocale(i18n.currentLocale);

  const { title, description } = getSite(locale).pages.privacy;

  const View = VIEWS[locale];

  return (
    <Layout>
      <MarketingHead
        title={title}
        description={description}
        path="/privacy/"
        locale={locale}
      />
      <View />
    </Layout>
  );
}
