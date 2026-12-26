"use client";

import { ToneBadge } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import type { DataProductOutputPortDto } from "@/lib/data-products";
import {
  DataProductHealthPill,
  OutputPortTypeBadge,
} from "./data-product-badges";

/** How a port is doing, and whether its draft is ahead of what is live. */
export function PortBadges({ port }: { port: DataProductOutputPortDto }) {
  const { t } = useTranslation();
  return (
    <>
      <DataProductHealthPill status={port.runtimeStatus} />
      {port.portType === "external_table" && (
        <OutputPortTypeBadge
          portType={port.portType}
          byWorkflow={port.workflow !== null}
        />
      )}
      {port.isPublished && port.hasUnpublishedChanges && (
        <ToneBadge tone="changed">
          {t("dataProducts.ports.unpublishedChanges")}
        </ToneBadge>
      )}
      {port.isPublished && (
        <span className="font-mono text-[11px] text-muted-foreground">
          rev {port.revision}
        </span>
      )}
    </>
  );
}
