import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { getHome } from "@site/src/content/home";
import { getLandingCopy } from "@site/src/content/landing";
import { LandingPage } from "@site/src/components/landing";
import { MarketingHead } from "@site/src/components/seo-head";
import { ogImage } from "@site/src/lib/og-image";
import {
  generateFaqSchema,
  generateHowToSchema,
  generateSoftwareSchema,
} from "@site/src/lib/seo";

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
    ? "Open-Source-Data-Governance auf Ihren Servern: persönliche Daten in Datenbanken und Dateien finden, live maskieren – für SQL, Power BI, Excel und KI-Agenten via MCP."
    : "Open-source data governance on your own servers: find personal data in databases and files, and mask it live in SQL, Power BI, Excel and AI agents over MCP.";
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
          generateHowToSchema({
            name: de
              ? "So wird aus einer Tabelle ein Data Product"
              : "How a table becomes a Data Product",
            url: `${origin}${de ? "/de/" : "/"}#how-it-works`,
            steps: getHome(locale).chain.stations,
          }),
          generateFaqSchema(copy.faq.items),
        ]}
      />
      <LandingPage locale={locale} />
    </Layout>
  );
}
