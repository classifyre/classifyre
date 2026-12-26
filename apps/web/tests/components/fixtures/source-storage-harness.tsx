import * as React from "react";
import { NamespaceProvider } from "@/components/namespace-provider";
import type { StorageSourceType } from "@workspace/schemas/storage-sources";
import { SourceStorage } from "@/components/storage/source-storage";

export function SourceStorageHarness({
  type = "S3_COMPATIBLE_STORAGE",
}: {
  type?: StorageSourceType;
}) {
  return (
    <NamespaceProvider slug="shop">
      <div>
        <SourceStorage sourceId="s3-1" type={type} />
      </div>
    </NamespaceProvider>
  );
}
