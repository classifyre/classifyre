import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { DataProductsPage } from "@site/src/components/data-products/data-products-page";
import { MarketingHead } from "@site/src/components/seo-head";
import { getDataProductsCopy } from "@site/src/content/data-products";
import { ogImage } from "@site/src/lib/og-image";
import {
  generateBreadcrumbSchema,
  generateFaqSchema,
  generateSoftwareSchema,
} from "@site/src/lib/seo";

export default function DataProductsRoutePage() {
  const { siteConfig, i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";
  const de = locale === "de";
  const copy = getDataProductsCopy(locale);
  const origin = siteConfig.url.replace(/\/$/, "");
  const img = ogImage(locale, "data-products", copy.meta.title);

  return (
    <Layout>
      <MarketingHead
        title={`${copy.meta.title} | Classifyre`}
        description={copy.meta.description}
        enPath="/data-products/"
        dePath="/de/data-products/"
        locale={locale}
        keywords={copy.meta.keywords}
        ogImagePath={img.url}
        ogTitle={copy.meta.title}
        ogDescription={copy.meta.description}
        schemas={[
          generateBreadcrumbSchema(origin, [
            { name: "Classifyre", path: de ? "/de/" : "/" },
            {
              name: copy.meta.breadcrumb,
              path: de ? "/de/data-products/" : "/data-products/",
            },
          ]),
          generateSoftwareSchema(origin, locale),
          generateFaqSchema(copy.faq.items),
        ]}
      />
      <DataProductsPage locale={locale} />
    </Layout>
  );
}
