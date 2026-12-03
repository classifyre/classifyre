"use client";

import * as React from "react";

import {
  activeNamespacesStorageKey,
  normalizeActiveNamespaces,
  readActiveNamespaces,
  removeActiveNamespaceFromItems,
  updateActiveNamespaceInItems,
  upsertActiveNamespace,
  writeActiveNamespaces,
  type ActiveNamespace,
} from "@/lib/active-namespaces";
import { useUserScope } from "@/lib/user-scope";

interface ActiveNamespacesContextValue {
  items: ActiveNamespace[];
  activate: (namespace: ActiveNamespace) => ActiveNamespace[];
  replace: (items: ActiveNamespace[]) => void;
  removeBySlug: (slug: string) => void;
  update: (
    namespace: Pick<ActiveNamespace, "id" | "slug" | "name">,
    previousSlug: string,
  ) => void;
}

const ActiveNamespacesContext =
  React.createContext<ActiveNamespacesContextValue | null>(null);

/**
 * Keeps the lightweight active-workspace records alive across dashboard ↔
 * directory route changes. localStorage restores them across reloads; React
 * context is authoritative while this app window is open.
 */
export function ActiveNamespacesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [items, setItems] = React.useState<ActiveNamespace[]>([]);
  const itemsRef = React.useRef(items);

  const replace = React.useCallback((next: ActiveNamespace[]) => {
    const normalized = normalizeActiveNamespaces(next);
    itemsRef.current = normalized;
    setItems(normalized);
    writeActiveNamespaces(normalized);
  }, []);

  // The tabs are the signed-in person's own: they are loaded once we know who
  // that is, and a visitor's are separate from everyone else's.
  const scope = useUserScope();
  React.useEffect(() => {
    if (!scope) return;
    // Tabs opened while the lookup was still out go in with the stored ones.
    const stored = itemsRef.current.reduce(
      (all, item) => upsertActiveNamespace(all, item),
      readActiveNamespaces(),
    );
    itemsRef.current = stored;
    setItems(stored);
    writeActiveNamespaces(stored);

    const onStorage = (event: StorageEvent) => {
      if (event.key !== activeNamespacesStorageKey()) return;
      const next = readActiveNamespaces();
      itemsRef.current = next;
      setItems(next);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [scope]);

  const activate = React.useCallback(
    (namespace: ActiveNamespace) => {
      const current =
        itemsRef.current.length > 0 ? itemsRef.current : readActiveNamespaces();
      const next = upsertActiveNamespace(current, namespace);
      replace(next);
      return next;
    },
    [replace],
  );

  const removeBySlug = React.useCallback(
    (slug: string) => {
      const current =
        itemsRef.current.length > 0 ? itemsRef.current : readActiveNamespaces();
      replace(removeActiveNamespaceFromItems(current, slug));
    },
    [replace],
  );

  const update = React.useCallback(
    (
      namespace: Pick<ActiveNamespace, "id" | "slug" | "name">,
      previousSlug: string,
    ) => {
      const current =
        itemsRef.current.length > 0 ? itemsRef.current : readActiveNamespaces();
      replace(updateActiveNamespaceInItems(current, namespace, previousSlug));
    },
    [replace],
  );

  const value = React.useMemo<ActiveNamespacesContextValue>(
    () => ({ items, activate, replace, removeBySlug, update }),
    [activate, items, removeBySlug, replace, update],
  );

  return (
    <ActiveNamespacesContext.Provider value={value}>
      {children}
    </ActiveNamespacesContext.Provider>
  );
}

export function useActiveNamespaces(): ActiveNamespacesContextValue {
  const context = React.useContext(ActiveNamespacesContext);
  if (!context) {
    throw new Error(
      "useActiveNamespaces must be used within ActiveNamespacesProvider",
    );
  }
  return context;
}
