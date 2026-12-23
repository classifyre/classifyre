import {
  SOURCE_CATEGORY_META,
  resolveSourceCatalogMeta,
  type SourceCatalogCategory,
} from "@workspace/ui/lib/source-catalog";
import { getAllSourceDocs } from "@workspace/schemas/source-docs";

import { getPosters } from "@site/src/content/posters";
import { getSourcesCopy } from "@site/src/content/sources";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import {
  JsonLdScripts,
  generateBreadcrumbSchema,
  generateItemListSchema,
  siteOrigin,
} from "@site/src/lib/seo";
import { docs, contactEmail, repoUrl, routes } from "@site/src/lib/site";
import {
  Band,
  BandHead,
  Fold,
  TextLink,
} from "@site/src/components/poster/band";
import { DrumsPoster } from "@site/src/components/poster/drums-poster";
import { SlabButton } from "@site/src/components/poster/slab-button";
import {
  SourceCatalogSection,
  sourceCatalogEntries,
  sourceCount,
} from "@site/src/components/source-showcase";

/**
 * /sources (Supported Sources): the systems ride past the scanner, then the
 * whole schema-derived catalogue, how many there are of each kind, and what
 * every connector gives you. Shared by both locales; every string comes from
 * `@/content/sources` and `@/content/posters`, every URL from `@/lib/site`.
 */

/* ── Data: counted from the schema, never hand-maintained ────────────── */

/** Category counts, derived from the schema rather than hand-maintained. */
function categoryBreakdown(): {
  category: SourceCatalogCategory;
  label: string;
  description: string;
  count: number;
}[] {
  const counts = new Map<SourceCatalogCategory, number>();
  for (const source of getAllSourceDocs()) {
    const { category } = resolveSourceCatalogMeta(source.sourceType);
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }

  return (Object.keys(SOURCE_CATEGORY_META) as SourceCatalogCategory[])
    .map((category) => ({
      category,
      label: SOURCE_CATEGORY_META[category].label,
      description: SOURCE_CATEGORY_META[category].description,
      count: counts.get(category) ?? 0,
    }))
    .filter((entry) => entry.count > 0)
    .sort((left, right) => right.count - left.count);
}

/** Substitutes the live connector count into a copy template. */
function withCount(template: string, count: number): string {
  return template.replace("{count}", String(count));
}

/* ── Page ───────────────────────────────────────────────────────────── */

export function SourcesPage({ locale }: { locale: Locale }) {
  const copy = getSourcesCopy(locale);
  const words = getPosters(locale);
  const total = sourceCount();
  /** Localized marketing routes keep the site's trailing-slash convention. */
  const getHref =
    locale === "de"
      ? `${withLocalePrefix("de", routes.get)}/`
      : `${routes.get}/`;
  const homePath = locale === "de" ? "/de/" : "/";
  const sourcesPath = locale === "de" ? "/de/sources/" : "/sources/";
  const name = locale === "de" ? "Quellen" : "Sources";

  return (
    <>
      <JsonLdScripts
        schemas={[
          generateBreadcrumbSchema(siteOrigin(), [
            { name: "Classifyre", path: homePath },
            { name, path: sourcesPath },
          ]),
          generateItemListSchema(
            withCount(copy.catalog.title, total),
            sourceCatalogEntries().map((entry) => ({
              name: entry.label,
              url: String(entry.href),
            })),
          ),
        ]}
      />
      <main className="flex w-full flex-col">
        <section
          aria-labelledby="sources-hero-title"
          data-tone="ink"
          className="cl-bleed pb tp-hero"
        >
          <div className="pb-in">
            <nav aria-label="Breadcrumb" className="tp-crumbs">
              <a href={homePath}>Classifyre</a>
              <span aria-hidden="true">/</span>
              <span>{name}</span>
            </nav>
            <div className="sr-head">
              <h1 id="sources-hero-title">
                {copy.hero.titleA} {copy.hero.titleBLead}{" "}
                {copy.hero.titleBHighlight}
              </h1>
              <div>
                <p className="po-lede">{words.sources.lede(total)}</p>
                <div className="po-actions">
                  <SlabButton href="#catalog" tone="accent">
                    {copy.hero.ctaCatalog}
                  </SlabButton>
                  <SlabButton href={getHref} tone="line">
                    {copy.hero.ctaGet}
                  </SlabButton>
                </div>
              </div>
            </div>
            <DrumsPoster locale={locale} />
            <Fold label={words.longer} className="tp-longer">
              <p>
                {total} {copy.hero.lede.count} {copy.hero.lede.tail}
              </p>
            </Fold>
          </div>
        </section>

        <Band id="catalog" titleId="catalog-title">
          <BandHead
            id="catalog-title"
            title={withCount(copy.catalog.title, total)}
            lede={copy.catalog.lede}
          >
            <TextLink href={docs.sourceConfiguration}>
              {copy.catalog.action}
            </TextLink>
          </BandHead>
          <div className="mt-8">
            <SourceCatalogSection locale={locale} />
          </div>
        </Band>

        <Band titleId="categories-title" tone="accent">
          <BandHead id="categories-title" title={copy.categories.title} />
          <ul className="sr-kinds">
            {categoryBreakdown().map((entry) => (
              <li key={entry.category}>
                <b>{entry.count}</b>
                <h3>{entry.label}</h3>
                <p>{entry.description}</p>
              </li>
            ))}
          </ul>
        </Band>

        <Band titleId="capabilities-title">
          <BandHead
            id="capabilities-title"
            title={copy.capabilities.title}
            lede={copy.capabilities.lede}
          />
          <ul className="tp-points">
            {copy.capabilities.items.map((item) => (
              <li key={item.title}>
                <h3>{item.title}</h3>
                <div>
                  <p>{item.body}</p>
                  <TextLink href={item.href}>{item.hrefLabel}</TextLink>
                </div>
              </li>
            ))}
          </ul>
        </Band>

        <Band titleId="sources-cta-title" tone="ink">
          <BandHead
            id="sources-cta-title"
            title={`${copy.closing.titleLead} ${copy.closing.titleHighlight}`}
            lede={copy.closing.body}
          />
          <div className="po-actions">
            <SlabButton href={`${repoUrl}/issues/new`} tone="accent" external>
              {copy.closing.ctaPrimary}
            </SlabButton>
            <SlabButton href={`mailto:${contactEmail}`} tone="line">
              {copy.closing.ctaSecondary}
            </SlabButton>
          </div>
        </Band>
      </main>
    </>
  );
}
