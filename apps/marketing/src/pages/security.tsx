import { getSite } from "@site/src/content/site";
import { siteLocale } from "@site/src/lib/locale";
import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { MarketingHead } from "@site/src/components/seo-head";
import { SecurityPage } from "@site/src/components/security";

export default function SecurityRoute() {
  const { i18n } = useDocusaurusContext();
  const locale = siteLocale(i18n.currentLocale);

  const { title, description } = getSite(locale).pages.security;

  return (
    <Layout>
      <MarketingHead
        title={title}
        description={description}
        path="/security/"
        locale={locale}
      />
      <SecurityPage locale={locale} />
    </Layout>
  );
}
