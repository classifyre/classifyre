"use client";

import * as React from "react";
import Link from "next/link";
import { Package, Plus } from "lucide-react";
import type { WorkflowDetailDto } from "@workspace/api-client";
import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import { useDataProductOptions } from "@/lib/data-products";
import { useNsPath } from "@/lib/ns-path";
import { sharePath } from "@/lib/workflow-ports";

/**
 * From a workflow that works to a Data Product: a new one, or one there is
 * that workflows build. A workflow builds one product, so with one it only
 * offers the tables that product does not share yet.
 */
export function MakeDataProduct({
  workflow,
}: {
  workflow: Pick<
    WorkflowDetailDto,
    "id" | "outputs" | "builds" | "dataProducts" | "engineSourceId"
  >;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const { id: workflowId, outputs, builds } = workflow;
  const [open, setOpen] = React.useState(false);
  const { data: options, loading } = useDataProductOptions(open);
  if (!outputs.length) return null;
  if (builds) {
    const shared = new Set(workflow.dataProducts.map(({ output }) => output));
    if (outputs.every(({ name }) => shared.has(name))) return null;
    return (
      <Button asChild size="sm" variant="outline" className="border-2">
        <Link
          href={href(sharePath({ workflowId, productId: builds.id }))}
          data-testid="workflow-share-more"
        >
          <Plus className="mr-1.5 size-4" aria-hidden />
          {t("workflows.products.shareMore")}
        </Link>
      </Button>
    );
  }
  const products =
    options?.editableProducts.filter((one) => one.buildKind === "workflow") ??
    [];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          className="border-2"
          data-testid="workflow-make-product"
        >
          <Package className="mr-1.5 size-4" aria-hidden />
          {t("workflows.products.make")}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-80 space-y-3 rounded-[4px] border-2 border-border p-3"
      >
        <p className="text-xs text-muted-foreground">
          {t("workflows.products.makeHint")}
        </p>
        <Button asChild size="sm" className="w-full">
          <Link
            href={href(
              sharePath({
                workflowId,
                // Left out, not null, by the client where there is none.
                spark: Boolean(workflow.engineSourceId),
              }),
            )}
            data-testid="workflow-new-product"
          >
            {t("workflows.products.makeNew")}
          </Link>
        </Button>
        <div className="space-y-1">
          <p className="text-xs font-medium">{t("workflows.products.addTo")}</p>
          {loading || !options ? (
            <p className="text-xs text-muted-foreground">
              {t(loading ? "common.loading" : "workflows.products.noneToAdd")}
            </p>
          ) : products.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {t("workflows.products.noneToAdd")}
            </p>
          ) : (
            <ul className="max-h-56 overflow-y-auto">
              {products.map(({ id, name }) => (
                <li key={id}>
                  <Link
                    href={href(sharePath({ workflowId, productId: id }))}
                    className="block truncate rounded-[3px] px-2 py-1.5 text-sm hover:bg-muted"
                    data-testid={`workflow-add-to-${id}`}
                  >
                    {name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
