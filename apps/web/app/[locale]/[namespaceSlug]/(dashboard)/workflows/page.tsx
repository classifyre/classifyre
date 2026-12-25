import { Suspense } from "react";
import { WorkflowsPage } from "@/components/workflows/workflows-page";

export default function Page() {
  // The list reads its filters from the address.
  return (
    <Suspense>
      <WorkflowsPage />
    </Suspense>
  );
}
