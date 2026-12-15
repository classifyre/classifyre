import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { MarketingHead } from "@site/src/components/seo-head";
import SecurityEn from "@site/src/views/en/security";
import SecurityDe from "@site/src/views/de/security";

export default function SecurityRoute() {
  const { i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";
  const de = locale === "de";

  const title = de
    ? "Sicherheit — Wie Classifyre Ihre Daten schützt | Classifyre"
    : "Security — How Classifyre Protects Your Data | Classifyre";
  const description = de
    ? "Wie selbst gehostetes Classifyre Ihre Daten schützt, was es auf Ihrer Infrastruktur speichert, wie Maskierung, Zeilenfilter, Offboarding und SQL-Leseprotokolle funktionieren – und was es nicht tut."
    : "How self-hosted Classifyre protects your data, what it stores on your infrastructure, how masking, row filters, offboarding, and SQL read logging work, and what Classifyre does not do.";

  return (
    <Layout title={title} description={description}>
      <MarketingHead
        title={title}
        description={description}
        enPath="/security/"
        dePath="/de/security/"
        locale={locale}
      />
      {de ? <SecurityDe /> : <SecurityEn />}
    </Layout>
  );
}
