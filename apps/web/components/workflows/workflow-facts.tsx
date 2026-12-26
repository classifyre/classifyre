"use client";

import Link from "next/link";
import { Package } from "lucide-react";
import type { WorkflowDetailDto } from "@workspace/api-client";
import { DataProductLifecycleBadge } from "@/components/data-products/data-product-badges";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";

const LINK = "text-foreground underline underline-offset-4";

/**
 * Below a workflow's name: what it runs on, and the way to its results. They
 * are kept in a source of their own, which the list of sources leaves out.
 */
export function WorkflowFacts({ workflow }: { workflow: WorkflowDetailDto }) {
  const { t } = useTranslation();
  const href = useNsPath();
  const canViewSources = useCan("source.view");
  const engine = workflow.engineSourceId;
  const engineName = workflow.engineName ?? t("workflows.runsOn.unknown");
  const results = [
    ["assets", t("sources.detail.tabAssets")],
    ["findings", t("sources.detail.tabFindings")],
    ["connections", t("sources.detail.tabConnections")],
  ] as const;
  const products = [
    ...new Map(workflow.dataProducts.map((one) => [one.id, one])).values(),
  ];
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span data-testid="workflow-engine">
        {t("workflows.runsOn.title")}:{" "}
        {!engine ? (
          "Classifyre"
        ) : canViewSources && workflow.engineName ? (
          <Link href={href(`/sources/${engine}`)} className={LINK}>
            {engineName}
          </Link>
        ) : (
          engineName
        )}
      </span>
      {workflow.publishedAt && canViewSources && (
        <span
          className="flex flex-wrap gap-x-2"
          data-testid="workflow-results-links"
        >
          {t("workflows.results")}:
          {results.map(([tab, label]) => (
            <Link
              key={tab}
              href={href(`/sources/${workflow.sourceId}?tab=${tab}`)}
              className={LINK}
            >
              {label}
            </Link>
          ))}
        </span>
      )}
      {products.length > 0 && (
        <span
          className="flex flex-wrap gap-x-2"
          data-testid="workflow-products"
        >
          {t("workflows.products.label")}:
          {products.map(({ id, name }) => (
            <Link key={id} href={href(`/data-products/${id}`)} className={LINK}>
              {name}
            </Link>
          ))}
        </span>
      )}
    </div>
  );
}

/** The Data Products that wait for this workflow's first run. */
export function WaitingProducts({
  workflow,
}: {
  workflow: Pick<WorkflowDetailDto, "dataProducts" | "results">;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const built = new Set(workflow.results.map(({ name }) => name));
  const waiting = workflow.dataProducts.filter(
    ({ output, published }) =>
      output !== null && !published && !built.has(output),
  );
  if (!waiting.length) return null;
  return (
    <ul className="space-y-2" data-testid="workflow-waiting-products">
      {waiting.map((product) => (
        <li
          key={`${product.id}/${product.portName}`}
          className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[4px] border-2 border-border bg-muted/40 px-3 py-2 text-sm"
        >
          <Package
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
          <span className="text-muted-foreground">
            {t("workflows.products.builds")}
          </span>
          <Link
            href={href(`/data-products/${product.id}`)}
            className="font-semibold underline underline-offset-4"
          >
            {product.name}
          </Link>
          <DataProductLifecycleBadge status={product.lifecycleStatus} />
          <span className="text-muted-foreground">
            {t(
              product.publishOnFirstRun
                ? "workflows.products.runPublish"
                : "workflows.products.run",
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
