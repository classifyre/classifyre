import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { MarketingHead } from "@site/src/components/seo-head";
import PrivacyEn from "@site/src/views/en/privacy";
import PrivacyDe from "@site/src/views/de/privacy";

export default function PrivacyRoute() {
  const { i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";
  const de = locale === "de";

  const title = de
    ? "Datenschutz- & Cookie-Richtlinie | Classifyre"
    : "Privacy & Cookie Policy | Classifyre";
  const description = de
    ? "Wie die Classifyre-Websites mit Ihren Daten umgehen: was die Analyse-Cookies tun, ihre Rechtsgrundlage, wie Sie die Einwilligung widerrufen, und warum selbst gehostete Classifyre-Deployments uns überhaupt nichts senden."
    : "How the Classifyre websites handle your data: what the analytics cookies do, the legal basis for them, how to withdraw consent, and why self-hosted Classifyre deployments send us nothing at all.";

  return (
    <Layout title={title} description={description}>
      <MarketingHead
        title={title}
        description={description}
        enPath="/privacy/"
        dePath="/de/privacy/"
        locale={locale}
      />
      {de ? <PrivacyDe /> : <PrivacyEn />}
    </Layout>
  );
}
