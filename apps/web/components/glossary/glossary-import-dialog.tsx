"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
} from "@workspace/ui/components";
import {
  FileImportDialog,
  ImportReportRows,
  type ImportRowAction,
} from "@/components/files/file-import-dialog";
import { useTranslation } from "@/hooks/use-translation";
import {
  fileProblemOf,
  glossaryFormatOf,
  type FileProblem,
} from "@/lib/file-import";
import { importGlossary, type ImportReport } from "@/lib/semantic-api";

type Format = "csv" | "skos" | "ossie";
type Conflict = "skip" | "overwrite" | "merge-labels";

const ACTIONS: Record<string, ImportRowAction> = {
  create: "new",
  update: "changed",
  skip: "kept",
  conflict: "left_out",
  refused: "left_out",
};

/** What stays as it is needs no reason: somebody chose that above. */
const reasonOf = ({ action, reason }: { action: string; reason?: string }) =>
  reason && action !== "skip" ? [reason] : [];

/** Terms, or business objects with their properties, from a file. */
export function GlossaryImportDialog({
  open,
  onOpenChange,
  onImported,
  initialFormat = "csv",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
  initialFormat?: Format;
}) {
  const { t } = useTranslation();
  const [format, setFormat] = React.useState<Format>(initialFormat);
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [content, setContent] = React.useState("");
  const [asDraft, setAsDraft] = React.useState(false);
  const [conflict, setConflict] = React.useState<Conflict>("skip");
  const [report, setReport] = React.useState<ImportReport | null>(null);
  const [problem, setProblem] = React.useState<FileProblem | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setFormat(initialFormat);
    setFileName(null);
    setContent("");
    setReport(null);
    setProblem(null);
  }, [open, initialFormat]);

  /** Another choice, another outcome. */
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setReport(null);
      setProblem(null);
    };

  async function run(dryRun: boolean) {
    setBusy(true);
    setProblem(null);
    try {
      const result = await importGlossary({
        format,
        content,
        dryRun,
        conflict,
        asDraft,
      });
      setReport(result);
      if (dryRun) return;
      toast.success(
        format === "ossie"
          ? t("glossary.import.doneDraft")
          : t("glossary.import.done"),
      );
      onImported();
      onOpenChange(false);
    } catch (cause) {
      setReport(null);
      setProblem(await fileProblemOf(cause, t("glossary.import.failed")));
    } finally {
      setBusy(false);
    }
  }

  const isReady = content.trim().length > 0;
  const ossie = format === "ossie";
  return (
    <FileImportDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("glossary.import.title")}
      description={t("glossary.import.description")}
      files={fileName ? [fileName] : []}
      onFiles={([file]) => {
        if (!file) return;
        change(setContent)(file.content);
        setFileName(file.name);
        setFormat(glossaryFormatOf(file));
      }}
      accept=".csv,.json,.jsonld,.yaml,.yml"
      busy={busy}
      problem={problem}
      canCheck={isReady}
      onCheck={() => void run(true)}
      canImport={isReady}
      onImport={() => void run(false)}
      importLabel={
        ossie ? t("fileImport.importDraft") : t("glossary.import.run")
      }
      testId="glossary-import"
      report={
        report && (
          <div className="space-y-3">
            <ImportReportRows
              groups={[
                {
                  title: t("glossary.import.terms"),
                  rows: report.items.map((item) => ({
                    name: item.term || String(item.row),
                    action: ACTIONS[item.action] ?? "left_out",
                    notes: reasonOf(item),
                  })),
                },
                {
                  title: t("glossary.model.columns.properties"),
                  rows: (report.properties ?? []).map((item) => ({
                    name: item.label,
                    of: item.term,
                    action: ACTIONS[item.action] ?? "left_out",
                    notes: reasonOf(item),
                  })),
                },
                {
                  title: t("glossary.import.relations"),
                  rows: report.relations.map((item) => ({
                    name: `${item.from} → ${item.to}`,
                    action: "left_out" as const,
                    notes: [item.reason],
                  })),
                },
              ]}
            />
            {report.notes?.map((note) => (
              <p key={note} className="text-sm text-muted-foreground">
                {note}
              </p>
            ))}
          </div>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <Select
          value={format}
          onValueChange={(value) => change(setFormat)(value as Format)}
        >
          <SelectTrigger
            className="h-9 w-auto min-w-40 rounded-[4px] border-2 border-border"
            aria-label={t("glossary.import.format")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="csv">CSV</SelectItem>
            <SelectItem value="skos">SKOS (JSON-LD)</SelectItem>
            <SelectItem value="ossie">{t("glossary.import.ossie")}</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={conflict}
          onValueChange={(value) => change(setConflict)(value as Conflict)}
        >
          <SelectTrigger
            className="h-9 w-auto min-w-56 max-w-full rounded-[4px] border-2 border-border"
            aria-label={t("fileImport.existing")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="skip">
              {t("glossary.import.conflictSkip")}
            </SelectItem>
            <SelectItem value="merge-labels">
              {t("glossary.import.conflictMerge")}
            </SelectItem>
            <SelectItem value="overwrite">
              {t("glossary.import.conflictOverwrite")}
            </SelectItem>
          </SelectContent>
        </Select>
        {!ossie && (
          <label className="flex items-center gap-2 text-xs">
            <Switch checked={asDraft} onCheckedChange={setAsDraft} />
            {t("glossary.import.asDraft")}
          </label>
        )}
      </div>
      {ossie && (
        <p className="text-sm text-muted-foreground">
          {t("glossary.import.ossieHint")}
        </p>
      )}
      <Textarea
        value={content}
        rows={8}
        onChange={(event) => {
          change(setContent)(event.target.value);
          setFileName(null);
        }}
        placeholder={t("glossary.import.placeholder")}
        aria-label={t("glossary.import.content")}
        className="max-h-[25dvh] font-mono text-xs"
      />
    </FileImportDialog>
  );
}
