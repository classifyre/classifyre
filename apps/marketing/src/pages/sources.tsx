import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { SourcesPage } from "@site/src/components/sources";
import { MarketingHead } from "@site/src/components/seo-head";

export default function SupportedSourcesPage() {
  const { i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";
  const de = locale === "de";

  const title = de
    ? "Unterstützte Quellen | Classifyre"
    : "Supported Sources | Classifyre";
  const description = de
    ? "Jedes System, das Classifyre steuern kann: 42 Konnektoren über Datenbanken, Warehouses und Lakehouses, Streaming, Object Storage, Kollaborationstools, Analytics und öffentliche Inhalte. Jeder Konnektor verlinkt auf seine Konfigurationsreferenz."
    : "Every system Classifyre can govern: 42 connectors across databases, warehouses and lakehouses, streaming, object storage, collaboration tools, analytics, and public content. Each connector links to its configuration reference.";

  return (
    <Layout title={title} description={description}>
      <MarketingHead
        title={title}
        description={description}
        enPath="/sources/"
        dePath="/de/sources/"
        locale={locale}
      />
      <SourcesPage locale={locale} />
    </Layout>
  );
}
