import { getSite } from "@site/src/content/site";
import { siteLocale } from "@site/src/lib/locale";
import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { MarketingHead } from "@site/src/components/seo-head";
import { SupportPage } from "@site/src/components/support";

export default function SupportRoute() {
  const { i18n } = useDocusaurusContext();
  const locale = siteLocale(i18n.currentLocale);

  const { title, description } = getSite(locale).pages.support;

  return (
    <Layout>
      <MarketingHead
        title={title}
        description={description}
        path="/support/"
        locale={locale}
      />
      <SupportPage locale={locale} />
    </Layout>
  );
}
