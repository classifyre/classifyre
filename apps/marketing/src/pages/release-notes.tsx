import { getReleaseNotes } from "@site/src/content/release-notes";
import { getSite } from "@site/src/content/site";
import { siteLocale } from "@site/src/lib/locale";
import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { ReleaseNotesPage } from "@site/src/components/release-notes";
import { MarketingHead } from "@site/src/components/seo-head";

export default function ReleaseNotesRoute() {
  const { i18n } = useDocusaurusContext();
  const locale = siteLocale(i18n.currentLocale);

  const { title, description } = getSite(locale).pages.releaseNotes;

  return (
    <Layout>
      <MarketingHead
        title={title}
        description={description}
        path="/release-notes/"
        locale={locale}
      />
      <ReleaseNotesPage locale={locale} copy={getReleaseNotes(locale)} />
    </Layout>
  );
}
