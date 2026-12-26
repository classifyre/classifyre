import * as React from "react";
import { useLocation } from "@docusaurus/router";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import {
  autoRedirectTarget,
  detectBrowserLocale,
  readLocaleCookie,
} from "@site/src/lib/locale";

/**
 * Post-hydration language redirect for unprefixed URLs when the reader has
 * chosen a language before, or reads another one first in their browser.
 * Disabled in single-locale `docusaurus start` dev mode so `/de/` never 404-loops.
 */
export function LocaleRedirect() {
  const { pathname, search, hash } = useLocation();
  const { siteConfig } = useDocusaurusContext();
  const isDev = Boolean(siteConfig.customFields?.isDev);

  React.useEffect(() => {
    if (isDev || !pathname) return;
    const resolved = readLocaleCookie() ?? detectBrowserLocale();
    const target = autoRedirectTarget(pathname, resolved);
    if (!target) return;
    window.location.replace(`${target}${search}${hash}`);
  }, [isDev, pathname, search, hash]);

  return null;
}
