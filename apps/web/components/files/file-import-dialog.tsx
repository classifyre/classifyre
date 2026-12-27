"use client";

import * as React from "react";
import { FileUp, Loader2 } from "lucide-react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ToneBadge,
} from "@workspace/ui/components";
import type { StatusTone } from "@workspace/ui/lib/status-tone";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import {
  FILE_PROBLEMS,
  type FileProblem,
  type PickedFile,
} from "@/lib/file-import";

/**
 * Importing a file in two steps (ia/patterns.md, "Importing a file"): check
 * says what would happen and writes nothing, import does it. The glossary and
 * the metrics of a Data Product share it.
 */
export function FileImportDialog({
  open,
  onOpenChange,
  title,
  description,
  files,
  onFiles,
  multiple = false,
  accept,
  hint,
  busy,
  problem,
  report,
  canCheck,
  onCheck,
  canImport,
  onImport,
  importLabel,
  testId,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  /** Names only: what is in them belongs to the page around it. */
  files: readonly string[];
  onFiles: (files: PickedFile[]) => void;
  multiple?: boolean;
  accept: string;
  hint?: string;
  busy: boolean;
  problem: FileProblem | null;
  report?: React.ReactNode;
  canCheck: boolean;
  onCheck: () => void;
  canImport: boolean;
  onImport: () => void;
  importLabel: string;
  testId: string;
  /** Choices about what is imported. */
  children?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const input = React.useRef<HTMLInputElement>(null);
  const pick = async (list: FileList | null) => {
    if (!list?.length) return;
    onFiles(
      await Promise.all(
        [...list].map(async (file) => ({
          name: file.name,
          content: await file.text(),
        })),
      ),
    );
    // The same file again after it was corrected.
    if (input.current) input.current.value = "";
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-3xl"
        data-testid={testId}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Button
                variant="outline"
                className="h-9 rounded-[4px] border-2"
                disabled={busy}
                onClick={() => input.current?.click()}
              >
                <FileUp className="size-4" aria-hidden />
                {multiple ? t("fileImport.chooseMany") : t("fileImport.choose")}
              </Button>
              <input
                ref={input}
                type="file"
                accept={accept}
                multiple={multiple}
                className="hidden"
                aria-label={t("fileImport.choose")}
                data-testid={`${testId}-file`}
                onChange={(event) => void pick(event.target.files)}
              />
              <span className="min-w-0 break-all text-sm" aria-live="polite">
                {files.length ? files.join(", ") : t("fileImport.none")}
              </span>
            </div>
            {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
          </div>
          {children}
          {problem && <ProblemAlert problem={problem} />}
          {report}
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {t("common.cancel")}
          </Button>
          <Button
            variant="outline"
            disabled={busy || !canCheck}
            onClick={onCheck}
            data-testid={`${testId}-check`}
          >
            {busy && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
            {t("fileImport.check")}
          </Button>
          <Button
            disabled={busy || !canImport}
            onClick={onImport}
            data-testid={`${testId}-run`}
          >
            {importLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ProblemAlert({ problem }: { problem: FileProblem }) {
  const { t } = useTranslation();
  const code = FILE_PROBLEMS.find((one) => one === problem.code);
  return (
    <Alert variant="destructive" data-testid="file-import-problem">
      {problem.file && (
        <AlertTitle className="break-all">{problem.file}</AlertTitle>
      )}
      <AlertDescription className="space-y-1.5">
        <p>{code ? t(`fileImport.problems.${code}`) : problem.message}</p>
        {problem.details.length > 0 && (
          <ul className="list-disc space-y-0.5 pl-4 font-mono text-xs">
            {problem.details.map((line, index) => (
              <li key={index} className="break-words">
                {line}
              </li>
            ))}
          </ul>
        )}
      </AlertDescription>
    </Alert>
  );
}

export interface ImportRow {
  name: string;
  /** Where it belongs, when the name alone does not say it. */
  of?: string | null;
  action: ImportRowAction;
  notes: string[];
}

const ROW_ACTIONS = {
  left_out: "progress",
  rewrite: "progress",
  kept: "neutral",
  new: "fresh",
  changed: "changed",
  equal: "idle",
} as const satisfies Record<string, StatusTone>;
export type ImportRowAction = keyof typeof ROW_ACTIONS;

/** What needs somebody comes first. */
const ORDER = Object.keys(ROW_ACTIONS) as ImportRowAction[];
const ROWS_SHOWN = 100;

/** What a file does, part by part. */
export function ImportReportRows({
  groups,
}: {
  groups: { title: string; rows: ImportRow[] }[];
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4" data-testid="file-import-report">
      {groups
        .filter(({ rows }) => rows.length > 0)
        .map(({ title, rows }) => {
          const sorted = [...rows].sort(
            (a, b) => ORDER.indexOf(a.action) - ORDER.indexOf(b.action),
          );
          const counted = ORDER.flatMap((action) => {
            const count = rows.filter((row) => row.action === action).length;
            return count
              ? [
                  `${t(`fileImport.action.${action}` as TranslationKey)}: ${count}`,
                ]
              : [];
          });
          return (
            <section key={title} className="space-y-1.5">
              <h3 className="text-sm font-semibold">
                {title}{" "}
                <span className="font-normal text-muted-foreground">
                  ({counted.join(", ")})
                </span>
              </h3>
              <ul className="divide-y-2 divide-border rounded-[4px] border-2 border-border">
                {sorted.slice(0, ROWS_SHOWN).map((row, index) => (
                  <li
                    key={index}
                    className="flex flex-wrap items-start gap-x-3 gap-y-1 px-3 py-2 text-sm"
                    data-testid={`import-row-${row.action}`}
                  >
                    <span className="min-w-0 flex-1 basis-48 break-words">
                      {row.name}
                      {row.of && (
                        <span className="text-muted-foreground">
                          {" "}
                          ({row.of})
                        </span>
                      )}
                      {row.notes.map((note, at) => (
                        <span
                          key={at}
                          className="block text-xs text-muted-foreground"
                        >
                          {note}
                        </span>
                      ))}
                    </span>
                    <ToneBadge tone={ROW_ACTIONS[row.action]}>
                      {t(`fileImport.action.${row.action}` as TranslationKey)}
                    </ToneBadge>
                  </li>
                ))}
              </ul>
              {rows.length > ROWS_SHOWN && (
                <p className="text-xs text-muted-foreground">
                  {t("fileImport.more", { count: rows.length - ROWS_SHOWN })}
                </p>
              )}
            </section>
          );
        })}
    </div>
  );
}
