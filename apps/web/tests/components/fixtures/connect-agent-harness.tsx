import * as React from "react";
import type { WorkflowDetailDto } from "@workspace/api-client";
import { NamespaceProvider } from "@/components/namespace-provider";
import { ConnectAgent } from "@/components/workflows/connect-agent";

export function ConnectAgentHarness({
  agentAccess = true,
}: {
  agentAccess?: boolean;
}) {
  const [workflow, setWorkflow] = React.useState({
    id: "w-1",
    name: "Totals",
    agentAccess,
  } as WorkflowDetailDto);
  return (
    <NamespaceProvider slug="shop">
      <ConnectAgent workflow={workflow} onStored={setWorkflow} />
    </NamespaceProvider>
  );
}
