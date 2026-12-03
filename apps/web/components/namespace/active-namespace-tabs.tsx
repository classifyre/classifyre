"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@workspace/api-client";
import { NamespaceTabs } from "@workspace/ui/components/namespace-tabs";

import { useTranslation } from "@/hooks/use-translation";
import { useNamespace } from "@/components/namespace-provider";
import { useActiveNamespaces } from "@/components/active-namespaces-provider";
import { useCanPruneWorkspaces } from "@/hooks/use-can-prune-workspaces";
import { forgetUnavailableWorkspaces } from "@/lib/recently-opened";
import { useUserScope } from "@/lib/user-scope";
import {
  currentNamespaceHref,
  filterExistingNamespaces,
  hrefInCurrentLocale,
  readActiveNamespaces,
  upsertActiveNamespace,
  type ActiveNamespace,
} from "@/lib/active-namespaces";

/**
 * Route-backed workspace tabs. Inactive workspaces are deliberately represented
 * only by their last URL; switching routes lets Next unmount the stale UI and
 * avoids background rendering, queries, and subscriptions.
 */
export function ActiveNamespaceTabs() {
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useTranslation();
  const { namespace, slug, displayName } = useNamespace();
  const { items, activate: remember, replace } = useActiveNamespaces();
  const current: ActiveNamespace = React.useMemo(
    () => ({
      id: namespace?.id ?? slug,
      slug,
      name: displayName,
      href: pathname,
    }),
    [displayName, namespace?.id, pathname, slug],
  );
  const visibleItems = React.useMemo(
    () => (items.length > 0 ? items : [current]),
    [current, items],
  );
  const deactivatingSlugRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (
      deactivatingSlugRef.current !== null &&
      deactivatingSlugRef.current !== current.slug
    ) {
      deactivatingSlugRef.current = null;
    }
  }, [current.slug]);

  React.useEffect(() => {
    if (deactivatingSlugRef.current === current.slug) return;
    remember({
      ...current,
      href: currentNamespaceHref(current.slug, pathname),
    });
  }, [current, pathname, remember]);

  React.useEffect(() => {
    const saveBeforeUnload = () => {
      if (deactivatingSlugRef.current === current.slug) return;
      remember({
        ...current,
        href: currentNamespaceHref(current.slug, pathname),
      });
    };
    window.addEventListener("pagehide", saveBeforeUnload);
    return () => {
      window.removeEventListener("pagehide", saveBeforeUnload);
      saveBeforeUnload();
    };
  }, [current, pathname, remember]);

  // A workspace deleted elsewhere (another window, the API), or no longer
  // shared with this person, leaves a tab that points at something they cannot
  // open. Reconcile the persisted strip against the registry — the same rule
  // as the "recently opened" row — once per person, and drop whatever is gone.
  // Failures keep the tabs untouched: a registry outage must not eat the strip.
  const scope = useUserScope();
  const canPrune = useCanPruneWorkspaces();
  const prunedForRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!scope || !canPrune || prunedForRef.current === scope) return;
    prunedForRef.current = scope;
    let cancelled = false;
    void (async () => {
      try {
        const namespaces = await api.namespaces.list();
        if (cancelled) return;
        const stored = readActiveNamespaces();
        const kept = filterExistingNamespaces(stored, namespaces);
        if (kept.length !== stored.length) replace(kept);
        forgetUnavailableWorkspaces(namespaces);
      } catch {
        // Keep the tabs as they are when the registry cannot be reached.
        prunedForRef.current = null;
      }
    })();
    return () => {
      cancelled = true;
      if (prunedForRef.current === scope) prunedForRef.current = null;
    };
  }, [canPrune, replace, scope]);

  const persistCurrentLocation = React.useCallback(() => {
    return remember({
      ...current,
      href: currentNamespaceHref(current.slug, pathname),
    });
  }, [current, pathname, remember]);

  // The workspace directory in the current language — closing the last tab
  // lands here instead of unprefixed English.
  const directoryRoot = React.useMemo(
    () => hrefInCurrentLocale(pathname, "/"),
    [pathname],
  );

  const activate = React.useCallback(
    (id: string) => {
      if (id === current.id) return;
      const next = persistCurrentLocation();
      const target = next.find((item) => item.id === id);
      if (target) router.push(hrefInCurrentLocale(pathname, target.href));
    },
    [current.id, pathname, persistCurrentLocation, router],
  );

  const close = React.useCallback(
    (id: string) => {
      const latest = upsertActiveNamespace(visibleItems, {
        ...current,
        href: currentNamespaceHref(current.slug, pathname),
      });
      const closedIndex = latest.findIndex((item) => item.id === id);
      if (closedIndex === -1) return;
      const next = latest.filter((item) => item.id !== id);
      replace(next);

      if (id !== current.id) return;
      deactivatingSlugRef.current = current.slug;
      const neighbor = next[closedIndex] ?? next[closedIndex - 1];
      router.push(
        neighbor ? hrefInCurrentLocale(pathname, neighbor.href) : directoryRoot,
      );
    },
    [current, directoryRoot, pathname, replace, router, visibleItems],
  );

  // After a bulk close, leave the strip on the anchor tab when the workspace
  // being viewed was among the closed ones.
  const afterBulkClose = React.useCallback(
    (next: ActiveNamespace[], anchorId: string) => {
      replace(next);
      if (next.some((item) => item.id === current.id)) return;
      deactivatingSlugRef.current = current.slug;
      const anchor = next.find((item) => item.id === anchorId);
      router.push(
        anchor ? hrefInCurrentLocale(pathname, anchor.href) : directoryRoot,
      );
    },
    [current.id, current.slug, directoryRoot, pathname, replace, router],
  );

  const closeOthers = React.useCallback(
    (id: string) => {
      const latest = upsertActiveNamespace(visibleItems, {
        ...current,
        href: currentNamespaceHref(current.slug, pathname),
      });
      const anchor = latest.find((item) => item.id === id);
      if (!anchor || latest.length < 2) return;
      afterBulkClose([anchor], id);
    },
    [afterBulkClose, current, pathname, visibleItems],
  );

  const closeToLeft = React.useCallback(
    (id: string) => {
      const latest = upsertActiveNamespace(visibleItems, {
        ...current,
        href: currentNamespaceHref(current.slug, pathname),
      });
      const anchorIndex = latest.findIndex((item) => item.id === id);
      if (anchorIndex <= 0) return;
      afterBulkClose(latest.slice(anchorIndex), id);
    },
    [afterBulkClose, current, pathname, visibleItems],
  );

  const closeToRight = React.useCallback(
    (id: string) => {
      const latest = upsertActiveNamespace(visibleItems, {
        ...current,
        href: currentNamespaceHref(current.slug, pathname),
      });
      const anchorIndex = latest.findIndex((item) => item.id === id);
      if (anchorIndex === -1 || anchorIndex >= latest.length - 1) return;
      afterBulkClose(latest.slice(0, anchorIndex + 1), id);
    },
    [afterBulkClose, current, pathname, visibleItems],
  );

  // A single open workspace needs no switcher; reclaim the strip's height.
  if (visibleItems.length < 2) return null;

  return (
    <NamespaceTabs
      items={visibleItems.map((item) => ({
        id: item.id,
        label: item.name,
        // Localized up front so "open in new tab" lands in the language the
        // operator is currently using, just like switching tabs does.
        href: hrefInCurrentLocale(pathname, item.href),
      }))}
      activeId={current.id}
      ariaLabel={t("workspaces.activeTabsLabel")}
      closeLabel={(item) => t("workspaces.closeTabAria", { name: item.label })}
      onActivate={activate}
      onClose={close}
      onCloseOthers={closeOthers}
      onCloseLeft={closeToLeft}
      onCloseRight={closeToRight}
      menuLabels={{
        openInNewTab: t("workspaces.openInNewTab"),
        close: () => t("workspaces.closeTab"),
        closeOthers: t("workspaces.closeOtherTabs"),
        closeLeft: t("workspaces.closeTabsToLeft"),
        closeRight: t("workspaces.closeTabsToRight"),
      }}
      data-testid="active-namespace-tabs"
    />
  );
}
