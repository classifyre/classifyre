import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { MarketingHead } from "@site/src/components/seo-head";
import { ImprintPage } from "@site/src/components/imprint";

export default function ImpressumRoute() {
  const { i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";
  const de = locale === "de";

  const title = de ? "Impressum | Classifyre" : "Legal Notice | Classifyre";
  const description = de
    ? "Impressum der Classifyre-Websites: Medieninhaber und Unternehmensgegenstand gemäß § 25 Mediengesetz."
    : "Legal notice of the Classifyre websites: media owner and business purpose, as required by § 25 of the Austrian Media Act.";

  return (
    <Layout>
      <MarketingHead
        title={title}
        description={description}
        enPath="/impressum/"
        dePath="/de/impressum/"
        locale={locale}
      />
      <ImprintPage locale={locale} />
    </Layout>
  );
}
