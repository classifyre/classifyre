import { getSite } from "@site/src/content/site";
import { localePrefix, pagePath, siteLocale } from "@site/src/lib/locale";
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
  const locale = siteLocale(i18n.currentLocale);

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
    navSlack: translate(locale, "footer.navSlack"),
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
        origin={localePrefix(locale)}
        logoSrc="/classifyre-icon-96.webp"
        copy={copy}
        showcaseHref={showcaseUrlFor(locale)}
        topics={{
          heading: getSite(locale).footer.governance,
          links: [
            {
              label: getSite(locale).menu.dataProducts,
              href: pagePath(locale, "/data-products/"),
            },
            {
              label: getSite(locale).menu.semanticLayer,
              href: pagePath(locale, "/semantic-layer/"),
            },
            {
              label: getSite(locale).menu.webhooks,
              href: pagePath(locale, "/webhooks/"),
            },
            ...governanceTopicLinks(locale),
          ],
        }}
        compare={{
          heading: getSite(locale).footer.compare,
          links: compareTopicLinks(locale),
        }}
      />
    </footer>
  );
}
