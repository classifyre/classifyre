"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import type {
  ImportNoteDto,
  OssieImportReportDto,
} from "@workspace/api-client";
import {
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components";
import {
  FileImportDialog,
  ImportReportRows,
} from "@/components/files/file-import-dialog";
import { useTranslation } from "@/hooks/use-translation";
import {
  fileProblemOf,
  type FileProblem,
  type PickedFile,
} from "@/lib/file-import";
import type { ImportChoices, SemanticsDraftDto } from "@/lib/product-metrics";
import type { MetricsDraftApi } from "./use-product-metrics";

const LEAVE_OUT = "leave-out";
const WHAT = ["metric", "table", "link", "object"] as const;

/**
 * Metrics, keys, links and what the tables hold, from Apache Ossie files into
 * the draft (04 §4). A table of the file is matched to an output port; one
 * that matches none is asked for.
 */
export function MetricsImportDialog({
  api,
  draft,
  open,
  onOpenChange,
  onImported,
}: {
  api: MetricsDraftApi;
  draft: SemanticsDraftDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}) {
  const { t } = useTranslation();
  const noteText = useNoteText();
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [existing, setExisting] = useState<"keep" | "replace">("keep");
  const [tables, setTables] = useState<Record<string, string | null>>({});
  const [report, setReport] = useState<OssieImportReportDto | null>(null);
  const [problem, setProblem] = useState<FileProblem | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFiles([]);
    setExisting("keep");
    setTables({});
    setReport(null);
    setProblem(null);
  }, [open]);

  const run = async (choices: ImportChoices) => {
    setBusy(true);
    setProblem(null);
    try {
      const result = await api.importFiles(choices);
      setReport(result);
      if (!result.applied) return;
      toast.success(t("dataProducts.metrics.import.done"));
      onOpenChange(false);
      onImported();
    } catch (cause) {
      setReport(null);
      setProblem(
        await fileProblemOf(cause, t("dataProducts.metrics.import.failed")),
      );
    } finally {
      setBusy(false);
    }
  };
  const check = (changed: Partial<ImportChoices> = {}) =>
    void run({ files, existing, tables, apply: false, ...changed });
  const choose = (name: string, value: string) => {
    const next = { ...tables, [name]: value === LEAVE_OUT ? null : value };
    setTables(next);
    check({ tables: next });
  };

  const open_ = report?.tables.filter((table) => !table.matchedBy) ?? [];
  const brings = report?.items.some(({ action }) =>
    ["new", "changed", "rewrite"].includes(action),
  );
  return (
    <FileImportDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("dataProducts.metrics.import.title")}
      description={t("dataProducts.metrics.import.desc")}
      files={files.map(({ name }) => name)}
      onFiles={(picked) => {
        setFiles(picked);
        setTables({});
        setReport(null);
        check({ files: picked, tables: {} });
      }}
      multiple
      accept=".yaml,.yml,.json"
      hint={t("dataProducts.metrics.import.hint")}
      busy={busy}
      problem={problem}
      canCheck={files.length > 0}
      onCheck={() => check()}
      canImport={brings === true && open_.length === 0}
      onImport={() => void run({ files, existing, tables, apply: true })}
      importLabel={t("fileImport.importDraft")}
      testId="metrics-import"
      report={
        report && (
          <div className="space-y-4">
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">
                {t("dataProducts.metrics.import.tables")}
              </h3>
              <p className="text-sm text-muted-foreground">
                {t("dataProducts.metrics.import.tablesDesc")}
              </p>
              <ul className="space-y-2">
                {report.tables.map((table, index) => (
                  <li
                    key={table.name}
                    className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]"
                  >
                    <Label
                      htmlFor={`import-table-${index}`}
                      className="block min-w-0"
                    >
                      <span className="block break-all">{table.name}</span>
                      <span className="block break-all font-mono text-xs font-normal text-muted-foreground">
                        {table.source}
                      </span>
                    </Label>
                    <Select
                      value={table.portId ?? (table.matchedBy ? LEAVE_OUT : "")}
                      disabled={busy}
                      onValueChange={(value) => choose(table.name, value)}
                    >
                      <SelectTrigger
                        id={`import-table-${index}`}
                        className="h-9 w-full rounded-[4px] border-2 border-border"
                        data-testid={`import-table-${table.name}`}
                      >
                        <SelectValue
                          placeholder={t(
                            "dataProducts.metrics.import.chooseTable",
                          )}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {draft.tables.map(({ id, label }) => (
                          <SelectItem key={id} value={id}>
                            {label}
                          </SelectItem>
                        ))}
                        <SelectItem value={LEAVE_OUT}>
                          {t("dataProducts.metrics.import.leaveOut")}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </li>
                ))}
              </ul>
              {open_.length > 0 && (
                <p className="text-sm" role="status">
                  {t("dataProducts.metrics.import.tableOpen")}
                </p>
              )}
            </section>
            <ImportReportRows
              groups={WHAT.map((what) => ({
                title: t(`dataProducts.metrics.import.what.${what}`),
                rows: report.items
                  .filter((item) => item.what === what)
                  .map((item) => ({
                    name: item.name,
                    of: item.table,
                    action: item.action,
                    notes: item.notes.map(noteText),
                  })),
              }))}
            />
          </div>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor="import-existing">{t("fileImport.existing")}</Label>
        <Select
          value={existing}
          disabled={busy}
          onValueChange={(value) => {
            const next = value as "keep" | "replace";
            setExisting(next);
            if (files.length) check({ existing: next });
          }}
        >
          <SelectTrigger
            id="import-existing"
            className="h-9 w-auto min-w-56 rounded-[4px] border-2 border-border"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="keep">
              {t("dataProducts.metrics.import.keep")}
            </SelectItem>
            <SelectItem value="replace">
              {t("dataProducts.metrics.import.replace")}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
    </FileImportDialog>
  );
}

function useNoteText(): (note: ImportNoteDto) => string {
  const { t } = useTranslation();
  return ({ code, detail }) =>
    code === "column_missing" && !detail
      ? t("dataProducts.metrics.import.note.no_column")
      : t(`dataProducts.metrics.import.note.${code}`, { detail });
}
