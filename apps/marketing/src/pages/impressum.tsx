import { getSite } from "@site/src/content/site";
import { siteLocale } from "@site/src/lib/locale";
import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { MarketingHead } from "@site/src/components/seo-head";
import { ImprintPage } from "@site/src/components/imprint";

export default function ImpressumRoute() {
  const { i18n } = useDocusaurusContext();
  const locale = siteLocale(i18n.currentLocale);

  const { title, description } = getSite(locale).pages.imprint;

  return (
    <Layout>
      <MarketingHead
        title={title}
        description={description}
        path="/impressum/"
        locale={locale}
      />
      <ImprintPage locale={locale} />
    </Layout>
  );
}
