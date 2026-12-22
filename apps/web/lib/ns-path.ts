"use client";

import * as React from "react";
import { getActiveNamespaceSlug } from "@workspace/api-client";
import { useOptionalNamespace } from "@/components/namespace-provider";
import { currentLocale, useLocale } from "@/lib/app-path";
import { withLocaleAndSlug } from "@/lib/ns-href";

/**
 * Prefix an absolute app path with the active namespace slug so links stay
 * inside the current workspace, and with the active locale so they stay in the
 * current language.
 *
 * **Event handlers only.** It resolves the slug from module state / the browser
 * URL, which is authoritative once the app is running but NOT during
 * server rendering, where a single module global is shared by every in-flight
 * request. For anything evaluated while rendering — a `href={...}` on a Link,
 * a variable that feeds one — use {@link useNsPath} instead.
 *
 * No-ops when there is no active namespace or when the path is not absolute.
 * Pass the workspace-relative path: a prefixed one would be prefixed again.
 */
export function nsPath(path: string): string {
  return withLocaleAndSlug(path, getActiveNamespaceSlug(), currentLocale());
}

/**
 * Render-safe {@link nsPath}: takes the slug from the namespace React context
 * and the locale from the route, both of which are per-request and therefore
 * correct under concurrent server rendering. Use this for every path built
 * during render.
 */
export function useNsPath(): (path: string) => string {
  const slug = useOptionalNamespace()?.slug;
  const locale = useLocale();
  return React.useCallback(
    (path: string) => withLocaleAndSlug(path, slug, locale),
    [slug, locale],
  );
}
