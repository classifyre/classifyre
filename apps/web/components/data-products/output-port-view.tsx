"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileCode2, PencilRuler, Trash2 } from "lucide-react";
import { Alert, AlertDescription, Button } from "@workspace/ui/components";
import { QueryAssetTab } from "@/components/data-query/query-asset-tab";
import { WorkbenchObjectShell } from "@/components/data-query/workbench-subtabs";
import { useTranslation } from "@/hooks/use-translation";
import { editPath } from "@/lib/data-product-paths";
import { useNsPath } from "@/lib/ns-path";
import type { PortView } from "@/lib/data-product-paths";
import type {
  DataProductDto,
  DataProductOutputPortDto,
} from "@/lib/data-products";
import {
  catalogTableFor,
  fetchCatalog,
  type QueryCatalog,
  type QueryCatalogSource,
  type QueryCatalogTable,
} from "@/lib/data-query";
import { inputsOfPort } from "@/lib/product-canvas-layout";
import { OutputPortDefinitionCard, OutputPortInputsCard } from "./output-port-cards";
import { PortBadges } from "./port-badges";

/** A port nobody lets this person query is not in their catalog. */
function lockedTable(
  product: DataProductDto,
  port: DataProductOutputPortDto,
  assetId: string,
): QueryCatalogTable {
  return {
    assetId,
    sourceId: "",
    name: port.sqlName,
    schema: product.slug,
    table: port.portName,
    sqlName: port.sqlName,
    queryable: true,
    canQuery: false,
    columns: port.columns.map((column) => ({
      name: column.name,
      type: column.type,
    })),
  };
}

const NO_SOURCE: QueryCatalogSource = {
  id: "",
  name: "",
  type: "DATA_PRODUCT",
  sqlName: "products",
  queryable: true,
  tables: [],
};

/**
 * An output port the way Query data opens a table: its rows, columns,
 * definition, governance and connections. Access is not here: it is given on
 * the product.
 */
export function OutputPortView({
  product,
  port,
  view,
  onViewChange,
  onOpenAccess,
  onRemove,
  onChanged,
  busy,
}: {
  product: DataProductDto;
  port: DataProductOutputPortDto;
  view: PortView;
  onViewChange: (view: PortView) => void;
  onOpenAccess: () => void;
  onRemove: () => void;
  onChanged: () => void;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const router = useRouter();
  const [catalog, setCatalog] = useState<QueryCatalog | null>(null);
  const [loaded, setLoaded] = useState(false);

  const loadCatalog = useCallback(() => {
    fetchCatalog()
      .then(setCatalog)
      .catch(() => setCatalog(null))
      .finally(() => setLoaded(true));
  }, []);
  useEffect(loadCatalog, [loadCatalog]);

  const assetId = port.isPublished ? port.backingAssetId : null;
  const known = assetId ? catalogTableFor(catalog, assetId) : null;
  const table = useMemo(
    () =>
      assetId ? (known ?? lockedTable(product, port, assetId)) : null,
    [assetId, known, product, port],
  );
  const source =
    catalog?.sources.find((one) => one.id === table?.sourceId) ?? NO_SOURCE;

  const actions = product.canEdit ? (
    <>
      <Button size="sm" variant="outline" asChild>
        <Link
          href={href(editPath(product, port))}
          data-testid={`dp-open-builder-${port.portName}`}
        >
          <PencilRuler className="mr-1.5 size-3.5" aria-hidden />
          {t("dataProducts.builder.open")}
        </Link>
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={busy}
        onClick={onRemove}
        aria-label={t("dataProducts.ports.remove", { name: port.sqlName })}
        title={t("dataProducts.ports.remove", { name: port.sqlName })}
        data-testid="dp-remove-port-btn"
      >
        <Trash2 className="size-3.5 text-destructive" aria-hidden />
      </Button>
    </>
  ) : null;

  return (
    <div className="space-y-3" data-testid={`dp-port-${port.portName}`}>
      {port.unavailableWhy && (
        <Alert variant="destructive">
          <AlertDescription>{port.unavailableWhy}</AlertDescription>
        </Alert>
      )}
      <div className="h-[calc(100dvh-9rem)] min-h-[560px] overflow-hidden rounded-[4px] border-2 border-border bg-background">
        {!table ? (
          <WorkbenchObjectShell
            icon={<FileCode2 className="size-4" />}
            title={port.displayName}
            sqlName={port.sqlName}
            badges={<PortBadges port={port} />}
            actions={actions}
            activeTab="definition"
            onTabChange={() => undefined}
            tabs={[
              {
                value: "definition",
                label: t("dataQuery.objectView.subtabs.definition"),
                icon: <FileCode2 className="h-3.5 w-3.5" />,
                testId: "port-draft-definition",
                content: (
                  <div className="space-y-4">
                    <OutputPortDefinitionCard product={product} port={port} />
                    <OutputPortInputsCard inputs={inputsOfPort(port)} />
                  </div>
                ),
              },
            ]}
          />
        ) : (
          loaded && (
            <QueryAssetTab
              key={table.assetId}
              table={table}
              source={source}
              view={view}
              onViewChange={(next) => onViewChange(next as PortView)}
              onEditInQuery={(sql) =>
                router.push(href(`/query?sql=${encodeURIComponent(sql)}`))
              }
              onOpenSource={() => undefined}
              onReloadCatalog={loadCatalog}
              inProduct={{ product, port, actions, onChanged, onOpenAccess }}
            />
          )
        )}
      </div>
    </div>
  );
}
