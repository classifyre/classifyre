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
    ? "Souveräne Data Governance für bestehende Datenbanken, Lakehouses und Dateien: sensible Daten finden und live maskieren – in SQL, Power BI, Excel und KI-Agenten."
    : "Sovereign data governance for your existing databases, lakehouses and files: find sensitive data and mask it live in SQL, Power BI, Excel and AI agents.";
  const img = ogImage(locale, "home", title);

  return (
    <Layout>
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
                "Data Products Plattform",
                "DSGVO-konforme Data Products",
                "Bitol ODPS v1.1",
                "ODCS v3.2",
                "Berechtigungskonzept",
                "Datenmaskierung",
                "Self-Hosted",
              ]
            : [
                "sovereign data governance",
                "open source data product platform",
                "governed data products",
                "Bitol ODPS v1.1",
                "ODCS v3.2 enforcement",
                "data access governance",
                "self-hosted data governance",
                "row-level security",
                "dynamic data masking",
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
