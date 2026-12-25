import * as React from "react";
import { NamespaceProvider } from "@/components/namespace-provider";
import { SourceStorage } from "@/components/storage/source-storage";

export function SourceStorageHarness() {
  return (
    <NamespaceProvider slug="shop">
      <div>
        <SourceStorage sourceId="s3-1" />
      </div>
    </NamespaceProvider>
  );
}
