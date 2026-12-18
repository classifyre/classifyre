"use client";

import type { ReactNode } from "react";
import { PencilRuler, Table2 } from "lucide-react";
import { NamespaceTabs } from "@workspace/ui/components/namespace-tabs";
import { useTranslation } from "@/hooks/use-translation";
import type { DataProductOutputPortDto } from "@/lib/data-products";

/** The output ports of a product as a tab strip, the same wherever one is picked. */
export function OutputPortTabs({
  ports,
  activeId,
  onOpen,
  children,
}: {
  ports: readonly DataProductOutputPortDto[];
  activeId: string;
  onOpen: (port: DataProductOutputPortDto) => void;
  /** What can be done next to the tabs, e.g. adding a port. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex shrink-0 items-center gap-2 border-b bg-muted/35 px-2">
      <NamespaceTabs
        className="flex-1"
        items={ports.map((port) => ({
          id: port.id,
          label: port.isPublished
            ? port.portName
            : t("dataProducts.ports.draftTab", { name: port.portName }),
          title: port.sqlName,
          icon: port.isPublished ? (
            <Table2 className="size-3.5" />
          ) : (
            <PencilRuler className="size-3.5" />
          ),
          closable: false,
        }))}
        activeId={activeId}
        ariaLabel={t("dataProducts.tabs.ports")}
        closeLabel={(item) => item.label}
        onActivate={(id) => {
          const next = ports.find((port) => port.id === id);
          if (next && id !== activeId) onOpen(next);
        }}
        onClose={() => undefined}
        data-testid="dp-port-tabs"
      />
      {children}
    </div>
  );
}
