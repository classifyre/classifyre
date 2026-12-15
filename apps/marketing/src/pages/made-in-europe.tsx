import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { MarketingHead } from "@site/src/components/seo-head";
import AboutEn from "@site/src/views/en/made-in-europe";
import AboutDe from "@site/src/views/de/made-in-europe";

export default function MadeInEuropeRoute() {
  const { i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";
  const de = locale === "de";

  const title = de
    ? "Über Classifyre – Souveräne Data-Governance-Plattform"
    : "About Classifyre – Sovereign Data Governance Platform";
  const description = de
    ? "Classifyre ist eine souveräne Data-Governance-Plattform aus Österreich, entwickelt nach europäischen Datenschutz- und Sicherheitsstandards und weltweit im Einsatz."
    : "Classifyre is a sovereign data governance platform engineered in Austria to European privacy and security standards, deployed by organisations across Europe, North America, and worldwide.";

  return (
    <Layout title={title} description={description}>
      <MarketingHead
        title={title}
        description={description}
        enPath="/made-in-europe/"
        dePath="/de/made-in-europe/"
        locale={locale}
      />
      {de ? <AboutDe /> : <AboutEn />}
    </Layout>
  );
}
