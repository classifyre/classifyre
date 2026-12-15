import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { getLandingCopy } from "@site/src/content/landing";
import { LandingPage } from "@site/src/components/landing";
import { MarketingHead } from "@site/src/components/seo-head";
import { ogImage } from "@site/src/lib/og-image";
import { generateFaqSchema, generateSoftwareSchema } from "@site/src/lib/seo";

export default function HomePage() {
  const { siteConfig, i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";
  const de = locale === "de";
  const copy = getLandingCopy(locale);
  const origin = siteConfig.url.replace(/\/$/, "");

  const title = de
    ? "Classifyre – Souveräne Data-Governance-Plattform"
    : "Classifyre – Sovereign Data Governance Platform";
  const description = de
    ? "Souveräne Data-Governance-Plattform für Ihre bestehenden Datenbanken, Lakehouses und Dateien: sensible Daten erkennen, Live-Maskierung für SQL, Power BI, Excel und KI-Agenten durchsetzen, Datenqualität und Nutzung überwachen und Datenabflüsse klären."
    : "Sovereign data governance across your existing databases, lakehouses, and files: classify sensitive data in place, enforce live masking across SQL, Power BI, Excel, and AI agents, monitor quality and usage, publish data products, and resolve leaks.";
  const img = ogImage(locale, "home", title);

  return (
    <Layout title={title} description={description}>
      <MarketingHead
        title={title}
        description={description}
        enPath="/"
        dePath="/de/"
        locale={locale}
        keywords={
          de
            ? [
                "souveräne Data Governance",
                "Data-Governance-Plattform",
                "Berechtigungskonzept",
                "Datenmaskierung",
                "DSGVO",
                "Self-Hosted",
              ]
            : [
                "sovereign data governance",
                "sovereign data governance platform",
                "data access governance",
                "self-hosted data governance",
                "row-level security",
                "dynamic data masking",
                "GDPR data access",
              ]
        }
        ogImagePath={img.url}
        schemas={[
          generateSoftwareSchema(origin, locale),
          generateFaqSchema(copy.faq.items),
        ]}
      />
      <LandingPage locale={locale} />
    </Layout>
  );
}
