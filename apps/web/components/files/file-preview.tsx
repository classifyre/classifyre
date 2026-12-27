"use client";

import { useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import { Button, Skeleton } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import { downloadText } from "@/lib/download-text";

/** The text of a file before it is taken along; null while it loads. */
export function FilePreview({
  text,
  label,
}: {
  text: string | null;
  label: string;
}) {
  return text === null ? (
    <Skeleton className="h-64 w-full" />
  ) : (
    <pre
      // Scrolls with the keyboard as well.
      tabIndex={0}
      aria-label={label}
      data-testid="file-preview"
      className="max-h-[min(420px,40dvh)] min-w-0 overflow-auto rounded-[4px] border-2 border-border bg-muted/40 p-3 font-mono text-xs"
    >
      {text}
    </pre>
  );
}

/** Copy it, or keep it as a file. */
export function FileActions({
  text,
  fileName,
}: {
  text: string | null;
  fileName: string;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<string | null>(null);
  const isCopied = text !== null && copied === text;

  const copy = async () => {
    if (text === null) return;
    await navigator.clipboard.writeText(text);
    setCopied(text);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <>
      <Button
        variant="outline"
        onClick={() => void copy()}
        disabled={text === null}
      >
        {isCopied ? (
          <Check className="mr-1.5 size-4" aria-hidden />
        ) : (
          <Copy className="mr-1.5 size-4" aria-hidden />
        )}
        {t(isCopied ? "dataProducts.odps.copied" : "dataProducts.odps.copy")}
      </Button>
      <Button
        variant="outline"
        onClick={() => text !== null && downloadText(fileName, text)}
        disabled={text === null}
        data-testid="file-download"
        className="min-w-0 max-w-full"
      >
        <Download className="mr-1.5 size-4 shrink-0" aria-hidden />
        <span className="truncate">{fileName}</span>
      </Button>
    </>
  );
}
