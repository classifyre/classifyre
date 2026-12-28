import { pagePath, siteLocale } from "@site/src/lib/locale";
import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { SemanticLayerPage } from "@site/src/components/semantic-layer/semantic-layer-page";
import { MarketingHead } from "@site/src/components/seo-head";
import { getSemanticLayerCopy } from "@site/src/content/semantic-layer";
import { ogImage } from "@site/src/lib/og-image";
import {
  generateBreadcrumbSchema,
  generateFaqSchema,
  generateSoftwareSchema,
} from "@site/src/lib/seo";

export default function SemanticLayerRoutePage() {
  const { siteConfig, i18n } = useDocusaurusContext();
  const locale = siteLocale(i18n.currentLocale);
  const copy = getSemanticLayerCopy(locale);
  const origin = siteConfig.url.replace(/\/$/, "");
  const img = ogImage(locale, "semantic-layer", copy.meta.title);

  return (
    <Layout>
      <MarketingHead
        title={`${copy.meta.title} | Classifyre`}
        description={copy.meta.description}
        path="/semantic-layer/"
        locale={locale}
        keywords={copy.meta.keywords}
        ogImagePath={img.url}
        ogTitle={copy.meta.title}
        ogDescription={copy.meta.description}
        schemas={[
          generateBreadcrumbSchema(origin, [
            { name: "Classifyre", path: pagePath(locale, "/") },
            {
              name: copy.meta.breadcrumb,
              path: pagePath(locale, "/semantic-layer/"),
            },
          ]),
          generateSoftwareSchema(origin, locale),
          generateFaqSchema(copy.faq.items),
        ]}
      />
      <SemanticLayerPage locale={locale} />
    </Layout>
  );
}
