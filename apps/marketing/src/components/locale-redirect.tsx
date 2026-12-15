import * as React from "react";
import { useLocation } from "@docusaurus/router";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import {
  autoRedirectTarget,
  detectBrowserLanguage,
  localeToLanguage,
  readLocaleCookie,
} from "@site/src/lib/locale";

/**
 * Post-hydration language redirect for unprefixed URLs when the user has
 * an explicit `NEXT_LOCALE=de` cookie or German browser preference.
 * Disabled in single-locale `docusaurus start` dev mode so `/de/` never 404-loops.
 */
export function LocaleRedirect() {
  const { pathname, search, hash } = useLocation();
  const { siteConfig } = useDocusaurusContext();
  const isDev = Boolean(siteConfig.customFields?.isDev);

  React.useEffect(() => {
    if (isDev || !pathname) return;
    const cookie = readLocaleCookie();
    const resolved =
      cookie != null ? localeToLanguage(cookie) : detectBrowserLanguage();
    const target = autoRedirectTarget(pathname, resolved);
    if (!target) return;
    window.location.replace(`${target}${search}${hash}`);
  }, [isDev, pathname, search, hash]);

  return null;
}
