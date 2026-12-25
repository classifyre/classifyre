"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import {
  addCell,
  appendCells,
  convertCell,
  DETECTOR_REQUIRED_FUNCTIONS,
  REQUIRED_FUNCTIONS,
  deleteCell,
  duplicateCell,
  insertCell,
  moveCell,
  protectedCellIds,
  updateCellSource,
  type NotebookCell,
} from "@/lib/notebook-cells";
import { cellElementId, type CellControl } from "./cell-frame";
import { InsertBar, MarkdownIcon, PythonIcon } from "./cell-toolbar";
import { CodeCell, type CellStatus } from "./code-cell";
import { MarkdownCell } from "./markdown-cell";
import { NotebookOutline } from "./notebook-outline";
import { NotebookShortcuts } from "./notebook-shortcuts";
import { TemplatePicker } from "./template-picker";
import type { CellOutputValue } from "./cell-output";

export interface CellRunState {
  status: CellStatus;
  outputs: CellOutputValue[];
  durationMs?: number | null;
  error?: {
    type?: string;
    message?: string;
    traceback?: string[];
    cellId?: string | null;
  } | null;
  blamed?: boolean;
  /** The outputs came from other code than what is in the cell now. */
  stale?: boolean;
}

export interface CellListProps {
  notebookId: string;
  cells: NotebookCell[];
  onChange: (cells: NotebookCell[]) => void;
  disabled?: boolean;
  onSave?: () => void;
  /** Absent while drafting: there is no stored revision to execute yet. */
  onRunCell?: (cellId: string) => void;
  runState?: (cellId: string) => CellRunState;
  /** Which template library the footer's Templates button reads. */
  scope?: "connector" | "augmentation" | "detector" | "workflow";
  /** Show the notebook's contents beside it, where there is room. */
  outline?: boolean;
  /** Who changed a cell just now, while that is news. */
  changedBy?: (cellId: string) => string | undefined;
}

const IDLE: CellRunState = { status: "idle", outputs: [] };

/** Two D's this close together delete a cell, as in Jupyter. */
const DOUBLE_KEY_MS = 800;

/** Bring a cell into view and select it. */
export function goToCell(cellId: string) {
  const element = document.getElementById(cellElementId(cellId));
  element?.scrollIntoView({ block: "center" });
  element?.focus({ preventScroll: true });
}

/**
 * The notebook's cells, plus everything that acts on them: with the mouse from
 * each cell's header, and with the keys people know from Jupyter and
 * Databricks. A cell is either being written in, or selected as a whole;
 * single letters act on it only while it is selected.
 *
 * Shared by the saved editor and the pre-creation draft so the two cannot drift:
 * before this existed the draft had no add, no move and a dead duplicate button,
 * because it was a second implementation that nobody kept in step.
 */
export function CellList({
  notebookId,
  cells,
  onChange,
  disabled = false,
  onSave,
  onRunCell,
  runState,
  scope = "connector",
  outline = false,
  changedBy,
}: CellListProps) {
  const { t } = useTranslation();
  // The contract whose last defining cell may not be deleted: a connector's
  // test_connection/extract, or a code detector's detect.
  const locked = React.useMemo(
    () =>
      protectedCellIds(
        cells,
        scope === "workflow"
          ? []
          : scope === "detector"
            ? DETECTOR_REQUIRED_FUNCTIONS
            : REQUIRED_FUNCTIONS,
      ),
    [cells, scope],
  );
  const noop = React.useCallback(() => undefined, []);

  const [selected, setSelected] = React.useState<string | null>(null);
  const [helpOpen, setHelpOpen] = React.useState(false);
  const [hiddenCode, setHiddenCode] = React.useState<ReadonlySet<string>>(
    new Set(),
  );
  const [hiddenOutput, setHiddenOutput] = React.useState<ReadonlySet<string>>(
    new Set(),
  );

  const latest = React.useRef(cells);
  latest.current = cells;
  const change = (next: NotebookCell[]) => {
    // Kept at once: two keys can come before the next render.
    latest.current = next;
    onChange(next);
  };

  // -- where the cursor goes ---------------------------------------------

  const editors = React.useRef(new Map<string, () => void>());
  /** A cell to go to as soon as it is there: to write in, or selected. */
  const next = React.useRef<{ cellId: string; write: boolean } | null>(null);

  const registerEditor = React.useCallback(
    (cellId: string, focus: (() => void) | null) => {
      if (!focus) {
        editors.current.delete(cellId);
        return;
      }
      editors.current.set(cellId, focus);
      if (next.current?.cellId === cellId && next.current.write) {
        next.current = null;
        focus();
      }
    },
    [],
  );
  const write = (cellId: string) => {
    if (hiddenCode.has(cellId)) setHiddenCode((all) => toggled(all, cellId));
    setSelected(cellId);
    const focus = editors.current.get(cellId);
    if (focus) requestAnimationFrame(focus);
    else next.current = { cellId, write: true };
  };
  const select = (cellId: string) => {
    setSelected(cellId);
    const element = document.getElementById(cellElementId(cellId));
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: "nearest" });
  };
  // Cells that were moved lose focus on the way, new ones never had it.
  React.useEffect(() => {
    if (!next.current || next.current.write) return;
    const { cellId } = next.current;
    next.current = null;
    select(cellId);
  }, [cells]);

  // -- what can be done to a cell ------------------------------------------

  const indexOf = (cellId: string) =>
    latest.current.findIndex((cell) => cell.id === cellId);

  /** `after` is the index it follows; -1 puts it first. */
  const insert = (
    type: NotebookCell["type"],
    after: number,
    writeInIt: boolean,
  ) => {
    const known = new Set(latest.current.map((cell) => cell.id));
    let list = addCell(latest.current, type, Math.max(after, 0));
    const added = list.find((cell) => !known.has(cell.id));
    if (!added) return;
    if (after < 0) list = [added, ...latest.current];
    next.current = { cellId: added.id, write: writeInIt };
    setSelected(added.id);
    change(list);
  };

  const deleted = React.useRef<{ cell: NotebookCell; index: number } | null>(
    null,
  );
  const remove = (cellId: string) => {
    const index = indexOf(cellId);
    const cell = latest.current[index];
    if (!cell || locked.has(cellId) || latest.current.length < 2) return;
    const list = deleteCell(latest.current, cellId);
    const neighbour = list[Math.min(index, list.length - 1)];
    if (neighbour) next.current = { cellId: neighbour.id, write: false };
    change(list);
    if (!cell.source.trim()) return;
    deleted.current = { cell, index };
    toast(t("notebook.deleted"), {
      action: { label: t("notebook.undo"), onClick: undo },
    });
  };
  const undo = () => {
    if (!deleted.current) return;
    const { cell, index } = deleted.current;
    deleted.current = null;
    next.current = { cellId: cell.id, write: false };
    change(insertCell(latest.current, cell, index));
  };

  const move = (cellId: string, by: -1 | 1) => {
    const index = indexOf(cellId);
    if (index + by < 0 || index + by >= latest.current.length) return;
    next.current = { cellId, write: false };
    change(moveCell(latest.current, index, by));
  };

  const run = (cellId: string) => {
    if (!disabled && onRunCell) onRunCell(cellId);
  };
  const goOn = (cellId: string) => {
    const following = latest.current[indexOf(cellId) + 1];
    if (following) select(following.id);
    else if (!disabled) insert("code", latest.current.length - 1, true);
  };

  // -- keys, while a cell is selected --------------------------------------

  const lastKey = React.useRef({ key: "", at: 0 });
  const onCommandKey = (
    cell: NotebookCell,
    event: React.KeyboardEvent<HTMLElement>,
  ) => {
    const index = indexOf(cell.id);
    const mod = event.metaKey || event.ctrlKey;
    const act = (work: () => void) => {
      event.preventDefault();
      work();
    };
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;

    if (key === "Enter") {
      return act(() => {
        const runs = cell.type === "code";
        if (event.shiftKey) {
          if (runs) run(cell.id);
          goOn(cell.id);
        } else if (event.altKey) {
          if (runs) run(cell.id);
          if (!disabled) insert("code", index, true);
        } else if (mod) {
          if (runs) run(cell.id);
        } else {
          write(cell.id);
        }
      });
    }
    if (key === "ArrowUp" || key === "ArrowDown") {
      if (mod || event.shiftKey) return;
      const by = key === "ArrowUp" ? -1 : 1;
      return act(() => {
        if (event.altKey) {
          if (!disabled) move(cell.id, by);
          return;
        }
        const other = latest.current[index + by];
        if (other) select(other.id);
      });
    }
    if (mod && key === "s") return act(onSave ?? noop);
    if (mod || event.altKey) return;
    if (key === "?") return act(() => setHelpOpen(true));
    if (key === "o") {
      return act(() => setHiddenOutput((all) => toggled(all, cell.id)));
    }
    if (disabled || event.repeat) return;
    if (key === "a") return act(() => insert("code", index - 1, false));
    if (key === "b") return act(() => insert("code", index, false));
    if (key === "z") return act(undo);
    if (key === "m" || key === "y") {
      if (locked.has(cell.id)) return;
      return act(() => {
        next.current = { cellId: cell.id, write: false };
        change(
          convertCell(
            latest.current,
            cell.id,
            key === "m" ? "markdown" : "code",
          ),
        );
      });
    }
    if (key === "d") {
      const twice =
        lastKey.current.key === `d:${cell.id}` &&
        event.timeStamp - lastKey.current.at < DOUBLE_KEY_MS;
      lastKey.current = twice
        ? { key: "", at: 0 }
        : { key: `d:${cell.id}`, at: event.timeStamp };
      if (twice) act(() => remove(cell.id));
    }
  };

  const codeIds = cells
    .filter((cell) => cell.type === "code")
    .map((cell) => cell.id);
  const allHidden =
    codeIds.length > 0 && codeIds.every((id) => hiddenCode.has(id));

  return (
    <div
      className={cn(
        outline && "xl:grid xl:grid-cols-[minmax(0,1fr)_200px] xl:gap-6",
      )}
    >
      <div className="min-w-0" data-testid="notebook-cells">
        <div className="mb-2 flex flex-wrap items-center justify-end gap-1">
          {onRunCell && (
            <p
              className="mr-auto text-xs text-muted-foreground"
              data-testid="notebook-replay-note"
            >
              {t("notebook.replayNote")}
            </p>
          )}
          {codeIds.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              onClick={() => setHiddenCode(new Set(allHidden ? [] : codeIds))}
              data-testid="notebook-toggle-code"
            >
              {t(allHidden ? "notebook.showAllCode" : "notebook.hideAllCode")}
            </Button>
          )}
          <NotebookShortcuts
            open={helpOpen}
            onOpenChange={setHelpOpen}
            runnable={Boolean(onRunCell)}
          />
        </div>
        {cells.map((cell, index) => {
          const control: CellControl = {
            selected: selected === cell.id,
            onSelect: () => setSelected(cell.id),
            onCommandKey: (event) => onCommandKey(cell, event),
            registerEditor,
            onLeaveEditor: () => select(cell.id),
            changedBy: changedBy?.(cell.id),
          };
          const shared = {
            cellId: cell.id,
            index,
            source: cell.source,
            disabled,
            // The last cell defining a required function cannot go, or the
            // notebook stops being a connector.
            deletable: !locked.has(cell.id) && cells.length > 1,
            undeletableReason: locked.has(cell.id)
              ? t("notebook.cellRequired")
              : undefined,
            onChange: (source: string) =>
              change(updateCellSource(latest.current, cell.id, source)),
            onDelete: () => remove(cell.id),
            onDuplicate: () => change(duplicateCell(latest.current, index)),
            onMoveUp: index > 0 ? () => move(cell.id, -1) : undefined,
            onMoveDown:
              index < cells.length - 1 ? () => move(cell.id, 1) : undefined,
            onSave: onSave ?? noop,
            control,
          };

          const state = runState?.(cell.id) ?? IDLE;

          return (
            <React.Fragment key={cell.id}>
              {cell.type === "markdown" ? (
                <MarkdownCell {...shared} onNext={() => goOn(cell.id)} />
              ) : (
                <CodeCell
                  {...shared}
                  notebookId={notebookId}
                  status={state.status}
                  outputs={state.outputs}
                  durationMs={state.durationMs}
                  error={state.error}
                  blamed={state.blamed}
                  stale={state.stale}
                  runnable={Boolean(onRunCell)}
                  onRun={() => run(cell.id)}
                  onRunAndNext={() => {
                    run(cell.id);
                    goOn(cell.id);
                  }}
                  onRunAndInsert={() => {
                    run(cell.id);
                    if (!disabled) insert("code", indexOf(cell.id), true);
                  }}
                  codeHidden={hiddenCode.has(cell.id)}
                  onToggleCode={() =>
                    setHiddenCode((all) => toggled(all, cell.id))
                  }
                  outputHidden={hiddenOutput.has(cell.id)}
                  onToggleOutput={() =>
                    setHiddenOutput((all) => toggled(all, cell.id))
                  }
                />
              )}
              {disabled || index === cells.length - 1 ? (
                // After the last one stand the buttons that add at the end.
                <div className="h-3" />
              ) : (
                <InsertBar
                  afterId={cell.id}
                  onAdd={(type) => insert(type, indexOf(cell.id), true)}
                />
              )}
            </React.Fragment>
          );
        })}

        {/* The end of the notebook, where most cells are added, has buttons
            of their own. */}
        {!disabled && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-[4px]"
              onClick={() => insert("code", cells.length - 1, true)}
              data-testid="notebook-add-code"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              <PythonIcon className="mr-1.5 h-3.5 w-3.5" />
              {t("notebook.addCode")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-[4px]"
              onClick={() => insert("markdown", cells.length - 1, true)}
              data-testid="notebook-add-markdown"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              <MarkdownIcon className="mr-1.5 h-3.5 w-3.5" />
              {t("notebook.addMarkdown")}
            </Button>
            {scope !== "workflow" && (
              <TemplatePicker
                disabled={disabled}
                scope={scope}
                onInsert={(incoming) => change(appendCells(cells, incoming))}
              />
            )}
          </div>
        )}
      </div>
      {outline && (
        <aside className="hidden xl:block">
          <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pt-1">
            <NotebookOutline
              cells={cells}
              selected={selected}
              statusOf={(cellId) => (runState?.(cellId) ?? IDLE).status}
              onGo={goToCell}
            />
          </div>
        </aside>
      )}
    </div>
  );
}

function toggled(all: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(all);
  if (!next.delete(id)) next.add(id);
  return next;
}
