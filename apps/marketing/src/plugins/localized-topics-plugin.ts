import type { LoadContext, Plugin } from "@docusaurus/types";
import { siteLocale } from "../lib/locale";
import topicSlugs from "../lib/topic-slugs.json";

/**
 * Registers the evergreen topic & comparison pages using each locale's
 * exact localized URL slug (e.g., `/data-access-governance/` in EN vs.
 * `/de/berechtigungskonzept-umsetzen/` in DE) with zero cross-locale duplication.
 */
export default function localizedTopicsPlugin(context: LoadContext): Plugin {
  const locale = siteLocale(context.i18n.currentLocale);
  const baseUrl = context.siteConfig.baseUrl;

  return {
    name: "classifyre-localized-topics-plugin",

    async contentLoaded({ actions }) {
      for (const topic of topicSlugs) {
        const slug = topic[locale];
        const routePath = `${baseUrl}${slug}`;
        const dataPath = await actions.createData(
          `topic-${locale}-${topic.id}.json`,
          JSON.stringify({ topicId: topic.id, locale }),
        );

        actions.addRoute({
          path: routePath,
          component: "@site/src/components/topic/topic-route-page.tsx",
          exact: true,
          // Not a Markdown file, so there is no git date to read: the sitemap
          // takes its lastmod from here.
          metadata: { lastUpdatedAt: Date.parse(`${topic.updated}T00:00:00Z`) },
          modules: {
            topicMeta: dataPath,
          },
        });
      }
    },
  };
}
