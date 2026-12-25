import * as React from "react";
import { NamespaceProvider } from "@/components/namespace-provider";
import {
  SourceScanPage,
  WorkflowScanPage,
} from "@/components/scans/scan-pages";

export function SourceScanHarness() {
  return (
    <NamespaceProvider slug="shop">
      <SourceScanPage sourceId="crm" scanId="scan-2" />
    </NamespaceProvider>
  );
}

export function WorkflowScanHarness() {
  return (
    <NamespaceProvider slug="shop">
      <WorkflowScanPage workflowId="w-1" scanId="scan-2" />
    </NamespaceProvider>
  );
}
