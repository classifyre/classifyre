import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { MarketingHead } from "@site/src/components/seo-head";
import ImpressumEn from "@site/src/views/en/impressum";
import ImpressumDe from "@site/src/views/de/impressum";

export default function ImpressumRoute() {
  const { i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";
  const de = locale === "de";

  const title = de ? "Impressum | Classifyre" : "Legal Notice | Classifyre";
  const description = de
    ? "Impressum der Classifyre-Websites: Medieninhaber, Unternehmensgegenstand und Sitz gemäß § 25 Mediengesetz."
    : "Legal notice of the Classifyre websites: media owner, business purpose and seat, as required by § 25 of the Austrian Media Act.";

  return (
    <Layout title={title} description={description}>
      <MarketingHead
        title={title}
        description={description}
        enPath="/impressum/"
        dePath="/de/impressum/"
        locale={locale}
      />
      {de ? <ImpressumDe /> : <ImpressumEn />}
    </Layout>
  );
}
