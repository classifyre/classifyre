import { getSite } from "@site/src/content/site";
import { siteLocale } from "@site/src/lib/locale";
import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { SourcesPage } from "@site/src/components/sources";
import { MarketingHead } from "@site/src/components/seo-head";

export default function SupportedSourcesPage() {
  const { i18n } = useDocusaurusContext();
  const locale = siteLocale(i18n.currentLocale);

  const { title, description } = getSite(locale).pages.sources;

  return (
    <Layout>
      <MarketingHead
        title={title}
        description={description}
        path="/sources/"
        locale={locale}
      />
      <SourcesPage locale={locale} />
    </Layout>
  );
}
