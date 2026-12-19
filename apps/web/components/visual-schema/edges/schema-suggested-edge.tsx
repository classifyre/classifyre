"use client";

import * as React from "react";
import { BaseEdge, getSmoothStepPath, type EdgeProps } from "@xyflow/react";
import { Plus, X } from "lucide-react";
import { EdgeLabel } from "@workspace/case-board/components/edge-label";
import { useTranslation } from "@/hooks/use-translation";
import type { SchemaSuggestedFlowEdge } from "../types";

/** A link the canvas found: dashed, with a yes and a no, until it is answered. */
export const SchemaSuggestedEdge = React.memo(function SchemaSuggestedEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: EdgeProps<SchemaSuggestedFlowEdge>) {
  const { t } = useTranslation();
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 6,
    offset: 24,
  });
  if (!data) return null;
  const { link } = data;
  const columns = `${link.left.column} = ${link.right.column}`;
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={{
          stroke: "var(--cb-select)",
          strokeWidth: 1.75,
          strokeDasharray: "7 5",
        }}
      />
      <EdgeLabel x={labelX} y={labelY} interactive>
        <div
          className="flex items-center rounded-xs border border-dashed border-[var(--cb-select)] bg-card font-mono text-[10px] text-foreground"
          data-testid="schema-suggested-link"
        >
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              data.onAccept(link);
            }}
            className="flex cursor-pointer items-center gap-1 px-1.5 py-0.5 hover:bg-muted"
            aria-label={t("visualSchema.suggested.linkOne", { columns })}
            title={t("visualSchema.suggested.linkOne", { columns })}
          >
            <Plus className="size-2.5" aria-hidden />
            {columns}
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              data.onDismiss(link);
            }}
            className="cursor-pointer p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label={t("visualSchema.suggested.dismissOne", { columns })}
            title={t("visualSchema.suggested.dismissOne", { columns })}
          >
            <X className="size-2.5" aria-hidden />
          </button>
        </div>
      </EdgeLabel>
    </>
  );
});
