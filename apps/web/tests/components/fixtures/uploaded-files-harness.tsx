"use client";

import * as React from "react";
import type { StoragePlaceDto } from "@workspace/api-client";
import { NamespaceProvider } from "@/components/namespace-provider";
import { SourceFiles } from "@/components/storage/source-files";
import { StoragePicker } from "@/components/storage/storage-picker";
import { useStorageChoice } from "@/components/storage/use-storage-choice";
import type { UploadedFileMetadata } from "@/components/uploaded-files";
import { NewWorkflowPage } from "@/components/workflows/new-workflow-page";

/** The uploaded files of a saved source. */
export function SourceFilesHarness({
  files = [],
}: {
  files?: UploadedFileMetadata[];
}) {
  const [stored, setStored] = React.useState(files);
  return (
    <NamespaceProvider slug="shop">
      <SourceFiles
        sourceId="src-1"
        existingFiles={stored}
        onFilesChange={setStored}
      />
    </NamespaceProvider>
  );
}

/** The picker by itself, showing what it handed on. */
export function StoragePickerHarness({
  value = null,
  area = "workflows",
}: {
  value?: StoragePlaceDto | null;
  area?: "uploads" | "workflows";
}) {
  const [place, setPlace] = React.useState(value);
  const storage = useStorageChoice({
    area,
    value: place,
    onChange: setPlace,
  });
  return (
    <NamespaceProvider slug="shop">
      <StoragePicker storage={storage} />
      <output data-testid="chosen">{place?.id ?? "none"}</output>
    </NamespaceProvider>
  );
}

export function NewWorkflowHarness() {
  return (
    <NamespaceProvider slug="shop">
      <NewWorkflowPage />
    </NamespaceProvider>
  );
}
