import { pagePath, siteLocale } from "@site/src/lib/locale";
import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { WebhooksPage } from "@site/src/components/webhooks/webhooks-page";
import { MarketingHead } from "@site/src/components/seo-head";
import { getWebhooksCopy } from "@site/src/content/webhooks";
import { ogImage } from "@site/src/lib/og-image";
import {
  generateBreadcrumbSchema,
  generateFaqSchema,
  generateSoftwareSchema,
} from "@site/src/lib/seo";

export default function WebhooksRoutePage() {
  const { siteConfig, i18n } = useDocusaurusContext();
  const locale = siteLocale(i18n.currentLocale);
  const copy = getWebhooksCopy(locale);
  const origin = siteConfig.url.replace(/\/$/, "");
  const img = ogImage(locale, "webhooks", copy.meta.title);

  return (
    <Layout>
      <MarketingHead
        title={`${copy.meta.title} | Classifyre`}
        description={copy.meta.description}
        path="/webhooks/"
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
              path: pagePath(locale, "/webhooks/"),
            },
          ]),
          generateSoftwareSchema(origin, locale),
          generateFaqSchema(copy.faq.items),
        ]}
      />
      <WebhooksPage locale={locale} />
    </Layout>
  );
}
