import * as React from "react";
import type { WorkflowDetailDto } from "@workspace/api-client";
import { NamespaceProvider } from "@/components/namespace-provider";
import { WorkflowScans } from "@/components/workflows/workflow-scans";

export function WorkflowScansHarness({
  published = true,
  disabled = false,
}: {
  published?: boolean;
  disabled?: boolean;
}) {
  return (
    <NamespaceProvider slug="shop">
      <WorkflowScans
        workflow={
          {
            id: "w-1",
            name: "Totals",
            sourceId: "s-1",
            publishedAt: published ? new Date("2026-12-24") : null,
          } as WorkflowDetailDto
        }
        disabled={disabled}
      />
    </NamespaceProvider>
  );
}
