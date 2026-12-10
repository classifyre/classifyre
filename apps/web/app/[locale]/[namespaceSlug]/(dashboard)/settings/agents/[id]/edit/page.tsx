"use client";

import { Suspense } from "react";
import { Skeleton } from "@workspace/ui/components";
import { AgentEditorPage } from "@/components/agents/agent-editor-page";

export default function EditAgentPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-64 max-w-6xl" />}>
      <AgentEditorPage mode="edit" />
    </Suspense>
  );
}
