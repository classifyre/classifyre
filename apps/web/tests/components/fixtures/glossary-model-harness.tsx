"use client";

import * as React from "react";
import { TooltipProvider } from "@workspace/ui/components";
import { MeaningMap } from "@/components/glossary/meaning-map/meaning-map";
import { TermProperties } from "@/components/glossary/model/term-properties";
import { OssieExportDialog } from "@/components/glossary/ossie-export-dialog";
import { TermEditorDialog } from "@/components/glossary/term-editor-dialog";
import { NamespaceProvider } from "@/components/namespace-provider";
import type { Term } from "@/lib/semantic-api";

function Page({ children }: { children: React.ReactNode }) {
  return (
    <NamespaceProvider slug="shop">
      <TooltipProvider>
        <div style={{ padding: 16 }}>{children}</div>
      </TooltipProvider>
    </NamespaceProvider>
  );
}

/** The map tab of the glossary; `?layout=model` opens the model. */
export function GlossaryMapHarness() {
  return (
    <Page>
      {/* No Tailwind here: a drawing without a height shows nothing. */}
      <style>{`[data-testid="model-canvas"] { height: 480px; }`}</style>
      <MeaningMap editable className="h-[640px]" />
    </Page>
  );
}

const CUSTOMER = {
  id: "customer",
  key: "customer",
  term: "Customer",
  kind: "CONCEPT",
  status: "APPROVED",
  modelKind: "OBJECT",
} as Term;

export function TermPropertiesHarness() {
  const [refresh, setRefresh] = React.useState(0);
  return (
    <Page>
      <TermProperties
        term={CUSTOMER}
        refreshKey={refresh}
        onChanged={() => setRefresh((now) => now + 1)}
      />
    </Page>
  );
}

export function TermEditorHarness() {
  return (
    <Page>
      <TermEditorDialog
        open
        term={null}
        onOpenChange={() => undefined}
        onSaved={() => undefined}
      />
    </Page>
  );
}

export function OssieExportHarness() {
  return (
    <Page>
      <OssieExportDialog open onOpenChange={() => undefined} />
    </Page>
  );
}
