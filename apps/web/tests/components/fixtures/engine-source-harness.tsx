import * as React from "react";
import type {
  SourceResponseDto,
  WorkflowDetailDto,
} from "@workspace/api-client";
import { EngineSourceView } from "@/components/engine-source-view";
import { NamespaceProvider } from "@/components/namespace-provider";
import { SourcesTable } from "@/components/sources-table";
import { MakeDataProduct } from "@/components/workflows/make-data-product";
import { WorkflowFacts } from "@/components/workflows/workflow-facts";

/** A Spark source; without `address` as the API sends it to a viewer. */
export function EngineSourceHarness({ address }: { address?: string }) {
  return (
    <NamespaceProvider slug="shop">
      <EngineSourceView
        source={
          {
            id: "spark-1",
            name: "Analytics",
            type: "SPARK_CONNECT",
            config: address
              ? {
                  type: "SPARK_CONNECT",
                  required: { address, spark_version: "4.0" },
                }
              : { type: "SPARK_CONNECT" },
            createdAt: new Date("2026-12-01T10:00:00Z"),
          } as unknown as SourceResponseDto
        }
      />
    </NamespaceProvider>
  );
}

export function SourcesTableHarness() {
  return (
    <NamespaceProvider slug="shop">
      <SourcesTable />
    </NamespaceProvider>
  );
}

export function WorkflowFactsHarness({ onSpark }: { onSpark: boolean }) {
  return (
    <NamespaceProvider slug="shop">
      <WorkflowFacts
        workflow={
          {
            id: "w-1",
            sourceId: "s-1",
            engineSourceId: onSpark ? "spark-1" : null,
            engineName: onSpark ? "Analytics" : null,
            publishedAt: onSpark ? new Date("2026-12-24") : null,
            dataProducts: [],
          } as unknown as WorkflowDetailDto
        }
      />
    </NamespaceProvider>
  );
}

export function MakeDataProductHarness({
  builds,
}: {
  builds: WorkflowDetailDto["builds"];
}) {
  return (
    <NamespaceProvider slug="shop">
      <div>
        <MakeDataProduct
          workflow={{
            id: "w-1",
            outputs: [{ name: "orders" }, { name: "totals" }],
            builds,
            dataProducts: builds
              ? [
                  {
                    ...builds,
                    name: "Sales",
                    slug: "sales",
                    lifecycleStatus: "active",
                    portName: "orders",
                    output: "orders",
                    published: true,
                    publishOnFirstRun: false,
                  },
                ]
              : [],
            // As the client gives it where there is none.
            engineSourceId: undefined,
          }}
        />
      </div>
    </NamespaceProvider>
  );
}
