"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { copyText } from "@workspace/ui/lib/copy-text";
import { useTranslation } from "@/hooks/use-translation";

const SHOWN_MS = 1500;

/** Copies a text, and says so for a moment: on the button, and in a toast. */
export function useCopy() {
  const { t } = useTranslation();
  const [copied, setCopied] = React.useState(false);
  React.useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async (text: string) => {
    if (await copyText(text)) {
      setCopied(true);
      toast.success(t("connect.mcp.copied"));
    } else {
      toast.error(t("connect.mcp.copyFailed"));
    }
  };
  return { copied, copy };
}

/** Something to paste elsewhere: what it is for, the text, and a copy button beside it. */
export function CopyBlock({
  label,
  text,
  testId,
}: {
  label: string;
  text: string;
  testId?: string;
}) {
  const { t } = useTranslation();
  const { copied, copy } = useCopy();
  const name = t("connect.mcp.copy", { label });
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium">{label}</p>
      <div className="flex items-start gap-1 rounded-[4px] border border-border bg-muted/40 py-1 pl-3 pr-1">
        <code
          className="min-w-0 flex-1 whitespace-pre-wrap py-1 font-mono text-xs [overflow-wrap:anywhere]"
          data-testid={testId}
        >
          {text}
        </code>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7 shrink-0 rounded-[4px]"
          onClick={() => void copy(text)}
          aria-label={name}
          title={name}
        >
          {copied ? (
            <Check className="size-3.5" aria-hidden />
          ) : (
            <Copy className="size-3.5" aria-hidden />
          )}
        </Button>
      </div>
    </div>
  );
}
