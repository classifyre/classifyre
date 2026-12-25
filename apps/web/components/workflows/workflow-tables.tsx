"use client";

import * as React from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronRight,
  Lock,
  Plus,
  Table2,
  Trash2,
} from "lucide-react";
import type {
  WorkflowInputDto,
  WorkflowOutputDto,
  WorkflowResultTableDto,
} from "@workspace/api-client";
import {
  Alert,
  AlertDescription,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components";
import { ColumnAccessChip } from "@/components/governance/column-access-chip";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import type { QueryCatalog, QueryCatalogTable } from "@/lib/data-query";
import { useNsPath } from "@/lib/ns-path";
import { inputNameFor, tableNameProblem } from "@/lib/workflows";

/** The tables of the catalog by asset, as the person looking may use them. */
export function catalogTables(
  catalog: QueryCatalog | null,
): Map<string, QueryCatalogTable> {
  return new Map(
    (catalog?.sources ?? []).flatMap((source) =>
      source.tables.map((table) => [table.assetId, table] as const),
    ),
  );
}

function NameField({
  value,
  all,
  disabled,
  onChange,
  label,
  placeholder,
  testId,
}: {
  value: string;
  all: readonly { name: string }[];
  disabled: boolean;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  testId: string;
}) {
  const { t } = useTranslation();
  const problem = tableNameProblem(value, all);
  return (
    <div className="w-full sm:w-64">
      <Input
        value={value}
        disabled={disabled}
        aria-label={label}
        aria-invalid={problem !== null && problem !== "empty"}
        placeholder={placeholder}
        className="h-9 rounded-[4px] border-2 border-border font-mono text-sm"
        onChange={(event) => onChange(event.target.value)}
        data-testid={testId}
      />
      {problem && problem !== "empty" && (
        <p className="mt-1 text-xs text-destructive">
          {t(`workflows.nameProblem.${problem}` as TranslationKey)}
        </p>
      )}
    </div>
  );
}

/** The tables the code reads, each under the name the code gives it. */
export function WorkflowInputs({
  inputs,
  catalog,
  disabled,
  onChange,
}: {
  inputs: WorkflowInputDto[];
  catalog: QueryCatalog | null;
  disabled: boolean;
  onChange: (inputs: WorkflowInputDto[]) => void;
}) {
  const { t } = useTranslation();
  const tables = React.useMemo(() => catalogTables(catalog), [catalog]);
  const [open, setOpen] = React.useState(false);
  const chosen = new Set(inputs.map((input) => input.assetId));

  const add = (table: QueryCatalogTable) => {
    onChange([
      ...inputs,
      { name: inputNameFor(table.table, inputs), assetId: table.assetId },
    ]);
    setOpen(false);
  };

  return (
    <Card data-testid="workflow-inputs">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">
          {t("workflows.inputs.title")}
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {t("workflows.inputs.description")}
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {inputs.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {t("workflows.inputs.empty")}
          </p>
        )}
        {inputs.map((input, index) => (
          <InputRow
            key={input.assetId}
            input={input}
            inputs={inputs}
            table={tables.get(input.assetId) ?? null}
            loading={!catalog}
            disabled={disabled}
            onRename={(name) =>
              onChange(
                inputs.map((other, at) =>
                  at === index ? { ...other, name } : other,
                ),
              )
            }
            onRemove={() => onChange(inputs.filter((_, at) => at !== index))}
          />
        ))}
        {!disabled && (
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="rounded-[4px] border-2"
                disabled={!catalog}
                data-testid="workflow-add-input"
              >
                <Plus className="mr-1.5 size-4" aria-hidden />
                {t("workflows.inputs.add")}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[420px] max-w-full p-0">
              <Command>
                <CommandInput placeholder={t("workflows.inputs.search")} />
                <CommandList>
                  <CommandEmpty>{t("workflows.inputs.none")}</CommandEmpty>
                  {(catalog?.sources ?? []).map((source) => {
                    const offered = source.tables.filter(
                      (table) => table.canQuery && !chosen.has(table.assetId),
                    );
                    return offered.length ? (
                      <CommandGroup key={source.id} heading={source.name}>
                        {offered.map((table) => (
                          <CommandItem
                            key={table.assetId}
                            value={`${table.sqlName} ${table.assetId}`}
                            onSelect={() => add(table)}
                          >
                            <Table2 className="size-4 shrink-0" aria-hidden />
                            <span className="truncate font-mono text-xs">
                              {table.sqlName}
                            </span>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    ) : null;
                  })}
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        )}
      </CardContent>
    </Card>
  );
}

function InputRow({
  input,
  inputs,
  table,
  loading,
  disabled,
  onRename,
  onRemove,
}: {
  input: WorkflowInputDto;
  inputs: WorkflowInputDto[];
  table: QueryCatalogTable | null;
  loading: boolean;
  disabled: boolean;
  onRename: (name: string) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const [open, setOpen] = React.useState(false);
  const Arrow = open ? ChevronDown : ChevronRight;
  return (
    <div className="rounded-[4px] border" data-testid="workflow-input">
      <div className="flex flex-wrap items-start gap-3 p-3">
        <NameField
          value={input.name}
          all={inputs}
          disabled={disabled}
          onChange={onRename}
          label={t("workflows.inputs.nameLabel")}
          placeholder="orders"
          testId="workflow-input-name"
        />
        <div className="min-w-0 flex-1 pt-2 text-sm">
          {table ? (
            <button
              type="button"
              className="flex max-w-full items-center gap-1.5 text-left"
              aria-expanded={open}
              onClick={() => setOpen((shown) => !shown)}
            >
              <Arrow className="size-4 shrink-0" aria-hidden />
              <span className="truncate font-mono text-xs">
                {table.sqlName}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {t("workflows.inputs.columns", {
                  count: table.columns.length,
                })}
              </span>
            </button>
          ) : (
            <span className="text-xs text-muted-foreground">
              {loading
                ? t("common.loading")
                : t("workflows.inputs.unavailable")}
            </span>
          )}
          {table && !table.canQuery && (
            <p className="mt-1 flex items-start gap-1.5 text-xs text-destructive">
              <Lock className="mt-0.5 size-3 shrink-0" aria-hidden />
              {table.reason ?? t("workflows.inputs.unavailable")}
            </p>
          )}
        </div>
        {!disabled && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-9"
            aria-label={t("workflows.inputs.remove", { name: input.name })}
            onClick={onRemove}
          >
            <Trash2 className="size-4" aria-hidden />
          </Button>
        )}
      </div>
      {open && table && (
        <div className="border-t px-3 py-2">
          <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {table.columns.map((column) => (
              <li
                key={column.name}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <span className="truncate font-mono">{column.name}</span>
                <span className="flex shrink-0 items-center gap-2 text-muted-foreground">
                  {column.type}
                  {/* As the code gets it: masked also for people who may
                      read the table in clear. */}
                  <ColumnAccessChip
                    action={column.access ?? "clear"}
                    mask={column.mask}
                    compact
                  />
                </span>
              </li>
            ))}
          </ul>
          <Link
            href={href(`/assets/${table.assetId}`)}
            className="mt-2 inline-block text-xs underline"
          >
            {t("workflows.openAsset")}
          </Link>
        </div>
      )}
    </div>
  );
}

/** The tables the code writes, and what became of them. */
export function WorkflowOutputs({
  outputs,
  results,
  canKeepResults,
  onChooseStorage,
  canShare,
  disabled,
  onChange,
}: {
  outputs: WorkflowOutputDto[];
  results: WorkflowResultTableDto[];
  canKeepResults: boolean;
  /** Absent for whoever may not. */
  onChooseStorage?: () => void;
  canShare: boolean;
  disabled: boolean;
  onChange: (outputs: WorkflowOutputDto[]) => void;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const resultOf = new Map(results.map((result) => [result.name, result]));
  const patch = (index: number, change: Partial<WorkflowOutputDto>) =>
    onChange(
      outputs.map((output, at) =>
        at === index ? { ...output, ...change } : output,
      ),
    );
  return (
    <Card data-testid="workflow-outputs">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">
          {t("workflows.outputs.title")}
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {t("workflows.outputs.description")}
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {!canKeepResults && outputs.length > 0 && (
          <Alert>
            <AlertDescription className="flex flex-wrap items-center gap-3">
              <span className="min-w-0 flex-1 basis-60">
                {t("workflows.noStorage")}
              </span>
              {onChooseStorage && (
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-[4px] border-2"
                  onClick={onChooseStorage}
                  data-testid="workflow-choose-storage"
                >
                  {t("workflows.chooseStorage")}
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )}
        {outputs.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {t("workflows.outputs.empty")}
          </p>
        )}
        {outputs.map((output, index) => {
          const result = resultOf.get(output.name);
          return (
            <div
              key={index}
              className="rounded-[4px] border p-3"
              data-testid="workflow-output"
            >
              <div className="flex flex-wrap items-start gap-3">
                <NameField
                  value={output.name}
                  all={outputs}
                  disabled={disabled}
                  onChange={(name) => patch(index, { name })}
                  label={t("workflows.outputs.nameLabel")}
                  placeholder="orders_by_country"
                  testId="workflow-output-name"
                />
                <Input
                  value={output.description ?? ""}
                  disabled={disabled}
                  maxLength={1000}
                  aria-label={t("workflows.outputs.descriptionLabel")}
                  placeholder={t("workflows.outputs.descriptionPlaceholder")}
                  className="h-9 min-w-0 flex-1 rounded-[4px] border-2 border-border text-sm"
                  onChange={(event) =>
                    patch(index, { description: event.target.value })
                  }
                />
                {!disabled && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-9"
                    aria-label={t("workflows.outputs.remove", {
                      name: output.name,
                    })}
                    onClick={() =>
                      onChange(outputs.filter((_, at) => at !== index))
                    }
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                )}
              </div>
              {result && (
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  {result.sqlName && (
                    <code className="font-mono">{result.sqlName}</code>
                  )}
                  <Link
                    href={href(`/assets/${result.assetId}`)}
                    className="underline"
                  >
                    {t("workflows.openAsset")}
                  </Link>
                  {canShare && (
                    <Link
                      href={href(
                        `/data-products/new?kind=external&table=${result.assetId}`,
                      )}
                      className="underline"
                      data-testid="workflow-share"
                    >
                      {t("workflows.outputs.share")}
                    </Link>
                  )}
                  {result.reason && (
                    <span className="text-destructive">{result.reason}</span>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {!disabled && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="rounded-[4px] border-2"
            onClick={() => onChange([...outputs, { name: "" }])}
            data-testid="workflow-add-output"
          >
            <Plus className="mr-1.5 size-4" aria-hidden />
            {t("workflows.outputs.add")}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
