import * as React from "react";
import Admonition from "@theme/Admonition";
import DocusaurusTabs from "@theme/Tabs";
import TabItem from "@theme/TabItem";

type CalloutType = "default" | "info" | "warning" | "error" | "important";

const ADMONITION_MAP: Record<
  CalloutType,
  "note" | "tip" | "info" | "warning" | "danger"
> = {
  default: "note",
  info: "info",
  warning: "warning",
  error: "danger",
  important: "tip",
};

export function Callout({
  type = "default",
  children,
}: {
  type?: CalloutType;
  emoji?: React.ReactNode;
  children: React.ReactNode;
}) {
  const admonitionType = ADMONITION_MAP[type] ?? "info";
  return <Admonition type={admonitionType}>{children}</Admonition>;
}

export function Steps({ children }: { children: React.ReactNode }) {
  return <div className="classifyre-steps">{children}</div>;
}

function TabPanel({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

type TabsItem = string | { label: string; disabled?: boolean };

function slugifyTab(label: string, idx: number): string {
  const base = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return base || `tab-${idx}`;
}

export function Tabs({
  items,
  defaultIndex = 0,
  storageKey,
  children,
}: {
  items: TabsItem[];
  defaultIndex?: number;
  storageKey?: string;
  children: React.ReactNode;
}) {
  const panels = React.Children.toArray(children).filter((child) =>
    React.isValidElement(child),
  );
  const normalized = items.map((item, idx) => {
    const label = typeof item === "string" ? item : item.label;
    return {
      label,
      value: slugifyTab(label, idx),
    };
  });
  const defaultValue = normalized[defaultIndex]?.value ?? normalized[0]?.value;

  return (
    <DocusaurusTabs
      defaultValue={defaultValue}
      groupId={storageKey}
      values={normalized}
    >
      {normalized.map((tab, idx) => (
        <TabItem key={tab.value} value={tab.value} label={tab.label}>
          {panels[idx] ?? null}
        </TabItem>
      ))}
    </DocusaurusTabs>
  );
}

Tabs.Tab = TabPanel;
