import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { ReleaseNotesPage } from "@site/src/components/release-notes";
import { MarketingHead } from "@site/src/components/seo-head";

export default function ReleaseNotesRoute() {
  const { i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";
  const de = locale === "de";

  const title = de
    ? "Release Notes | Classifyre"
    : "Release notes | Classifyre";
  const description = de
    ? "Was sich in jedem Classifyre-Release geändert hat: neue Funktionen, Änderungen, Fehlerbehebungen und Sicherheitsupdates, direkt aus dem Changelog im Repository."
    : "What changed in each Classifyre release: new features, changes, fixes and security updates, straight from the changelog in the repository.";

  return (
    <Layout title={title} description={description}>
      <MarketingHead
        title={title}
        description={description}
        enPath="/release-notes/"
        dePath="/de/release-notes/"
        locale={locale}
      />
      <ReleaseNotesPage
        locale={locale}
        copy={
          de
            ? {
                eyebrow: "Changelog",
                titleLead: "Release",
                titleMark: "Notes",
                lede: "Alle sichtbaren Änderungen jeder Classifyre-Version, neueste zuerst.",
                intro:
                  "Diese Hinweise werden bei jedem Release direkt aus dem Changelog im Classifyre-Repository erzeugt.",
                latest: "Aktuelles Release",
                languageNote:
                  "Die einzelnen Release-Einträge stammen direkt aus dem englischsprachigen Repository-Changelog und werden im Original angezeigt.",
                githubReleases: "Alle Releases auf GitHub",
                types: {
                  Added: "Neu",
                  Changed: "Geändert",
                  Deprecated: "Veraltet",
                  Removed: "Entfernt",
                  Fixed: "Behoben",
                  Security: "Sicherheit",
                },
              }
            : {
                eyebrow: "Changelog",
                titleLead: "Release",
                titleMark: "notes",
                lede: "Every user-facing change in every Classifyre release, newest first.",
                intro:
                  "These notes are compiled from the changelog in the Classifyre repository when a release is cut, so what you read here is what shipped.",
                latest: "Latest release",
                languageNote: "",
                githubReleases: "All releases on GitHub",
                types: {
                  Added: "Added",
                  Changed: "Changed",
                  Deprecated: "Deprecated",
                  Removed: "Removed",
                  Fixed: "Fixed",
                  Security: "Security",
                },
              }
        }
      />
    </Layout>
  );
}
