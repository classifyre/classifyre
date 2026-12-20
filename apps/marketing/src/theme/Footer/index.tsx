import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import { SiteFooter } from "@workspace/ui/components/site-footer";

import { translate } from "@site/src/i18n-data";
import {
  compareTopicLinks,
  governanceTopicLinks,
} from "@site/src/content/topics";
import { showcaseUrlFor } from "@site/src/lib/site";

export default function Footer() {
  const { i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";

  const copy = {
    tagline: translate(locale, "footer.tagline"),
    blurb: translate(locale, "footer.blurb"),
    navHeading: translate(locale, "footer.navHeading"),
    navHome: translate(locale, "footer.navHome"),
    navAbout: translate(locale, "footer.navAbout"),
    navGet: translate(locale, "footer.navGet"),
    navSources: translate(locale, "footer.navSources"),
    navSupport: translate(locale, "footer.navSupport"),
    navBlog: translate(locale, "footer.navBlog"),
    navDocumentation: translate(locale, "footer.navDocumentation"),
    navShowcase: translate(locale, "footer.navShowcase"),
    navGithub: translate(locale, "footer.navGithub"),
    legalHeading: translate(locale, "footer.legalHeading"),
    security: translate(locale, "footer.security"),
    privacy: translate(locale, "footer.privacy"),
    imprint: translate(locale, "footer.imprint"),
    releaseNotes: translate(locale, "footer.releaseNotes"),
    cookieSettings: translate(locale, "footer.cookieSettings"),
    contact: translate(locale, "footer.contact"),
    baselineTagline: translate(locale, "footer.baselineTagline"),
  };

  return (
    <footer className="footer">
      <SiteFooter
        origin={locale === "de" ? "/de" : ""}
        logoSrc="/classifyre-icon-96.webp"
        copy={copy}
        showcaseHref={showcaseUrlFor(locale)}
        topics={{
          heading: locale === "de" ? "Governance" : "Governance",
          links: [
            {
              label: "Data Products",
              href: locale === "de" ? "/de/data-products/" : "/data-products/",
            },
            ...governanceTopicLinks(locale),
          ],
        }}
        compare={{
          heading: locale === "de" ? "Vergleich" : "Compare",
          links: compareTopicLinks(locale),
        }}
      />
    </footer>
  );
}
