import type { Locale } from "@site/src/lib/locale";
import topicSlugs from "@site/src/lib/topic-slugs.json";

import { deChrome, deTopics } from "./de";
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

export function getTopic(locale: Locale, id: TopicId): TopicCopy {
  return (locale === "de" ? deTopics : enTopics)[id];
}

export function getTopicChrome(locale: Locale): TopicChrome {
  return locale === "de" ? deChrome : enChrome;
}

/** The page's path in a locale, with the trailing slash the export uses. */
export function topicPath(locale: Locale, id: TopicId): string {
  const entry = topicSlugs.find((slug) => slug.id === id);
  if (!entry) throw new Error(`Unknown topic ${id}`);
  return locale === "de" ? `/de/${entry.de}/` : `/${entry.en}/`;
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
  const labels: Record<string, { en: string; de: string }> = {
    "microsoft-purview-alternative": {
      en: "vs Microsoft Purview",
      de: "vs. Microsoft Purview",
    },
    "datahub-openmetadata-comparison": {
      en: "vs DataHub & OpenMetadata",
      de: "vs. DataHub & OpenMetadata",
    },
    "delta-sharing-alternative": {
      en: "vs Delta Sharing",
      de: "vs. Delta Sharing",
    },
    "immuta-alternative": {
      en: "vs Immuta",
      de: "vs. Immuta",
    },
    "unity-catalog-alternative": {
      en: "vs Unity Catalog",
      de: "vs. Unity Catalog",
    },
  };

  return COMPARE_TOPIC_IDS.map((id) => ({
    label: labels[id]?.[locale] ?? getTopic(locale, id).name,
    href: topicPath(locale, id),
  }));
}
