"use client";

import * as React from "react";
import { api, type AssistantParsedUpload } from "@workspace/api-client";
import { toast } from "sonner";
import type { AssistantPageBridge } from "@/components/assistant-workflow-types";
import type { useAssistantThreads } from "@/hooks/use-assistant-threads";
import { useTranslation } from "@/hooks/use-translation";
import { formatBytes, nextId } from "@/lib/assistant-transcript";

type Threads = ReturnType<typeof useAssistantThreads>;

/**
 * Files attached to the chat, so the assistant can read a spreadsheet the
 * person asks questions about. Not on pages with an uploader of their own.
 */
export function useAssistantUploads({
  bridge,
  uploadedFiles,
  threads,
}: {
  bridge: AssistantPageBridge | null;
  uploadedFiles: readonly AssistantParsedUpload[];
  threads: Pick<Threads, "setMessages" | "setUploadedFiles">;
}) {
  const { t } = useTranslation();
  const { setMessages, setUploadedFiles } = threads;
  const [uploadingFile, setUploadingFile] = React.useState(false);
  const uploadInputRef = React.useRef<HTMLInputElement | null>(null);

  const triggerUpload = React.useCallback(() => {
    uploadInputRef.current?.click();
  }, []);

  const handleFileUpload = React.useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) {
        return;
      }
      setUploadingFile(true);
      try {
        const parsed = await api.assistantParseUpload(file, file.name);
        setUploadedFiles((current) => [...current, parsed].slice(-5));
        setMessages((current) => [
          ...current,
          {
            id: nextId("assistant"),
            role: "assistant",
            content: t("assistant.reply.attached", {
              name: parsed.fileName,
              size: formatBytes(parsed.bytes),
              summary: parsed.summary,
            }),
          },
        ]);
        toast.success(t("assistant.toast.uploaded", { name: parsed.fileName }), {
          description: parsed.summary,
        });
      } catch (error) {
        toast.error(t("assistant.toast.uploadFailed"), {
          description:
            error instanceof Error
              ? error.message
              : t("assistant.toast.uploadFailedDetail"),
        });
      } finally {
        setUploadingFile(false);
      }
    },
    [setMessages, setUploadedFiles, t],
  );

  // Chat-side uploads exist so the assistant can read a spreadsheet you are
  // asking questions *about*. On a source page that is the wrong door: the
  // page's own uploader puts the file where the connector will find it.
  const supportsUpload =
    bridge?.contextKey !== "source.create" &&
    bridge?.contextKey !== "source.edit" &&
    bridge?.contextKey !== "data-product.create" &&
    bridge?.contextKey !== "data-product.edit";

  const formattedUploads = React.useMemo(
    () =>
      supportsUpload
        ? uploadedFiles.map((file, index) => ({
            id: `${file.fileName}-${index}`,
            label: `${file.fileName} · ${formatBytes(file.bytes)}`,
          }))
        : [],
    [supportsUpload, uploadedFiles],
  );

  return {
    uploadInputRef,
    uploadingFile,
    triggerUpload,
    handleFileUpload,
    supportsUpload,
    formattedUploads,
  };
}
