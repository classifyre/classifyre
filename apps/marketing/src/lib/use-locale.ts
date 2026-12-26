import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { siteLocale, type Locale } from "./locale";

/** The language of the page: the one a post names, or else the one being built. */
export function useLocale(given?: Locale): Locale {
  const { i18n } = useDocusaurusContext();
  return given ?? siteLocale(i18n.currentLocale);
}
