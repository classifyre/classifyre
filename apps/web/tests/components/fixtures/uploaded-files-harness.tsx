"use client";

import * as React from "react";
import { ServerConfigContext } from "@/components/server-config-provider";
import {
  UploadedFiles,
  type UploadedFileMetadata,
} from "@/components/uploaded-files";
import type { FileUploadsDisabledReason } from "@/lib/server-config";

export function UploadedFilesHarness({
  fileUploadsEnabled,
  fileUploadsDisabledReason = null,
  existingFiles = [],
}: {
  fileUploadsEnabled: boolean;
  fileUploadsDisabledReason?: FileUploadsDisabledReason | null;
  existingFiles?: UploadedFileMetadata[];
}) {
  return (
    <ServerConfigContext.Provider
      value={{
        logsPersisted: fileUploadsEnabled,
        fileUploadsEnabled,
        fileUploadsDisabledReason,
      }}
    >
      <UploadedFiles existingFiles={existingFiles} />
    </ServerConfigContext.Provider>
  );
}
