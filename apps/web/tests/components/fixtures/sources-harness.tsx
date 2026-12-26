"use client";

import * as React from "react";
import { TooltipProvider } from "@workspace/ui/components";
import SourcesPage from "@/app/[locale]/[namespaceSlug]/(dashboard)/sources/page";
import { NamespaceProvider } from "@/components/namespace-provider";
import { ScansView } from "@/components/scans-view";

function Page({ children }: { children: React.ReactNode }) {
  return (
    <NamespaceProvider slug="shop">
      <TooltipProvider>
        <div style={{ width: 1240, padding: 16 }}>{children}</div>
      </TooltipProvider>
    </NamespaceProvider>
  );
}

export function SourcesPageHarness() {
  return (
    <Page>
      <SourcesPage />
    </Page>
  );
}

/** The Scans tab of one source's page. */
export function SourceScansHarness({ sourceId }: { sourceId: string }) {
  return (
    <Page>
      <ScansView sourceId={sourceId} />
    </Page>
  );
}
