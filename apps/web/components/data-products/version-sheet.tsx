"use client";

import { useEffect, useRef, useState } from "react";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui/components/sheet";
import { AssetActivity } from "@/components/asset-activity";
import { useTranslation } from "@/hooks/use-translation";
import { DRAFT_VERSION } from "@/lib/data-product-paths";
import type {
  DataProductDto,
  DataProductOutputPortDto,
  DataProductVersionDto,
  DataProductVersionPortDto,
} from "@/lib/data-products";
import { formatDate } from "@/lib/date";
import {
  changedPorts,
  portChange,
  removedPorts,
  versionBefore,
} from "@/lib/product-versions";
import { VersionMetricChanges } from "./metrics/metric-words";
import {
  VersionPortContents,
  VersionStateBadge,
  useVersionReads,
} from "./version-parts";

/** A port's draft, told like a port of a published version. */
function draftPort(port: DataProductOutputPortDto): DataProductVersionPortDto {
  return {
    id: port.id,
    portName: port.portName,
    displayName: port.displayName,
    sqlName: null,
    assetId: null,
    sql: port.draft?.sql ?? null,
    // Known once it is published: reading them now would run the SQL.
    columns: [],
    inputs: (port.draft?.inputs ?? []).map(({ assetId, sqlName }) => ({
      assetId,
      sqlName,
    })),
  };
}

function DraftContents({ product }: { product: DataProductDto }) {
  return (
    <div className="space-y-4">
      {changedPorts(product).map((port) => (
        <VersionPortContents
          key={port.id}
          port={draftPort(port)}
          change={{
            kind: port.isPublished ? "changed" : "added",
            addedColumns: [],
            removedColumns: [],
          }}
        />
      ))}
    </div>
  );
}

/** Reads while it was the main version, and reads at its own address. */
function VersionActivity({
  product,
  version,
}: {
  product: DataProductDto;
  version: DataProductVersionDto;
}) {
  const { t } = useTranslation();
  const own = version.ports.flatMap((port) => port.assetId ?? []);
  const main = version.mainSince
    ? product.outputPorts.flatMap((port) => port.backingAssetId ?? [])
    : [];
  const parts = [
    own.length > 0 && {
      key: "own",
      title: t("dataProducts.versions.ownReads"),
      assetIds: own,
      since: null,
      until: null,
    },
    main.length > 0 && {
      key: "main",
      title: version.mainUntil
        ? t("dataProducts.versions.mainReads", {
            from: formatDate(version.mainSince),
            to: formatDate(version.mainUntil),
          })
        : t("dataProducts.versions.mainReadsNow", {
            from: formatDate(version.mainSince),
          }),
      assetIds: main,
      since: version.mainSince,
      until: version.mainUntil,
    },
  ].filter((part) => part !== false);
  if (parts.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("dataProducts.versions.neverServed")}
      </p>
    );
  }
  return (
    <div className="space-y-6">
      {parts.map((part) => (
        <section key={part.key} className="space-y-2">
          <h4 className="text-sm font-semibold">{part.title}</h4>
          <AssetActivity
            assetIds={part.assetIds}
            since={part.since}
            until={part.until}
          />
        </section>
      ))}
    </div>
  );
}

/** What was in a version and who read it, beside the table it is listed in. */
export function VersionSheet({
  product,
  openVersion,
  onClose,
  canViewActivity,
}: {
  product: DataProductDto;
  openVersion: string | null;
  onClose: () => void;
  canViewActivity: boolean;
}) {
  const { t } = useTranslation();
  const reads = useVersionReads();
  const [tab, setTab] = useState("contents");
  useEffect(() => setTab("contents"), [openVersion]);

  const isDraft =
    openVersion === DRAFT_VERSION && changedPorts(product).length > 0;
  const version =
    product.versions.find((one) => one.version === openVersion) ?? null;
  const open = isDraft || version !== null;
  // Keeps its content while it slides out.
  const last = useRef<{ isDraft: boolean; version: typeof version }>({
    isDraft: false,
    version: null,
  });
  if (open) last.current = { isDraft, version };
  const shown = open ? { isDraft, version } : last.current;
  const before = shown.version
    ? versionBefore(product.versions, shown.version)
    : null;
  const gone = shown.version ? removedPorts(shown.version, before) : [];

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        className="w-full overflow-y-auto sm:max-w-3xl"
        data-testid="dp-version-sheet"
      >
        <SheetHeader>
          <SheetTitle className="flex flex-wrap items-center gap-2">
            {shown.version
              ? `${product.name} v${shown.version.version}`
              : t("dataProducts.versions.next")}
            <VersionStateBadge
              state={shown.isDraft ? "draft" : (shown.version?.state ?? "")}
            />
          </SheetTitle>
          <SheetDescription>
            {(shown.version
              ? [
                  shown.version.changeSummary,
                  t("dataProducts.versions.publishedOn", {
                    when: formatDate(shown.version.publishedAt),
                    name: shown.version.publishedBy?.name ?? "—",
                  }),
                  reads(shown.version),
                ]
              : [t("dataProducts.versions.draftDesc")]
            )
              .filter(Boolean)
              .map((line) => (
                <span key={line} className="block">
                  {line}
                </span>
              ))}
          </SheetDescription>
        </SheetHeader>

        <div className="px-4 pb-6">
          {shown.isDraft && <DraftContents product={product} />}
          {shown.version && (
            <Tabs value={tab} onValueChange={setTab} className="gap-4">
              {canViewActivity && (
                <TabsList>
                  <TabsTrigger value="contents">
                    {t("dataProducts.versions.contents")}
                  </TabsTrigger>
                  <TabsTrigger
                    value="activity"
                    data-testid="dp-version-activity-tab"
                  >
                    {t("dataProducts.tabs.activity")}
                  </TabsTrigger>
                </TabsList>
              )}
              <TabsContent value="contents" className="space-y-4">
                {gone.length > 0 && (
                  <p className="text-xs text-destructive">
                    {t("dataProducts.versions.removedPorts", {
                      ports: gone.join(", "),
                    })}
                  </p>
                )}
                {shown.version.metricChanges.length > 0 && (
                  <VersionMetricChanges changes={shown.version.metricChanges} />
                )}
                {shown.version.ports.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    {t("dataProducts.versions.noPorts")}
                  </p>
                )}
                {shown.version.ports.map((port) => (
                  <VersionPortContents
                    key={port.id}
                    port={port}
                    change={before ? portChange(port, before) : undefined}
                  />
                ))}
              </TabsContent>
              {canViewActivity && (
                <TabsContent value="activity">
                  <VersionActivity product={product} version={shown.version} />
                </TabsContent>
              )}
            </Tabs>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
