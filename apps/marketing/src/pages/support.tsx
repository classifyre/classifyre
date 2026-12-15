import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { MarketingHead } from "@site/src/components/seo-head";
import SupportEn from "@site/src/views/en/support";
import SupportDe from "@site/src/views/de/support";

export default function SupportRoute() {
  const { i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";
  const de = locale === "de";

  const title = de
    ? "Support & Kontakt | Classifyre"
    : "Support & Contact | Classifyre";
  const description = de
    ? "Dokumentation, GitHub-Issues, Live-Demo und Release Notes für den Eigenbetrieb von Classifyre – und ein direkter Draht zu den Entwicklern bei Fragen zu Ihrer Umgebung."
    : "Documentation, GitHub issues, the live demo and release notes for self-hosting Classifyre — and a direct line to the engineers if you have questions about your setup.";

  return (
    <Layout title={title} description={description}>
      <MarketingHead
        title={title}
        description={description}
        enPath="/support/"
        dePath="/de/support/"
        locale={locale}
      />
      {de ? <SupportDe /> : <SupportEn />}
    </Layout>
  );
}
