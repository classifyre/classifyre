"use client";

import { useMemo, useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components";
import { AuditEventList } from "@/components/audit-history";
import { assetResources } from "@/components/asset-activity";
import { PanelCard, panelHeadingClass } from "@/components/panel-card";
import { useTranslation } from "@/hooks/use-translation";
import type { DataProductDto } from "@/lib/data-products";

const ALL = "all";

/** Who did what with the product and every one of its ports. */
export function ProductActivityTab({ product }: { product: DataProductDto }) {
  const { t } = useTranslation();
  const [port, setPort] = useState(ALL);
  const live = product.outputPorts.filter((one) => one.backingAssetId);
  const resource = useMemo(() => {
    const ports = product.outputPorts.flatMap((one) =>
      one.backingAssetId && (port === ALL || port === one.id)
        ? [
            one.backingAssetId,
            // Older versions of it that have, or had, their own address.
            ...product.versions.flatMap((version) =>
              version.ports.flatMap((old) =>
                old.id === one.id ? (old.assetId ?? []) : [],
              ),
            ),
          ].flatMap(assetResources)
        : [],
    );
    return port === ALL ? [`data_product:${product.id}`, ...ports] : ports;
  }, [port, product]);

  return (
    <PanelCard className="space-y-3" data-testid="dp-activity">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className={panelHeadingClass}>{t("dataProducts.tabs.activity")}</h2>
          <p className="text-xs text-muted-foreground">
            {t("dataProducts.activity.description")}
          </p>
        </div>
        {live.length > 1 && (
          <Select value={port} onValueChange={setPort}>
            <SelectTrigger
              className="w-56"
              aria-label={t("dataProducts.activity.filter")}
              data-testid="dp-activity-port"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("dataProducts.activity.all")}</SelectItem>
              {live.map((one) => (
                <SelectItem key={one.id} value={one.id}>
                  {one.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      <AuditEventList filter={{ resource }} />
    </PanelCard>
  );
}
