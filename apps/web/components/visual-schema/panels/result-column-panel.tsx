"use client";

import * as React from "react";
import {
  ArrowLeft,
  Link2,
  Sigma,
  Sparkles,
  SquareFunction,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  VISUAL_QUERY_RESULT_TYPES,
  type VisualQueryResultType,
} from "@workspace/schemas/visual-query";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { ScrollArea } from "@workspace/ui/components/scroll-area";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { Textarea } from "@workspace/ui/components/textarea";
import { GlossaryTermsPicker } from "@/components/data-products/glossary-terms-picker";
import { useTranslation } from "@/hooks/use-translation";
import { stripAlias } from "../lib/result-calc";
import type { ResultRow } from "../lib/result-spec";
import type {
  ResultTableChoice,
  VisualSchemaAi,
  VisualSchemaResultApi,
} from "../types";

const MAX_EXAMPLES = 5;
const MAX_EXAMPLE_LENGTH = 200;
const MAX_DESCRIPTION = 2000;

/**
 * Everything about one result column: its name, what it means, what type
 * it should have, examples, its glossary term, and where its values come
 * from.
 */
export function ResultColumnPanel({
  row,
  api,
  tables,
  canEdit,
  ai,
  note,
  onOpenFormula,
  onClose,
}: {
  row: ResultRow;
  api: VisualSchemaResultApi;
  tables: ResultTableChoice[];
  canEdit: boolean;
  /** The page's chat, asked to write the description. */
  ai?: VisualSchemaAi;
  /** Below the description, e.g. where the descriptions go. */
  note?: React.ReactNode;
  /** Write the row as a formula, in the dialog the workspace holds. */
  onOpenFormula: (name: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const editable = canEdit;
  const renamable = editable && !api.writtenInSql;
  const aliasOf = (tableId: string) =>
    tables.find((tbl) => tbl.id === tableId)?.alias ?? "?";
  const source = row.source;

  return (
    <ScrollArea className="h-full" data-testid="vs-result-column-panel">
      <div className="space-y-4 p-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xs p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label={t("visualSchema.result.panel.back")}
          >
            <ArrowLeft className="size-3.5" aria-hidden />
          </button>
          <span className="font-mono text-[10px] font-bold tracking-[0.14em] text-muted-foreground uppercase">
            {t("visualSchema.result.panel.title")}
          </span>
        </div>

        <NameField row={row} api={api} disabled={!renamable} />

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="vs-result-col-description" className="text-xs">
              {t("visualSchema.result.panel.description")}
            </Label>
            {ai && editable ? (
              <button
                type="button"
                onClick={() =>
                  ai.ask({ kind: "describe-columns", columns: [row.name] })
                }
                disabled={ai.busy}
                className="inline-flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[11px] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-40"
                data-testid="vs-result-col-describe-ai"
              >
                <Sparkles aria-hidden className="size-3" />
                {t("visualSchema.properties.resultColumns.describeOne")}
              </button>
            ) : null}
          </div>
          <DescriptionField row={row} api={api} disabled={!editable} />
          {note && <p className="text-[11px] text-muted-foreground">{note}</p>}
        </div>

        <div className="space-y-1">
          <Label className="text-xs">{t("visualSchema.result.panel.type")}</Label>
          <Select
            value={row.type ?? "any"}
            disabled={!editable}
            onValueChange={(value) =>
              api.updateColumn(row.name, {
                type: value === "any" ? null : (value as VisualQueryResultType),
              })
            }
          >
            <SelectTrigger className="h-8 w-full text-xs" data-testid="vs-result-col-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {VISUAL_QUERY_RESULT_TYPES.map((type) => (
                <SelectItem key={type} value={type} className="text-xs">
                  {t(`visualSchema.result.types.${type}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {row.actualType && (
            <p
              className={
                row.typeMismatch
                  ? "text-[11px] text-[var(--cb-amber)]"
                  : "text-[11px] text-muted-foreground"
              }
            >
              {row.typeMismatch
                ? t("visualSchema.result.mismatch", {
                    expected: t(`visualSchema.result.expect.${row.type ?? "any"}`),
                    actual: row.actualType.toUpperCase(),
                  })
                : t("visualSchema.result.panel.actualType", {
                    type: row.actualType.toUpperCase(),
                  })}
            </p>
          )}
        </div>

        <ExamplesField row={row} api={api} disabled={!editable} />

        <div className="space-y-1">
          <Label className="text-xs">{t("visualSchema.result.panel.term")}</Label>
          <GlossaryTermsPicker
            value={row.term ? [row.term] : []}
            disabled={!editable}
            testId="vs-result-col-term"
            onChange={(next) =>
              api.updateColumn(row.name, { term: next.at(-1) ?? null })
            }
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">{t("visualSchema.result.panel.source")}</Label>
          <div
            className="space-y-2 rounded-xs border border-border/70 bg-muted/20 p-2"
            data-testid="vs-result-col-source"
            data-state={source.kind}
          >
            <SourceSummary row={row} aliasOf={aliasOf} />
            {editable && !api.writtenInSql && (
              <>
                <LinkPicker
                  row={row}
                  tables={tables}
                  onPick={(tableId, column) => api.link(row.name, { tableId, column })}
                />
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 text-xs"
                    onClick={() => onOpenFormula(row.name)}
                  >
                    <SquareFunction className="size-3" aria-hidden />
                    {source.kind === "formula" || source.kind === "aggregate"
                      ? t("visualSchema.result.panel.editFormula")
                      : t("visualSchema.result.panel.writeFormula")}
                  </Button>
                  {source.kind !== "none" && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 gap-1 text-xs"
                      onClick={() => api.unlink(row.name)}
                      data-testid="vs-result-col-unlink"
                    >
                      <Unlink className="size-3" aria-hidden />
                      {t("visualSchema.result.menu.unlink")}
                    </Button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {editable && !api.writtenInSql && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-1.5 text-xs text-destructive hover:text-destructive"
            onClick={() => {
              api.removeColumn(row.name);
              onClose();
            }}
            data-testid="vs-result-col-remove"
          >
            <Trash2 className="size-3" aria-hidden />
            {t("visualSchema.result.menu.remove")}
          </Button>
        )}
      </div>
    </ScrollArea>
  );
}

function NameField({
  row,
  api,
  disabled,
}: {
  row: ResultRow;
  api: VisualSchemaResultApi;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const [value, setValue] = React.useState(row.name);
  const [problem, setProblem] = React.useState<string | null>(null);
  React.useEffect(() => {
    setValue(row.name);
    setProblem(null);
  }, [row.name]);
  const save = () => {
    const next = value.trim();
    if (next === row.name) return;
    const error = api.updateColumn(row.name, { name: next });
    if (error) setProblem(t(`visualSchema.result.errors.${error}`, { name: next }));
  };
  return (
    <div className="space-y-1">
      <Label htmlFor="vs-result-col-name" className="text-xs">
        {t("visualSchema.result.panel.name")}
      </Label>
      <Input
        id="vs-result-col-name"
        value={value}
        disabled={disabled}
        onChange={(e) => {
          setValue(e.target.value);
          setProblem(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") {
            setValue(row.name);
            setProblem(null);
          }
        }}
        onBlur={save}
        aria-invalid={problem ? true : undefined}
        className="h-8 font-mono text-xs"
        data-testid="vs-result-col-name"
      />
      {problem && (
        <p className="text-[11px] text-destructive" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

function DescriptionField({
  row,
  api,
  disabled,
}: {
  row: ResultRow;
  api: VisualSchemaResultApi;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const [value, setValue] = React.useState(row.description ?? "");
  React.useEffect(() => setValue(row.description ?? ""), [row.name, row.description]);
  return (
    <Textarea
      id="vs-result-col-description"
      value={value}
      disabled={disabled}
      maxLength={MAX_DESCRIPTION}
      rows={3}
      placeholder={t("visualSchema.result.panel.descriptionPlaceholder")}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => {
        const next = value.trim();
        if (next === (row.description ?? "")) return;
        api.updateColumn(row.name, { description: next || null });
      }}
      className="min-h-16 text-xs"
      data-testid="vs-result-col-description"
    />
  );
}

function ExamplesField({
  row,
  api,
  disabled,
}: {
  row: ResultRow;
  api: VisualSchemaResultApi;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const [value, setValue] = React.useState("");
  const examples = row.examples ?? [];
  const full = examples.length >= MAX_EXAMPLES;
  const add = () => {
    const next = value.trim().slice(0, MAX_EXAMPLE_LENGTH);
    if (!next || full) return;
    if (!examples.includes(next)) {
      api.updateColumn(row.name, { examples: [...examples, next] });
    }
    setValue("");
  };
  return (
    <div className="space-y-1">
      <Label htmlFor="vs-result-col-example" className="text-xs">
        {t("visualSchema.result.panel.examples")}
      </Label>
      {examples.length > 0 && (
        <div className="flex flex-wrap gap-1" data-testid="vs-result-col-examples">
          {examples.map((example) => (
            <span
              key={example}
              className="inline-flex max-w-full items-center gap-1 rounded-xs border border-border bg-muted/40 px-1.5 py-px font-mono text-[10px]"
            >
              <span className="truncate">{example}</span>
              {!disabled && (
                <button
                  type="button"
                  onClick={() =>
                    api.updateColumn(row.name, {
                      examples: examples.filter((e) => e !== example),
                    })
                  }
                  className="text-muted-foreground hover:text-foreground"
                  aria-label={t("visualSchema.result.panel.removeExample", { example })}
                >
                  <X className="size-2.5" aria-hidden />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      {!disabled && !full && (
        <Input
          id="vs-result-col-example"
          value={value}
          maxLength={MAX_EXAMPLE_LENGTH}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          onBlur={add}
          placeholder={t("visualSchema.result.panel.examplePlaceholder")}
          className="h-8 font-mono text-xs"
          data-testid="vs-result-col-example"
        />
      )}
      <p className="text-[11px] text-muted-foreground">
        {t("visualSchema.result.panel.examplesHint")}
      </p>
    </div>
  );
}

function SourceSummary({
  row,
  aliasOf,
}: {
  row: ResultRow;
  aliasOf: (tableId: string) => string;
}) {
  const { t } = useTranslation();
  const source = row.source;
  switch (source.kind) {
    case "column":
      return (
        <p className="flex items-center gap-1 font-mono text-xs">
          <Link2 className="size-3 shrink-0 text-muted-foreground" aria-hidden />
          {`${aliasOf(source.tableId)}.${source.column}`}
        </p>
      );
    case "aggregate":
      return (
        <p className="flex items-center gap-1 font-mono text-xs break-all">
          <Sigma className="size-3 shrink-0 text-muted-foreground" aria-hidden />
          {stripAlias(source.text)}
        </p>
      );
    case "formula":
      return (
        <p className="flex items-center gap-1 font-mono text-xs break-all">
          <SquareFunction className="size-3 shrink-0 text-muted-foreground" aria-hidden />
          {stripAlias(source.text)}
        </p>
      );
    case "sql":
      return (
        <p className="text-xs text-muted-foreground">
          {t("visualSchema.result.panel.fromSql")}
        </p>
      );
    case "none":
      return (
        <p className="text-xs text-[var(--cb-amber)]">
          {t("visualSchema.result.panel.needsSource")}
        </p>
      );
  }
}

function LinkPicker({
  row,
  tables,
  onPick,
}: {
  row: ResultRow;
  tables: ResultTableChoice[];
  onPick: (tableId: string, column: string) => void;
}) {
  const { t } = useTranslation();
  const source = row.source;
  const current =
    source.kind === "column" ? `${source.tableId}\u0000${source.column}` : "";
  if (tables.length === 0) {
    return (
      <p className="text-[11px] text-muted-foreground">
        {t("visualSchema.result.panel.noTables")}
      </p>
    );
  }
  return (
    <Select
      value={current}
      onValueChange={(value) => {
        const [tableId, column] = value.split("\u0000");
        if (!tableId || !column) return;
        onPick(tableId, column);
        toast.dismiss();
      }}
    >
      <SelectTrigger className="h-8 w-full text-xs" data-testid="vs-result-col-link">
        <SelectValue placeholder={t("visualSchema.result.panel.linkPlaceholder")} />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {tables.map((table) => (
          <SelectGroup key={table.id}>
            <SelectLabel className="font-mono text-[10px]">{table.alias}</SelectLabel>
            {table.columns.map((column) => (
              <SelectItem
                key={column.name}
                value={`${table.id}\u0000${column.name}`}
                className="font-mono text-xs"
              >
                {`${table.alias}.${column.name}`}
                {column.type && (
                  <span className="ml-2 text-[10px] text-muted-foreground uppercase">
                    {column.type.split("(")[0]}
                  </span>
                )}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}
