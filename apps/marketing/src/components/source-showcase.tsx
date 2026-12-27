import { SourceCatalog } from "@workspace/ui/components/source-catalog";
import { SourceIcon } from "@workspace/ui/components/source-icon";
import {
  resolveSourceCatalogMeta,
  SOURCE_TYPE_CATALOG_META,
  type SourceCatalogEntry,
} from "@workspace/ui/lib/source-catalog";
import { isEngineSourceType } from "@workspace/schemas/engine-sources";
import { getAllSourceDocs } from "@workspace/schemas/source-docs";

import { translate, type TranslationKey } from "@site/src/i18n-data";
import type { Locale } from "@site/src/lib/locale";
import { docs } from "@site/src/lib/site";
import { useLocale } from "@site/src/lib/use-locale";

/**
 * The connector catalogue, shared by the landing page's Sources section and
 * the dedicated /sources page. Both read from the same schema-derived list
 * (`getAllSourceDocs`), so adding a connector to the schema adds it here with
 * no marketing-copy edit.
 */

/** What Classifyre reads: not Spark, which only runs the code of workflows. */
export const connectorDocs = getAllSourceDocs().filter(
  ({ sourceType }) => !isEngineSourceType(sourceType),
);

const marqueeSeed = Object.keys(SOURCE_TYPE_CATALOG_META)
  .filter((type) => !isEngineSourceType(type))
  .map((type) => ({
    type,
    ...resolveSourceCatalogMeta(type),
  }));

/** Doubled so the CSS marquee can loop without a visible seam. */
const marqueeEntries = [...marqueeSeed, ...marqueeSeed];

export function sourceCount(): number {
  return connectorDocs.length;
}

/** Catalogue entries, each linking to that connector's page on the docs site. */
export function sourceCatalogEntries(): SourceCatalogEntry[] {
  return connectorDocs
    .map((source) => ({
      type: source.sourceType,
      href: `${docs.sources}${source.slug}/`,
      ...resolveSourceCatalogMeta(source.sourceType, { label: source.label }),
    }))
    .sort((left, right) => left.label.localeCompare(right.label));
}

export function SourceMarquee() {
  return (
    <div className="edge-fade-x overflow-hidden py-3">
      <div className="marquee-track-slow flex w-max items-stretch gap-14 py-6">
        {marqueeEntries.map((entry, index) => (
          <div
            key={`${entry.type}-${index}`}
            className="flex min-w-40 flex-col items-center justify-center gap-4 px-5 text-center"
          >
            <SourceIcon
              source={String(entry.icon)}
              size="lg"
              className="[&_svg]:h-14 [&_svg]:w-14 [&_svg]:text-foreground"
            />
            <span className="max-w-32 text-base font-medium uppercase tracking-[0.08em]">
              {entry.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SourceCatalogSection({ locale: given }: { locale?: Locale }) {
  const locale = useLocale(given);
  const t = (key: TranslationKey): string => translate(locale, key);
  return (
    <SourceCatalog
      entries={sourceCatalogEntries()}
      copy={{
        heading: t("catalog.heading"),
        subheading: t("catalog.subheading"),
        matches: t("catalog.matches"),
        sources: t("catalog.sources"),
        searchPlaceholder: t("catalog.searchPlaceholder"),
        clear: t("catalog.clear"),
        queryable: t("catalog.queryable"),
        queryableHint: t("catalog.queryableHint"),
        scanOnly: t("catalog.scanOnly"),
        scanOnlyHint: t("catalog.scanOnlyHint"),
      }}
      emptyTitle={t("catalog.emptyTitle")}
      emptyDescription={t("catalog.emptyDescription")}
    />
  );
}
