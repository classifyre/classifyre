import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { GetPage } from "@site/src/components/get";
import { MarketingHead } from "@site/src/components/seo-head";

export default function DeployPage() {
  const { i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";
  const de = locale === "de";

  const title = de
    ? "Installation & Self-Hosting | Classifyre"
    : "Deploy & Self-Host | Classifyre";
  const description = de
    ? "Classifyre kostenlos betreiben: ein Docker-Image mit Datenbank, UI und Scan-Workern darin, oder der Helm-Chart auf Kubernetes und OpenShift. Voraussetzungen, Run-Befehl, erste Schritte und Upgrade-Hinweise."
    : "Run Classifyre free: one Docker image with the database, the UI and the scan workers inside, or the Helm chart on Kubernetes and OpenShift. Requirements, the run command, first-run steps, and upgrade guidance.";

  return (
    <Layout title={title} description={description}>
      <MarketingHead
        title={title}
        description={description}
        enPath="/get/"
        dePath="/de/get/"
        locale={locale}
      />
      <GetPage locale={locale} />
    </Layout>
  );
}
