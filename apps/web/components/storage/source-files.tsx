"use client";

import * as React from "react";
import { api, type StoragePlaceDto } from "@workspace/api-client";
import { LoadFailed } from "@/components/load-failed";
import {
  UploadedFiles,
  type UploadedFileMetadata,
} from "@/components/uploaded-files";
import { useTranslation } from "@/hooks/use-translation";
import { StoragePicker } from "./storage-picker";
import { useStorageChoice, type StorageChoice } from "./use-storage-choice";

/** The uploaded files of a saved source, and where they are kept. */
export function SourceFiles({
  sourceId,
  ...files
}: {
  sourceId: string;
  existingFiles: UploadedFileMetadata[];
  onFilesChange?: (files: UploadedFileMetadata[]) => void;
  requireAtLeastOne?: boolean;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [place, setPlace] = React.useState<StoragePlaceDto | null>();
  const [failed, setFailed] = React.useState(false);
  const [asked, setAsked] = React.useState(0);
  React.useEffect(() => {
    let alive = true;
    setFailed(false);
    void (async () => {
      const source = await api.sources.sourcesControllerGetSource({
        id: sourceId,
      });
      const id = source.storagePlaceId;
      const next = id ? await api.storage.storageControllerGet({ id }) : null;
      if (alive) setPlace(next);
    })().catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [sourceId, asked]);
  const storage = useStorageChoice({
    area: "uploads",
    value: place,
    onChange: async (next) => {
      await api.sources.sourcesControllerUpdateSource({
        id: sourceId,
        updateSourceDto: { storagePlaceId: next?.id ?? null },
      });
      setPlace(next);
    },
  });
  if (failed) {
    return (
      <LoadFailed
        message={t("storage.loadFailed")}
        onRetry={() => setAsked((n) => n + 1)}
      />
    );
  }
  return (
    <FilesInStorage storage={storage} disabled={files.disabled}>
      <UploadedFiles
        sourceId={sourceId}
        needsStorage={storage.ready && !storage.possible}
        beforeUpload={async () => (await storage.ensure()) !== undefined}
        {...files}
      />
    </FilesInStorage>
  );
}

/** "Keep files in" above the files themselves. */
export function FilesInStorage({
  storage,
  disabled,
  children,
}: {
  storage: StorageChoice;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <h4 className="text-sm font-semibold">{t("storage.uploads.title")}</h4>
        <p className="text-xs text-muted-foreground">
          {t("storage.uploads.hint")}
        </p>
        <StoragePicker storage={storage} disabled={disabled} />
      </div>
      {children}
    </div>
  );
}
