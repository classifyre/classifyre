import type { TranslationKey } from "@/i18n";

/**
 * What the browser tab calls each page of a workspace, first match wins. A
 * detail page that announces its record (`useEntityDocumentTitle`) shows that
 * name instead. `route-titles.spec.ts` fails when a new page has no line here.
 */
const TITLES: [RegExp, TranslationKey][] = [
  [/^\/dashboard$/, "dashboard.title"],
  [/^\/data-products\/new$/, "dataProducts.actions.newProduct"],
  [/^\/data-products\/[^/]+\/metrics\/new$/, "dataProducts.metrics.add"],
  [
    /^\/data-products\/[^/]+\/metrics\/[^/]+\/edit$/,
    "dataProducts.metrics.edit",
  ],
  [/^\/data-products(\/|$)/, "dataProducts.storefront.title"],
  [/^\/assets$/, "nav.assets"],
  [/^\/assets\//, "assets.detail.title"],
  [/^\/query$/, "dataQuery.title"],
  [/^\/cases\/new(\/investigation)?$/, "cases.page.newCase"],
  [/^\/cases\/inquiries\/new$/, "investigations.page.newInquiry"],
  [/^\/cases(\/|$)/, "nav.cases"],
  [/^\/findings$/, "findings.title"],
  [/^\/findings\//, "findings.detail.title"],
  [/^\/sources$/, "sources.title"],
  [/^\/sources\/new$/, "sources.new.title"],
  [/^\/sources\/[^/]+\/edit$/, "sources.editSource"],
  [/^\/(sources|workflows)\/[^/]+\/scans\//, "scans.detail.title"],
  [/^\/sources\//, "sources.detail.title"],
  [/^\/workflows\/new$/, "workflows.new"],
  [/^\/workflows(\/|$)/, "workflows.title"],
  [/^\/detectors$/, "detectors.title"],
  [/^\/detectors\/new$/, "detectors.new.title"],
  [/^\/detectors\//, "detectors.detail.title"],
  [/^\/glossary(\/|$)/, "glossary.title"],
  [/^\/scans\//, "scans.detail.title"],
  [/^\/notifications$/, "notifications.title"],
  [/^\/settings$/, "settings.title"],
  [/^\/settings\/agents(\/|$)/, "nav.agents"],
  [/^\/settings\/ai(\/|$)/, "settings.tabs.ai"],
];

/** The title key of a workspace path (`/sources/new`), null when it has none. */
export function routeTitleKey(path: string): TranslationKey | null {
  return TITLES.find(([pattern]) => pattern.test(path))?.[1] ?? null;
}
