"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import type { Monaco } from "@monaco-editor/react";
import type { editor } from "monaco-editor";
import { useTheme } from "next-themes";
import {
  Check,
  ChevronRight,
  CircleAlert,
  Clock3,
  Loader2,
  Play,
} from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Textarea } from "@workspace/ui/components/textarea";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
// Loaded client-only: monaco-editor references `window` at module-evaluation
// time, which crashes SSR if this is ever pulled into a server chunk.
const Editor = dynamic(() => import("@/components/monaco-editor-lazy"), {
  ssr: false,
});
import { CellOutputs, ErrorView, type CellOutputValue } from "./cell-output";
import { cellTitle } from "@/lib/notebook-outline";
import { ToneBadge } from "@workspace/ui/components/tone-badge";
import { CellFrame, type CellControl } from "./cell-frame";
import { CellToolbar } from "./cell-toolbar";

export type CellStatus = "idle" | "queued" | "running" | "success" | "error";

export interface CodeCellProps {
  notebookId: string;
  cellId: string;
  index: number;
  source: string;
  status: CellStatus;
  outputs: CellOutputValue[];
  error?: {
    type?: string;
    message?: string;
    traceback?: string[];
    cellId?: string | null;
  } | null;
  durationMs?: number | null;
  /** True when another cell's failure is what stopped this one. */
  blamed?: boolean;
  disabled?: boolean;
  /** False before the source exists: there is no stored revision to run. */
  runnable?: boolean;
  deletable?: boolean;
  undeletableReason?: string;
  onChange: (source: string) => void;
  onRun: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onSave: () => void;
  /** Run, then go on to the next cell (Shift+Enter). */
  onRunAndNext?: () => void;
  /** Run, then add a cell below and go there (Alt+Enter). */
  onRunAndInsert?: () => void;
  control?: CellControl;
  /** The code is not the code these outputs came from. */
  stale?: boolean;
  codeHidden?: boolean;
  onToggleCode?: () => void;
  outputHidden?: boolean;
  onToggleOutput?: () => void;
}

/**
 * A cell is as tall as its code, and never less than three lines: room to
 * write in a new one, without a page of empty boxes between short cells.
 */
const MIN_LINES = 3;
const LINE_HEIGHT = 19;
const VERTICAL_PADDING = 20;

function heightForLines(lines: number): number {
  return Math.max(MIN_LINES, lines) * LINE_HEIGHT + VERTICAL_PADDING;
}

/** `850 ms`, `1.2 s`, `75 s`: how long a cell took, at a glance. */
export function cellDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = ms / 1000;
  return `${seconds.toLocaleString(undefined, { maximumFractionDigits: seconds < 10 ? 1 : 0 })} s`;
}

export function CodeCell({
  notebookId,
  cellId,
  index,
  source,
  status,
  outputs,
  error,
  durationMs,
  blamed = false,
  disabled = false,
  runnable = true,
  deletable = true,
  undeletableReason,
  onChange,
  onRun,
  onDelete,
  onDuplicate,
  onMoveUp,
  onMoveDown,
  onSave,
  onRunAndNext,
  onRunAndInsert,
  control,
  stale = false,
  codeHidden = false,
  onToggleCode,
  outputHidden = false,
  onToggleOutput,
}: CodeCellProps) {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const [height, setHeight] = React.useState(() =>
    heightForLines(source.split("\n").length),
  );

  // Read through a ref inside Monaco's command handlers: the commands are
  // registered once on mount, and a stale closure there would run an old
  // cell's source.
  const latest = {
    onRun,
    onSave,
    onRunAndNext: onRunAndNext ?? onRun,
    onRunAndInsert: onRunAndInsert ?? onRun,
    onLeaveEditor: control?.onLeaveEditor,
    registerEditor: control?.registerEditor,
  };
  const handlers = React.useRef(latest);
  handlers.current = latest;
  React.useEffect(
    () => () => handlers.current.registerEditor?.(cellId, null),
    [cellId],
  );

  const handleMount = React.useCallback(
    (instance: editor.IStandaloneCodeEditor, monaco: Monaco) => {
      const applyHeight = () =>
        // Its own measure: a long line that wraps takes more than one.
        setHeight(Math.max(heightForLines(1), instance.getContentHeight()));
      applyHeight();
      instance.onDidContentSizeChange(applyHeight);

      // Actions, not commands: a command belongs to whichever editor was
      // created last, so the keys of one cell would run another.
      const { KeyMod, KeyCode } = monaco;
      const on = (
        id: string,
        keybindings: number[],
        run: () => void,
        keybindingContext?: string,
      ) =>
        instance.addAction({
          id: `notebook.${id}`,
          label: id,
          keybindings,
          keybindingContext,
          run,
        });
      on("run", [KeyMod.CtrlCmd | KeyCode.Enter], () =>
        handlers.current.onRun(),
      );
      on("runAndNext", [KeyMod.Shift | KeyCode.Enter], () =>
        handlers.current.onRunAndNext(),
      );
      on("runAndInsert", [KeyMod.Alt | KeyCode.Enter], () =>
        handlers.current.onRunAndInsert(),
      );
      on("save", [KeyMod.CtrlCmd | KeyCode.KeyS], () =>
        handlers.current.onSave(),
      );
      // Esc first closes what is open in the editor, then leaves it.
      on(
        "leave",
        [KeyCode.Escape],
        () => handlers.current.onLeaveEditor?.(),
        "!suggestWidgetVisible && !findWidgetVisible && !parameterHintsVisible && !inSnippetMode && !renameInputVisible && !editorHasSelection && !editorHasMultipleSelections",
      );
      handlers.current.registerEditor?.(cellId, () => instance.focus());
    },
    [cellId],
  );

  const running = status === "running" || status === "queued";

  const title = cellTitle({ type: "code", source });
  const hasResult = outputs.length > 0 || Boolean(error);

  return (
    <CellFrame
      cellId={cellId}
      label={t("notebook.cellLabel", {
        index: index + 1,
        title: title ?? t("notebook.addCode"),
      })}
      control={control}
      status={status}
      blamed={blamed}
    >
      <div className="flex min-h-9 items-center gap-2 border-b bg-muted/30 pl-1 pr-1">
        {runnable && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 shrink-0 rounded-[4px]"
            onClick={onRun}
            disabled={disabled || running}
            aria-label={t("notebook.runCell")}
            title={t("notebook.runCellHint")}
            data-testid={`run-cell-${cellId}`}
          >
            {running ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Play className="size-4" />
            )}
          </Button>
        )}
        <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
          [{index + 1}]
        </span>
        <button
          type="button"
          className="flex min-w-0 items-center gap-1 rounded-[4px] text-left text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          onClick={onToggleCode}
          aria-expanded={!codeHidden}
          title={t(codeHidden ? "notebook.showCode" : "notebook.hideCode")}
          aria-label={
            codeHidden && title
              ? `${t("notebook.showCode")}: ${title}`
              : t(codeHidden ? "notebook.showCode" : "notebook.hideCode")
          }
          data-testid={`toggle-code-${cellId}`}
        >
          <ChevronRight
            className={cn(
              "size-3.5 shrink-0 transition-transform motion-reduce:transition-none",
              !codeHidden && "rotate-90",
            )}
            aria-hidden
          />
          {/* The code says it itself while it is open. */}
          {codeHidden && (
            <span className="truncate">{title ?? t("notebook.emptyCell")}</span>
          )}
        </button>
        {control?.changedBy && (
          <ToneBadge tone="changed" className="shrink-0 normal-case">
            {t("notebook.changedBy", { name: control.changedBy })}
          </ToneBadge>
        )}
        <span className="flex-1" />
        <CellState status={status} durationMs={durationMs} stale={stale} />
        <CellToolbar
          cellId={cellId}
          disabled={disabled}
          deletable={deletable}
          undeletableReason={undeletableReason}
          onDelete={onDelete}
          onDuplicate={onDuplicate}
          onMoveUp={onMoveUp}
          onMoveDown={onMoveDown}
        />
      </div>

      <div className={cn(codeHidden && "hidden")}>
        <div
          className="min-w-0 overflow-hidden rounded-b-[3px] bg-background"
          style={{ height }}
        >
          <Editor
            height={height}
            defaultLanguage="python"
            // A stable per-cell model URI keeps undo history, markers and the
            // cursor attached to the cell rather than to the editor slot.
            path={`notebook://${notebookId}/${cellId}.py`}
            value={source}
            onChange={(value) => onChange(value ?? "")}
            onMount={handleMount}
            theme={resolvedTheme === "dark" ? "vs-dark" : "vs"}
            loading={
              <Textarea
                value={source}
                onChange={(event) => onChange(event.target.value)}
                className="min-h-full rounded-none border-0 font-mono text-sm"
                disabled={disabled}
              />
            }
            options={{
              automaticLayout: true,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              lineNumbers: "on",
              lineNumbersMinChars: 3,
              glyphMargin: false,
              folding: false,
              lineDecorationsWidth: 4,
              overviewRulerLanes: 0,
              overviewRulerBorder: false,
              hideCursorInOverviewRuler: true,
              scrollbar: { vertical: "hidden", alwaysConsumeMouseWheel: false },
              renderLineHighlight: "none",
              padding: { top: 8, bottom: 8 },
              fontSize: 13,
              tabSize: 4,
              insertSpaces: true,
              wordWrap: "on",
              readOnly: disabled,
              quickSuggestions: true,
              suggestOnTriggerCharacters: true,
              tabCompletion: "on",
              // The editor lives in a fixed-height, overflow-hidden box sized
              // to its content, so a suggestion list rendered inside it is
              // clipped at the cell boundary -- usually after one row. This
              // moves overflow widgets (suggestions, hovers, parameter hints)
              // into a body-level container so they can extend past the cell.
              fixedOverflowWidgets: true,
            }}
          />
        </div>
      </div>

      {hasResult && (
        <div className="border-t">
          <button
            type="button"
            className="flex w-full items-center gap-1 px-2 py-1.5 text-left text-[11px] text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            onClick={onToggleOutput}
            aria-expanded={!outputHidden}
            data-testid={`toggle-output-${cellId}`}
          >
            <ChevronRight
              className={cn(
                "size-3.5 shrink-0 transition-transform motion-reduce:transition-none",
                !outputHidden && "rotate-90",
              )}
              aria-hidden
            />
            {t("notebook.output")}
            {stale && (
              <span className="text-amber-700 dark:text-amber-300">
                {t("notebook.stale")}
              </span>
            )}
          </button>
          {/* What failed is never folded away. */}
          <div className="space-y-2 px-2 pb-2 empty:hidden">
            {!outputHidden && <CellOutputs outputs={outputs} />}
            {error && <ErrorView error={error} cellId={cellId} />}
          </div>
        </div>
      )}
    </CellFrame>
  );
}

/** How the cell's last run went, in a word or a number. */
function CellState({
  status,
  durationMs,
  stale,
}: {
  status: CellStatus;
  durationMs?: number | null;
  stale: boolean;
}) {
  const { t } = useTranslation();
  if (status === "idle") return null;
  const [Icon, text, tone] = {
    queued: [Clock3, t("notebook.queued"), "text-muted-foreground"],
    running: [Loader2, t("notebook.running"), "text-foreground"],
    error: [CircleAlert, t("notebook.failed"), "text-destructive"],
    success: [
      Check,
      durationMs == null
        ? t("notebook.done")
        : t("notebook.succeeded", { duration: cellDuration(durationMs) }),
      stale ? "text-muted-foreground" : "text-accent-ink",
    ],
  }[status] as [typeof Check, string, string];
  return (
    <span
      className={cn("flex shrink-0 items-center gap-1 text-[11px]", tone)}
      role="status"
    >
      <Icon
        className={cn("size-3.5", status === "running" && "animate-spin")}
        aria-hidden
      />
      {text}
    </span>
  );
}
