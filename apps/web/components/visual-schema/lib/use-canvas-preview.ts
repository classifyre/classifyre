"use client";

import * as React from "react";
import { quoteSqlIdent } from "@workspace/schemas/visual-query";
import {
  apiErrorMessage,
  fetchRows,
  runErrorMessage,
  startQuery,
  waitForRun,
  type QueryRows,
} from "@/lib/data-query";

/** How many rows a preview from the canvas shows. */
export const PREVIEW_ROWS = 20;

/** The query, wrapped so it returns at most 20 rows whatever it says. */
export function previewSqlOf(sql: string): string {
  const body = sql.trim().replace(/[;\s]+$/, "");
  return `SELECT * FROM (\n${body}\n) AS preview LIMIT ${PREVIEW_ROWS}`;
}

/** A table's first 20 rows: the columns kept on the canvas, or all. */
export function peekSqlOf(table: { sqlName: string; keep: readonly string[] }): string {
  const columns = table.keep.length ? table.keep.map(quoteSqlIdent).join(", ") : "*";
  return `SELECT ${columns} FROM ${table.sqlName} LIMIT ${PREVIEW_ROWS}`;
}

export type PreviewRunner = (sql: string) => Promise<QueryRows>;

export interface PreviewState {
  status: "idle" | "running" | "done" | "error";
  rows?: QueryRows;
  error?: string;
  /** What ran (or runs): compare with the current SQL to tell it is stale. */
  ranSql?: string;
  ranAt?: number;
}

const IDLE: PreviewState = { status: "idle" };

/** Runs the query with the reader's own rights, as the query page does. */
export const runPreviewQuery: PreviewRunner = async (sql) => {
  const started = await startQuery(sql);
  const done = await waitForRun(started.id, () => undefined);
  const failed = runErrorMessage(done);
  if (failed || done.status !== "SUCCESS") {
    throw new Error(failed ?? done.status);
  }
  return fetchRows(done);
};

async function messageOf(error: unknown): Promise<string> {
  if (error && typeof error === "object" && "response" in error) {
    return apiErrorMessage(error);
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * Runs previews one after another; a run started later always wins, so a
 * slow earlier run never replaces newer rows.
 */
export function createPreviewController(
  runner: PreviewRunner,
  onChange: (state: PreviewState) => void,
) {
  let latest = 0;
  let state: PreviewState = IDLE;
  const set = (next: PreviewState) => {
    state = next;
    onChange(next);
  };
  return {
    run(sql: string, options: { wrap?: boolean } = {}) {
      const ranSql = options.wrap === false ? sql : previewSqlOf(sql);
      const id = ++latest;
      set({ ...state, status: "running", error: undefined, ranSql, ranAt: Date.now() });
      runner(ranSql).then(
        (rows) => {
          if (id === latest) set({ status: "done", rows, ranSql, ranAt: state.ranAt });
        },
        async (error: unknown) => {
          const message = await messageOf(error);
          if (id === latest) {
            set({ status: "error", error: message, ranSql, ranAt: state.ranAt });
          }
        },
      );
    },
    reset() {
      latest += 1;
      set(IDLE);
    },
  };
}

export function useCanvasPreview(runner: PreviewRunner = runPreviewQuery) {
  const [state, setState] = React.useState<PreviewState>(IDLE);
  const [controller] = React.useState(() => createPreviewController(runner, setState));
  return {
    state,
    run: controller.run,
    reset: controller.reset,
  };
}
