"use client";

import * as React from "react";
import { Alert, AlertDescription, Button } from "@workspace/ui/components";
import { STATUS_TONE } from "@workspace/ui/lib/status-tone";
import { cn } from "@workspace/ui/lib/utils";
import { Copy, ShieldCheck } from "lucide-react";

/**
 * A secret on screen for the person to copy now (an MCP token, a webhook's
 * signing secret): its value, a copy button and a way to put it away. What
 * it is and whether it can be seen again is said in `title` and `description`.
 */
export function OneTimeSecret({
  title,
  description,
  value,
  copyLabel,
  dismissLabel,
  onCopy,
  onDismiss,
  footnote,
  children,
  testId,
  valueTestId = `${testId}-value`,
}: {
  title: string;
  description: string;
  value: string;
  copyLabel: string;
  dismissLabel?: string;
  onCopy: (value: string) => void;
  /** Omitted: nothing to dismiss (the page shows nothing else). */
  onDismiss?: () => void;
  /** A short note beside the buttons. */
  footnote?: React.ReactNode;
  /** More to show under the value. */
  children?: React.ReactNode;
  testId: string;
  valueTestId?: string;
}) {
  return (
    <Alert className={cn("border-2", STATUS_TONE.active)} data-testid={testId}>
      <ShieldCheck className="h-4 w-4" />
      <AlertDescription className="space-y-3 text-foreground">
        <div className="space-y-1">
          <p className="text-sm font-semibold">{title}</p>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        <div
          className="rounded-[4px] border border-border bg-background p-3 font-mono text-xs break-all"
          data-testid={valueTestId}
        >
          {value}
        </div>
        {children}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => onCopy(value)}>
            <Copy className="h-3.5 w-3.5" />
            {copyLabel}
          </Button>
          {onDismiss && dismissLabel ? (
            <Button variant="outline" size="sm" onClick={onDismiss}>
              {dismissLabel}
            </Button>
          ) : null}
          {footnote ? (
            <span className="text-xs text-muted-foreground">{footnote}</span>
          ) : null}
        </div>
      </AlertDescription>
    </Alert>
  );
}
