"use client";

import * as React from "react";
import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@workspace/ui/components/button";
import { Card } from "@workspace/ui/components/card";
import { cn } from "@workspace/ui/lib/utils";

/**
 * While a sticky bottom toolbar is mounted, publish its height so floating
 * elements (the assistant FAB) can raise themselves above it instead of
 * covering Save/Test/Run.
 */
function useAssistantFabOffset(ref: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof window === "undefined") {
      return;
    }
    const root = document.documentElement;
    const update = () => {
      root.style.setProperty(
        "--assistant-fab-offset",
        `${element.offsetHeight + 8}px`,
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--assistant-fab-offset");
    };
  }, [ref]);
}

type StickyActionToolbarProps = {
  /** Secondary "save without running" action — omitted when a flow has none. */
  onSave?: () => void;
  /** Secondary "dry run" action — omitted when a flow has none. */
  onTest?: () => void;
  /** The primary action; omitted while a flow only saves. */
  onSaveAndRun?: () => void;
  saveLabel?: string;
  testLabel?: string;
  saveAndRunLabel: string;
  /** Left-most escape hatch (back / cancel). */
  onCancel?: () => void;
  cancelLabel?: string;
  /** Small muted note rendered next to the secondary actions. */
  hint?: ReactNode;
  isBusy?: boolean;
  disabled?: boolean;
  /** Disables only the primary action (e.g. a required field is still empty). */
  saveAndRunDisabled?: boolean;
  /** Disables only the secondary action (e.g. nothing changed). */
  testDisabled?: boolean;
  className?: string;
  saveTestId?: string;
  testTestId?: string;
  saveAndRunTestId?: string;
  testIcon?: ReactNode;
  runIcon?: ReactNode;
  /**
   * Flow-specific buttons, rendered before Test. A CUSTOM source puts Run all
   * and Preview assets here: they belong with Save and Test because, like them,
   * they save the source first — which is why they are not buttons inside the
   * notebook editor.
   */
  extraActions?: ReactNode;
  /**
   * Something the person has to answer before going on (an Alert), shown
   * inside the toolbar so it is seen wherever the page is scrolled to.
   */
  notice?: ReactNode;
};

export function StickyActionToolbar({
  onSave,
  onTest,
  onSaveAndRun,
  saveLabel,
  testLabel,
  saveAndRunLabel,
  onCancel,
  cancelLabel,
  hint,
  isBusy = false,
  disabled = false,
  saveAndRunDisabled = false,
  testDisabled = false,
  className,
  saveTestId = "btn-save-source",
  testTestId = "btn-test-source",
  saveAndRunTestId,
  testIcon,
  runIcon,
  extraActions,
  notice,
}: StickyActionToolbarProps) {
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  useAssistantFabOffset(toolbarRef);

  return (
    <Card
      ref={toolbarRef}
      className={cn("sticky bottom-0 z-30 p-4", className)}
    >
      {notice ? <div className="mb-1">{notice}</div> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {onCancel && cancelLabel && (
            <Button
              type="button"
              variant="ghost"
              onClick={onCancel}
              disabled={isBusy}
              data-testid="btn-cancel"
            >
              {cancelLabel}
            </Button>
          )}
          {onSave && saveLabel && (
            <Button
              type="button"
              variant="outline"
              onClick={onSave}
              disabled={isBusy || disabled}
              data-testid={saveTestId}
            >
              {saveLabel}
            </Button>
          )}
        </div>

        <div className="flex items-center gap-3">
          {hint && (
            <span className="text-muted-foreground hidden text-[11px] sm:block">
              {hint}
            </span>
          )}
          {extraActions}
          {onTest && testLabel && (
            <Button
              type="button"
              variant="outline"
              onClick={onTest}
              disabled={isBusy || disabled || testDisabled}
              data-testid={testTestId}
            >
              {testIcon}
              {testLabel}
            </Button>
          )}
          {onSaveAndRun && (
            <Button
              type="submit"
              onClick={onSaveAndRun}
              disabled={isBusy || disabled || saveAndRunDisabled}
              data-testid={saveAndRunTestId}
            >
              {runIcon}
              {saveAndRunLabel}
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
