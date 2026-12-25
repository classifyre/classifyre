"use client";

import { copyText } from "@workspace/ui/lib/copy-text";
import * as React from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Terminal,
} from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";

export type TestConnectionStatus = "loading" | "success" | "error";

interface TestConnectionDialogProps {
  open: boolean;
  status: TestConnectionStatus;
  message: string;
  logs?: string[];
  startedAt?: string | null;
  onCancel?: () => void;
  onOpenChange: (open: boolean) => void;
}

function classifyLogLine(line: string): string {
  if (
    line.startsWith("[error]") ||
    /\b(ERROR|CRITICAL|FATAL|FAILURE|Traceback)\b/.test(line)
  ) {
    return "text-red-400";
  }
  if (line.startsWith("[result] SUCCESS") || /\bSUCCESS\b/.test(line)) {
    return "text-emerald-400";
  }
  if (line.startsWith("[k8s]")) {
    return "text-sky-300";
  }
  if (line.startsWith("[api]") || line.startsWith("[ui]")) {
    return "text-zinc-400";
  }
  if (/\bWARNING\b/.test(line)) {
    return "text-amber-300";
  }
  return "text-zinc-100";
}

export function TestConnectionDialog({
  open,
  status,
  message,
  logs = [],
  startedAt,
  onCancel,
  onOpenChange,
}: TestConnectionDialogProps) {
  const { t } = useTranslation();
  const isLoading = status === "loading";
  const logViewportRef = React.useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = React.useRef(true);
  const [copied, setCopied] = React.useState(false);
  const [elapsedSeconds, setElapsedSeconds] = React.useState(0);

  React.useEffect(() => {
    if (!open || !isLoading) return;
    const originMs = startedAt ? Date.parse(startedAt) : Date.now();
    const start = Number.isFinite(originMs) ? originMs : Date.now();
    const update = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    };
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [open, isLoading, startedAt]);

  React.useEffect(() => {
    const el = logViewportRef.current;
    if (!el || !stickToBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [logs.length, open]);

  const handleScroll = () => {
    const el = logViewportRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom < 24;
  };

  const handleCopyLogs = async () => {
    if (logs.length === 0) return;
    if (!(await copyText(logs.join("\n")))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const titleByStatus: Record<TestConnectionStatus, string> = {
    loading: t("sources.testConnection.titleTesting"),
    success: t("sources.testConnection.titleOk"),
    error: t("sources.testConnection.titleError"),
  };

  const descriptionByStatus: Record<TestConnectionStatus, string> = {
    loading: t("sources.testConnection.descTesting"),
    success: t("sources.testConnection.descOk"),
    error: t("sources.testConnection.descError"),
  };

  const handleActionClick = () => {
    if (isLoading) {
      if (onCancel) {
        onCancel();
      } else {
        onOpenChange(false);
      }
      return;
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="rounded-[6px] border-2 border-border sm:max-w-2xl"
        data-test-status={status}
      >
        <DialogHeader className="gap-2 text-left">
          <div className="flex items-center gap-2 pr-6">
            {status === "loading" ? (
              <Loader2 className="h-5 w-5 shrink-0 animate-spin text-muted-foreground" />
            ) : status === "success" ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-green-600" />
            ) : (
              <AlertCircle className="h-5 w-5 shrink-0 text-destructive" />
            )}
            <DialogTitle>{titleByStatus[status]}</DialogTitle>
            {isLoading && (
              <span className="ml-auto rounded border border-border/40 bg-muted/50 px-2 py-0.5 font-mono text-xs text-muted-foreground">
                {elapsedSeconds}s
              </span>
            )}
          </div>
          <DialogDescription>{descriptionByStatus[status]}</DialogDescription>
        </DialogHeader>

        <div
          className={cn(
            "max-h-32 overflow-y-auto rounded-[4px] border-2 border-border/15 bg-muted/30 p-3 text-sm whitespace-pre-wrap break-words",
            status === "error" && "border-destructive/30 bg-destructive/5",
            status === "success" && "border-green-600/30 bg-green-600/5",
          )}
          data-testid="test-connection-status"
          data-status={status}
        >
          {message}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Terminal className="h-3.5 w-3.5" />
              <span>{t("sources.testConnection.logsTitle")}</span>
              {logs.length > 0 && (
                <span className="font-mono text-[11px] opacity-75">
                  ({logs.length})
                </span>
              )}
            </div>
            {logs.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs"
                onClick={() => void handleCopyLogs()}
                data-testid="btn-test-connection-copy-logs"
              >
                {copied ? (
                  <>
                    <Check className="mr-1 h-3 w-3" />
                    {t("sources.testConnection.logsCopied")}
                  </>
                ) : (
                  <>
                    <Copy className="mr-1 h-3 w-3" />
                    {t("sources.testConnection.copyLogs")}
                  </>
                )}
              </Button>
            )}
          </div>

          <div
            ref={logViewportRef}
            onScroll={handleScroll}
            className="max-h-64 min-h-28 overflow-y-auto rounded-[4px] border-2 border-border/30 bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-zinc-100"
            data-testid="test-connection-logs"
          >
            {logs.length === 0 ? (
              <span className="text-zinc-500">
                {t("sources.testConnection.logsEmpty")}
              </span>
            ) : (
              logs.map((line, index) => (
                <div
                  key={`${index}-${line.slice(0, 24)}`}
                  className={cn(
                    "whitespace-pre-wrap break-all",
                    classifyLogLine(line),
                  )}
                >
                  {line}
                </div>
              ))
            )}
          </div>
        </div>

        <DialogFooter className="sm:items-center sm:justify-end">
          {isLoading && (
            <span className="mr-auto text-xs text-muted-foreground">
              {t("sources.testConnection.wait")}
            </span>
          )}
          <Button
            type="button"
            variant={isLoading ? "destructive" : "default"}
            onClick={handleActionClick}
            className={cn(
              "rounded-[4px] border-2 border-border",
              !isLoading && "bg-black text-white hover:bg-black/90",
            )}
            data-testid={
              isLoading
                ? "btn-test-connection-cancel"
                : "btn-test-connection-close"
            }
          >
            {isLoading
              ? t("sources.testConnection.cancel")
              : t("sources.testConnection.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
