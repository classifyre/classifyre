"use client";

import * as React from "react";
import { AlertTriangle, Loader2, Play, RefreshCw, X } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { cn } from "@workspace/ui/lib/utils";
import { ResultsGrid } from "@/components/data-query/results-grid";
import { useTranslation } from "@/hooks/use-translation";
import {
  PREVIEW_ROWS,
  peekSqlOf,
  previewSqlOf,
  useCanvasPreview,
  type PreviewRunner,
} from "./lib/use-canvas-preview";

export type PreviewTarget = "result" | string;

export interface PreviewDockTable {
  id: string;
  alias: string;
  sqlName: string;
  keep: readonly string[];
}

/**
 * The first 20 rows of the result, or of one table, under the canvas. It
 * runs when it opens and when asked again: a change on the canvas marks it
 * as out of date rather than running on every edit.
 */
export function PreviewDock({
  target,
  ask = 0,
  onTargetChange,
  tables,
  resultSql,
  descriptions,
  onClose,
  runner,
}: {
  target: PreviewTarget;
  /** Bumped for each ask to run, also of the target already showing. */
  ask?: number;
  onTargetChange: (target: PreviewTarget) => void;
  tables: PreviewDockTable[];
  resultSql: string;
  descriptions?: Readonly<Record<string, string>>;
  onClose: () => void;
  runner?: PreviewRunner;
}) {
  const { t } = useTranslation();
  const preview = useCanvasPreview(runner);
  const table = target === "result" ? null : tables.find((tbl) => tbl.id === target);
  const sql = table ? peekSqlOf(table) : resultSql.trim() ? previewSqlOf(resultSql) : "";
  const { state, run } = preview;

  const runNow = React.useCallback(() => {
    if (!sql) return;
    run(sql, { wrap: false });
  }, [run, sql]);

  // Run when the dock opens and when it switches to another table or the
  // result; edits on the canvas only mark the rows as stale.
  const runRef = React.useRef(runNow);
  runRef.current = runNow;
  React.useEffect(() => {
    runRef.current();
  }, [target, ask]);

  const ran = state.ranSql !== undefined;
  const stale = ran && state.status !== "running" && sql !== state.ranSql;
  const running = state.status === "running";

  return (
    <div
      className="flex h-full min-h-0 flex-col border-t-2 border-foreground bg-background"
      data-testid="vs-preview-dock"
      data-status={state.status}
    >
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border/60 px-2.5">
        <span className="shrink-0 font-mono text-[10px] font-bold tracking-[0.14em] uppercase">
          {t("visualSchema.preview.title")}
        </span>
        <Select value={target} onValueChange={onTargetChange}>
          <SelectTrigger
            className="h-7 w-auto min-w-28 shrink-0 gap-1 font-mono text-[11px]"
            data-testid="vs-preview-target"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="result" className="text-xs">
              {t("visualSchema.preview.result")}
            </SelectItem>
            {tables.length > 0 && <SelectSeparator />}
            {tables.map((tbl) => (
              <SelectItem key={tbl.id} value={tbl.id} className="font-mono text-xs">
                {t("visualSchema.preview.table", { alias: tbl.alias })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="min-w-0 truncate whitespace-nowrap text-[11px] text-muted-foreground">
          {t("visualSchema.preview.firstRows", { count: PREVIEW_ROWS })}
        </span>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap">
          {stale && (
            <span
              className="inline-flex items-center gap-1 rounded-xs border border-[var(--cb-amber)] bg-[var(--cb-amber-soft)]/50 px-1.5 py-0.5 text-[10px] font-medium"
              data-testid="vs-preview-stale"
            >
              {t("visualSchema.preview.stale")}
            </span>
          )}
          {running ? (
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <Loader2 className="size-3 animate-spin" aria-hidden />
              {t("visualSchema.preview.running")}
            </span>
          ) : (
            <Button
              type="button"
              size="sm"
              variant={stale || state.status === "error" ? "default" : "outline"}
              className="h-7 gap-1 text-xs"
              onClick={runNow}
              disabled={!sql}
              data-testid="vs-preview-run"
            >
              {ran ? (
                <RefreshCw className="size-3" aria-hidden />
              ) : (
                <Play className="size-3" aria-hidden />
              )}
              {ran ? t("visualSchema.preview.runAgain") : t("visualSchema.preview.run")}
            </Button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-xs p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label={t("visualSchema.preview.close")}
            data-testid="vs-preview-close"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </div>
      </div>

      <div className={cn("min-h-0 flex-1", stale && "opacity-70")}>
        {!sql ? (
          <Message>{t("visualSchema.preview.nothing")}</Message>
        ) : state.status === "error" ? (
          <div
            className="m-2.5 flex items-start gap-2 rounded-xs border border-destructive/50 bg-destructive/5 p-2.5 text-xs"
            role="alert"
            data-testid="vs-preview-error"
          >
            <AlertTriangle className="mt-px size-3.5 shrink-0 text-destructive" aria-hidden />
            <div className="min-w-0 space-y-1">
              <p className="font-medium">{t("visualSchema.preview.failed")}</p>
              <p className="font-mono text-[11px] break-words whitespace-pre-wrap text-muted-foreground">
                {state.error}
              </p>
            </div>
          </div>
        ) : state.rows ? (
          state.rows.rows.length === 0 ? (
            <Message>{t("visualSchema.preview.noRows")}</Message>
          ) : (
            <div className="flex h-full min-h-0 flex-col p-1.5">
              <ResultsGrid
                result={state.rows}
                fill
                defaultPageSize={50}
                descriptions={target === "result" ? descriptions : undefined}
              />
            </div>
          )
        ) : running ? (
          <Message>
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            {t("visualSchema.preview.running")}
          </Message>
        ) : null}
      </div>
    </div>
  );
}

function Message({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center gap-1.5 p-4 text-xs text-muted-foreground">
      {children}
    </div>
  );
}
