import { en, getSite } from "@site/src/content/site";
import type { Locale } from "@site/src/lib/locale";

export type ShowcaseCategoryId = keyof typeof en.categories;

export const SHOWCASE_CATEGORIES = Object.keys(
  en.categories,
) as ShowcaseCategoryId[];

export function getCategoryLabel(id: string, locale: Locale): string {
  return getSite(locale).categories[id as ShowcaseCategoryId]?.label ?? id;
}

export function getCategoryDescription(id: string, locale: Locale): string {
  return (
    getSite(locale).categories[id as ShowcaseCategoryId]?.description ?? ""
  );
}
