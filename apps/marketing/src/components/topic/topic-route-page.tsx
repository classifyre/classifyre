import type { Locale } from "@site/src/lib/locale";
import Layout from "@theme/Layout";

import { getTopic, topicPath, type TopicId } from "@site/src/content/topics";
import { TopicPage } from "@site/src/components/topic/topic-page";
import { MarketingHead } from "@site/src/components/seo-head";
import { ogImage } from "@site/src/lib/og-image";

type Props = {
  topicMeta: {
    topicId: TopicId;
    locale: Locale;
  };
};

export default function TopicRoutePage({ topicMeta }: Props) {
  const { topicId, locale } = topicMeta;
  const topic = getTopic(locale, topicId);

  const img = ogImage(locale, topicId, topic.metaTitle);

  return (
    <Layout>
      <MarketingHead
        title={`${topic.metaTitle} | Classifyre`}
        description={topic.metaDescription}
        path={topicPath("en", topicId)}
        locale={locale}
        keywords={topic.keywords}
        ogImagePath={img.url}
        ogTitle={topic.metaTitle}
        ogDescription={topic.metaDescription}
      />
      {/* TopicPage already renders BreadcrumbList, TechArticle & FAQPage JSON-LD */}
      <TopicPage locale={locale} id={topicId} />
    </Layout>
  );
}
