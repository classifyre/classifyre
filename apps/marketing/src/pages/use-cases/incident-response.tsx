import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { getLandingCopy } from "@site/src/content/landing";
import { IncidentResponsePage } from "@site/src/components/use-cases/incident-response";
import { MarketingHead } from "@site/src/components/seo-head";
import { ogImage } from "@site/src/lib/og-image";

export default function IncidentResponseRoute() {
  const { i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";
  const copy = getLandingCopy(locale).incident;
  const img = ogImage(locale, "incident-response", copy.metaTitle);

  return (
    <Layout title={copy.metaTitle} description={copy.metaDescription}>
      <MarketingHead
        title={`${copy.metaTitle} | Classifyre`}
        description={copy.metaDescription}
        enPath="/use-cases/incident-response/"
        dePath="/de/use-cases/incident-response/"
        locale={locale}
        keywords={[
          "data leak incident response",
          "data breach investigation",
          "leaked secrets",
          "duplicate detection across systems",
          "case management for data leaks",
        ]}
        ogImagePath={img.url}
        ogTitle={copy.metaTitle}
        ogDescription={copy.metaDescription}
      />
      <IncidentResponsePage locale={locale} />
    </Layout>
  );
}
