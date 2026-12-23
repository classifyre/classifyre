import { getSite } from "@site/src/content/site";
import { siteLocale } from "@site/src/lib/locale";
import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { GetPage } from "@site/src/components/get";
import { MarketingHead } from "@site/src/components/seo-head";

export default function DeployPage() {
  const { i18n } = useDocusaurusContext();
  const locale = siteLocale(i18n.currentLocale);

  const { title, description } = getSite(locale).pages.get;

  return (
    <Layout>
      <MarketingHead
        title={title}
        description={description}
        path="/get/"
        locale={locale}
      />
      <GetPage locale={locale} />
    </Layout>
  );
}
