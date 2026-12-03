"use client";

import * as React from "react";
import {
  NamespaceTabs,
  type NamespaceTabItem,
} from "@workspace/ui/components/namespace-tabs";
import {
  ActiveNamespacesProvider,
  useActiveNamespaces,
} from "@/components/active-namespaces-provider";
import { currentNamespaceHref } from "@/lib/active-namespaces";
import { setUserScope } from "@/lib/user-scope";

const INITIAL_ITEMS: NamespaceTabItem[] = [
  { id: "alpha", label: "Alpha investigation", href: "/alpha" },
  { id: "beta", label: "Beta review", href: "/beta" },
];

export function NamespaceTabsHarness() {
  const [items, setItems] = React.useState(INITIAL_ITEMS);
  const [activeId, setActiveId] = React.useState("alpha");

  const close = (id: string) => {
    const index = items.findIndex((item) => item.id === id);
    const next = items.filter((item) => item.id !== id);
    setItems(next);
    if (id === activeId) {
      setActiveId(next[index]?.id ?? next[index - 1]?.id ?? "");
    }
  };

  const closeOthers = (id: string) => {
    const anchor = items.find((item) => item.id === id);
    if (!anchor || items.length < 2) return;
    setItems([anchor]);
    setActiveId(id);
  };

  const closeLeft = (id: string) => {
    const index = items.findIndex((item) => item.id === id);
    if (index <= 0) return;
    const next = items.slice(index);
    setItems(next);
    if (!next.some((item) => item.id === activeId)) setActiveId(id);
  };

  const closeRight = (id: string) => {
    const index = items.findIndex((item) => item.id === id);
    if (index === -1 || index >= items.length - 1) return;
    const next = items.slice(0, index + 1);
    setItems(next);
    if (!next.some((item) => item.id === activeId)) setActiveId(id);
  };

  return (
    <>
      <NamespaceTabs
        items={items}
        activeId={activeId}
        ariaLabel="Active workspaces"
        closeLabel={(item) => `Deactivate ${item.label}`}
        onActivate={setActiveId}
        onClose={close}
        onCloseOthers={closeOthers}
        onCloseLeft={closeLeft}
        onCloseRight={closeRight}
        menuLabels={{
          openInNewTab: "Open in new tab",
          close: () => "Close",
          closeOthers: "Close other tabs",
          closeLeft: "Close tabs to the left",
          closeRight: "Close tabs to the right",
        }}
      />
      <output data-testid="active-workspace">{activeId || "none"}</output>
    </>
  );
}

function ActiveNamespacesFlow() {
  const { items, activate } = useActiveNamespaces();
  const [route, setRoute] = React.useState<"directory" | "alpha" | "beta">(
    "directory",
  );

  if (route === "directory") {
    return (
      <>
        <button
          onClick={() => {
            activate({
              id: "alpha-id",
              slug: "alpha",
              name: "Alpha investigation",
              href: "/alpha",
            });
            window.history.replaceState(null, "", "/alpha");
            setRoute("alpha");
          }}
        >
          Open Alpha
        </button>
        <button
          onClick={() => {
            activate({
              id: "beta-id",
              slug: "beta",
              name: "Beta review",
              href: "/beta",
            });
            window.history.replaceState(null, "", "/beta");
            setRoute("beta");
          }}
        >
          Open Beta
        </button>
      </>
    );
  }

  return (
    <>
      <button
        onClick={() => {
          window.history.replaceState(null, "", "/");
          const active = items.find((item) => item.slug === route);
          if (active) {
            activate({
              ...active,
              href: currentNamespaceHref(active.slug, active.href),
            });
          }
          setRoute("directory");
        }}
      >
        Back to workspaces
      </button>
      <button
        onClick={() => {
          const alpha = items.find((item) => item.slug === "alpha");
          if (!alpha) return;
          window.history.replaceState(null, "", alpha.href);
          setRoute("alpha");
        }}
      >
        Switch to Alpha
      </button>
      <div aria-label="Remembered workspaces">
        {items.map((item) => (
          <span key={item.id} data-testid={`remembered-${item.slug}`}>
            {item.name}:{item.href}
          </span>
        ))}
      </div>
    </>
  );
}

export function ActiveNamespacesFlowHarness() {
  // The tabs are kept per person; the page learns who from the server.
  setUserScope("harness-user");
  return (
    <ActiveNamespacesProvider>
      <ActiveNamespacesFlow />
    </ActiveNamespacesProvider>
  );
}

const PINNED_ITEMS: NamespaceTabItem[] = [
  { id: "query", label: "SQL Query", closable: false },
  { id: "source:crm", label: "CRM DB", href: "/sources/crm" },
  { id: "asset:orders", label: "orders", href: "/assets/orders" },
];

export function PinnedNamespaceTabsHarness() {
  const [items, setItems] = React.useState(PINNED_ITEMS);
  const [activeId, setActiveId] = React.useState("query");

  const close = (id: string) => {
    const target = items.find((item) => item.id === id);
    if (!target || target.closable === false) return;
    const index = items.findIndex((item) => item.id === id);
    const next = items.filter((item) => item.id !== id);
    setItems(next);
    if (id === activeId) {
      setActiveId(next[index]?.id ?? next[index - 1]?.id ?? "query");
    }
  };

  const closeOthers = (id: string) => {
    setItems((current) =>
      current.filter((item) => item.id === id || item.closable === false),
    );
    setActiveId(id);
  };

  const closeLeft = (id: string) => {
    const index = items.findIndex((item) => item.id === id);
    if (index <= 0) return;
    const next = items.filter(
      (item, idx) => idx >= index || item.closable === false,
    );
    setItems(next);
    if (!next.some((item) => item.id === activeId)) setActiveId(id);
  };

  const closeRight = (id: string) => {
    const index = items.findIndex((item) => item.id === id);
    if (index === -1) return;
    const next = items.filter(
      (item, idx) => idx <= index || item.closable === false,
    );
    setItems(next);
    if (!next.some((item) => item.id === activeId)) setActiveId(id);
  };

  return (
    <>
      <NamespaceTabs
        items={items}
        activeId={activeId}
        ariaLabel="Query workspace tabs"
        closeLabel={(item) => `Close ${item.label}`}
        onActivate={setActiveId}
        onClose={close}
        onCloseOthers={closeOthers}
        onCloseLeft={closeLeft}
        onCloseRight={closeRight}
        menuLabels={{
          openInNewTab: "Open in new tab",
          close: () => "Close",
          closeOthers: "Close other tabs",
          closeLeft: "Close tabs to the left",
          closeRight: "Close tabs to the right",
        }}
      />
      <output data-testid="active-tab">{activeId}</output>
    </>
  );
}
