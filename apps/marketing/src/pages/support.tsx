import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { MarketingHead } from "@site/src/components/seo-head";
import { SupportPage } from "@site/src/components/support";

export default function SupportRoute() {
  const { i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";
  const de = locale === "de";

  const title = de
    ? "Support & Kontakt: Classifyre für Ihr Unternehmen"
    : "Support & Contact: Classifyre for Your Company";
  const description = de
    ? "Classifyre passend für Ihr Unternehmen: Fragen zu Ihren Systemen, Ihrer Anmeldung, Ihren Regeln und Servern gehen direkt an die Menschen, die es entwickeln."
    : "Make Classifyre fit your company: ask about your systems, sign-in, rules and servers, and talk directly to the people who build it.";

  return (
    <Layout>
      <MarketingHead
        title={title}
        description={description}
        enPath="/support/"
        dePath="/de/support/"
        locale={locale}
      />
      <SupportPage locale={locale} />
    </Layout>
  );
}
