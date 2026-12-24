"use client";

import Link from "next/link";
import type { WorkflowDetailDto } from "@workspace/api-client";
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
    </div>
  );
}
