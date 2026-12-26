import { pagePath, type Locale } from "@site/src/lib/locale";
import topicSlugs from "@site/src/lib/topic-slugs.json";

import { localized } from "@site/src/content/localized";
import { getSite } from "@site/src/content/site";
import de from "@site/src/content/texts/de/topics.json";
import es from "@site/src/content/texts/es/topics.json";
import it from "@site/src/content/texts/it/topics.json";
import fr from "@site/src/content/texts/fr/topics.json";
import sv from "@site/src/content/texts/sv/topics.json";
import pl from "@site/src/content/texts/pl/topics.json";
import { enChrome, enTopics } from "./en";
import type { TopicChrome, TopicCopy, TopicId } from "./types";

export type { DemoId, TopicChrome, TopicCopy, TopicId } from "./types";

export const TOPIC_IDS = topicSlugs.map((entry) => entry.id) as TopicId[];

export const COMPARE_TOPIC_IDS: readonly TopicId[] = [
  "microsoft-purview-alternative",
  "datahub-openmetadata-comparison",
  "delta-sharing-alternative",
  "immuta-alternative",
  "unity-catalog-alternative",
];

const COMPARE_SET = new Set<string>(COMPARE_TOPIC_IDS);

export const english = { chrome: enChrome, topics: enTopics };

const getTopics = localized<{
  chrome: TopicChrome;
  topics: Record<TopicId, TopicCopy>;
}>(english, { de, es, it, fr, sv, pl });

export function getTopic(locale: Locale, id: TopicId): TopicCopy {
  return getTopics(locale).topics[id];
}

export function getTopicChrome(locale: Locale): TopicChrome {
  return getTopics(locale).chrome;
}

/** The page's path in a locale, with the trailing slash the export uses. */
export function topicPath(locale: Locale, id: TopicId): string {
  const entry = topicSlugs.find((slug) => slug.id === id);
  if (!entry) throw new Error(`Unknown topic ${id}`);
  return pagePath(locale, `/${entry.en}/`);
}

/**
 * Last substantive change of a topic page (ISO date). Kept in
 * `topic-slugs.json` so the sitemap's lastmod and the page's dateModified are
 * one value.
 */
export function topicUpdated(id: TopicId): string {
  const entry = topicSlugs.find((slug) => slug.id === id);
  if (!entry) throw new Error(`Unknown topic ${id}`);
  return entry.updated;
}

/** Footer and menu links to every topic page in a locale. */
export function topicLinks(locale: Locale): { label: string; href: string }[] {
  return TOPIC_IDS.map((id) => ({
    label: getTopic(locale, id).name,
    href: topicPath(locale, id),
  }));
}

/** Governance / capability topic links (excluding comparison pages). */
export function governanceTopicLinks(
  locale: Locale,
): { label: string; href: string }[] {
  return TOPIC_IDS.filter((id) => !COMPARE_SET.has(id)).map((id) => ({
    label: getTopic(locale, id).name,
    href: topicPath(locale, id),
  }));
}

/** Dedicated comparison ("Versus") links for the footer Compare column. */
export function compareTopicLinks(
  locale: Locale,
): { label: string; href: string }[] {
  const labels: Partial<Record<string, string>> = getSite(locale).versus;
  return COMPARE_TOPIC_IDS.map((id) => ({
    label: labels[id] ?? getTopic(locale, id).name,
    href: topicPath(locale, id),
  }));
}
