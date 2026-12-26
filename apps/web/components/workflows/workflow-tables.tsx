"use client";

import * as React from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronRight,
  Lock,
  Plus,
  Sparkles,
  Table2,
  Trash2,
} from "lucide-react";
import type {
  WorkflowDataProductDto,
  WorkflowDto,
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
import { NamespaceTabs } from "@workspace/ui/components/namespace-tabs";
import { buildCatalogLookup } from "@/components/visual-schema/lib/spec-reducer";
import type { DescribedColumn } from "@/components/visual-schema/lib/result-spec";
import { ColumnAccessChip } from "@/components/governance/column-access-chip";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import type { QueryCatalog, QueryCatalogTable } from "@/lib/data-query";
import { useNsPath } from "@/lib/ns-path";
import { sharePath } from "@/lib/workflow-ports";
import {
  changeTables,
  hasOwnCode,
  onCanvas,
  outputCode,
  replaceCode,
  type WorkflowTables,
} from "@/lib/workflow-starter";
import { MAX_OUTPUTS, inputNameFor, tableNameProblem } from "@/lib/workflows";
import { useEmbeddedAssistant } from "@/components/embedded-assistant/use-embedded-assistant";
import { useTableAssistant } from "./use-table-assistant";
import { WorkflowCanvas } from "./workflow-canvas";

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
function WorkflowInputs({
  inputs,
  drawn,
  catalog,
  disabled,
  onChange,
}: {
  inputs: WorkflowInputDto[];
  /** The ones on a canvas: they come and go with it. */
  drawn: ReadonlySet<string>;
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
            drawn={drawn.has(input.assetId)}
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
  drawn,
  loading,
  disabled,
  onRename,
  onRemove,
}: {
  input: WorkflowInputDto;
  inputs: WorkflowInputDto[];
  table: QueryCatalogTable | null;
  drawn: boolean;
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
        {drawn && (
          <span className="pt-2.5 text-xs text-muted-foreground">
            {t("workflows.inputs.drawn")}
          </span>
        )}
        {!disabled && !drawn && (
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

const FIRST_OUTPUT: WorkflowOutputDto = { name: "result" };

/**
 * The tables a workflow builds and reads, on one canvas per output. Everything
 * here is optional, and what changes here changes the code nobody edited yet.
 */
export function WorkflowTablesEditor({
  workflowId = null,
  draftKey,
  tables,
  catalog,
  catalogFailed,
  onRefreshCatalog,
  results = [],
  products = [],
  builds = null,
  written,
  canKeepResults = true,
  onChooseStorage,
  canShare = false,
  disabled,
  onChange,
}: {
  /** What the chat is kept with; null while the workflow is not saved yet. */
  workflowId?: string | null;
  draftKey?: string;
  tables: WorkflowTables;
  catalog: QueryCatalog | null;
  catalogFailed: boolean;
  onRefreshCatalog: () => void;
  results?: WorkflowResultTableDto[];
  products?: WorkflowDataProductDto[];
  /** The one Data Product its outputs may be shared in; null: a new one. */
  builds?: WorkflowDto["builds"];
  /** The columns the last run or test wrote, by output. */
  written?: ReadonlyMap<string, DescribedColumn[]>;
  canKeepResults?: boolean;
  /** Absent for whoever may not. */
  onChooseStorage?: () => void;
  canShare?: boolean;
  disabled: boolean;
  onChange: (tables: WorkflowTables) => void;
}) {
  const { t } = useTranslation();
  const { outputs } = tables;
  const [picked, setPicked] = React.useState(0);
  const active = Math.min(picked, outputs.length - 1);
  const output = outputs[active];
  const lookup = React.useMemo(() => buildCatalogLookup(catalog), [catalog]);
  const drawn = React.useMemo(() => onCanvas(outputs), [outputs]);
  // The code is written with the catalog: without it nothing may change.
  const locked = disabled || !catalog;

  // The chat may change several things at once, before the page has rendered.
  const latest = React.useRef(tables);
  latest.current = tables;
  const put = (next: WorkflowTables) => {
    latest.current = next;
    onChange(next);
  };
  const change = (next: Parameters<typeof changeTables>[1]) =>
    put(changeTables(latest.current, next, lookup));
  const patch = (next: WorkflowOutputDto) => {
    const { outputs } = latest.current;
    change({
      outputs: outputs.length
        ? outputs.map((one, at) => (at === active ? next : one))
        : [next],
    });
  };
  const add = () => {
    change({
      outputs: [...outputs, { name: inputNameFor("result", outputs) }],
    });
    setPicked(outputs.length);
  };
  const ownCode = output ? hasOwnCode(output, tables, lookup) : false;
  const chat = useEmbeddedAssistant(
    useTableAssistant({
      subject: workflowId,
      draftKey,
      output: output ?? FIRST_OUTPUT,
      catalog,
      written: output && written?.get(output.name),
      onSpark: tables.engineSourceId !== null,
      ownCode,
      canEdit: !disabled,
      onChange: patch,
    }),
  );

  return (
    <div className="space-y-4">
      {/* The canvas fills the card: a frame in a frame would cost its room. */}
      <Card
        className={output && "gap-0 overflow-hidden pb-0"}
        data-testid="workflow-outputs"
      >
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            {t("workflows.outputs.title")}
          </CardTitle>
          <p className="max-w-3xl text-sm text-muted-foreground">
            {t("workflows.outputs.description")}
          </p>
          {!canKeepResults && outputs.length > 0 && (
            <Alert className="mt-3">
              <AlertDescription className="flex flex-wrap items-center gap-3">
                <span className="min-w-0 flex-1 basis-60">
                  {t("workflows.noStorage")}
                </span>
                {onChooseStorage && (
                  <Button
                    type="button"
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
        </CardHeader>
        {output ? (
          <WorkflowCanvas
            key={`${active}/${outputs.length}`}
            output={output}
            catalog={catalog}
            catalogFailed={catalogFailed}
            onRefreshCatalog={onRefreshCatalog}
            canEdit={!disabled}
            code={outputCode(output, tables, lookup)}
            ownCode={ownCode}
            chat={chat}
            onReplaceCode={() =>
              put({ ...tables, cells: replaceCode(output, tables, lookup) })
            }
            written={written?.get(output.name)}
            onChange={patch}
            header={
              <>
                <div className="flex shrink-0 items-center gap-2 border-b bg-muted/35 px-2">
                  <NamespaceTabs
                    className="flex-1"
                    items={outputs.map((one, at) => ({
                      id: String(at),
                      label: one.name || t("workflows.outputs.unnamed"),
                      icon: <Table2 className="size-3.5" />,
                      closable: false,
                    }))}
                    activeId={String(active)}
                    ariaLabel={t("workflows.outputs.title")}
                    closeLabel={(item) => item.label}
                    onActivate={(id) => setPicked(Number(id))}
                    onClose={() => undefined}
                    data-testid="workflow-output-tabs"
                  />
                  {!disabled && outputs.length < MAX_OUTPUTS && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={locked}
                      onClick={add}
                      data-testid="workflow-add-output"
                    >
                      <Plus className="size-4 sm:mr-1.5" aria-hidden />
                      <span className="sr-only sm:not-sr-only">
                        {t("workflows.outputs.add")}
                      </span>
                    </Button>
                  )}
                </div>
                <OutputBar
                  output={output}
                  outputs={outputs}
                  result={results.find(({ name }) => name === output.name)}
                  workflowId={workflowId}
                  products={products.filter(
                    (product) => product.output === output.name,
                  )}
                  shareLink={
                    canShare && workflowId
                      ? sharePath({
                          workflowId,
                          output: output.name,
                          spark: Boolean(tables.engineSourceId),
                          productId: builds?.id,
                        })
                      : null
                  }
                  disabled={locked}
                  onChange={patch}
                  onRemove={() =>
                    change({
                      outputs: outputs.filter((_, at) => at !== active),
                    })
                  }
                />
              </>
            }
          />
        ) : (
          <CardContent>
            <div className="space-y-3 rounded-[4px] border-2 border-dashed p-6">
              <p className="max-w-2xl text-sm text-muted-foreground">
                {t("workflows.outputs.empty")}
              </p>
              {!disabled && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="rounded-[4px] border-2"
                    disabled={locked}
                    onClick={add}
                    data-testid="workflow-add-output"
                  >
                    <Plus className="mr-1.5 size-4" aria-hidden />
                    {t("workflows.outputs.draw")}
                  </Button>
                  {/* Its answers land on a canvas, so it opens with one. */}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="rounded-[4px] border-2"
                    disabled={locked}
                    onClick={() => {
                      add();
                      chat.setOpen(true);
                    }}
                    data-testid="workflow-ask-ai"
                  >
                    <Sparkles className="mr-1.5 size-4" aria-hidden />
                    {t("embeddedAssistant.open")}
                  </Button>
                </div>
              )}
            </div>
          </CardContent>
        )}
      </Card>
      <WorkflowInputs
        inputs={tables.inputs}
        drawn={drawn}
        catalog={catalog}
        disabled={disabled}
        onChange={(inputs) => change({ inputs })}
      />
    </div>
  );
}

/** The open output: its name, what it holds, and what became of it. */
function OutputBar({
  output,
  outputs,
  result,
  workflowId,
  products,
  shareLink,
  disabled,
  onChange,
  onRemove,
}: {
  output: WorkflowOutputDto;
  outputs: WorkflowOutputDto[];
  workflowId: string | null;
  /** The Data Products that share it: it keeps its name for them. */
  products: WorkflowDataProductDto[];
  result?: WorkflowResultTableDto;
  /** Where it is made an output port; null for whoever may not. */
  shareLink: string | null;
  disabled: boolean;
  onChange: (output: WorkflowOutputDto) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  return (
    <div className="shrink-0 border-b p-3" data-testid="workflow-output">
      <div className="flex flex-wrap items-start gap-3">
        <NameField
          value={output.name}
          all={outputs}
          disabled={disabled || products.length > 0}
          onChange={(name) => onChange({ ...output, name })}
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
          className="h-9 min-w-0 flex-1 basis-60 rounded-[4px] border-2 border-border text-sm"
          onChange={(event) =>
            onChange({ ...output, description: event.target.value })
          }
        />
        {!disabled && products.length === 0 && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-9"
            aria-label={t("workflows.outputs.remove", { name: output.name })}
            onClick={onRemove}
            data-testid="workflow-remove-output"
          >
            <Trash2 className="size-4" aria-hidden />
          </Button>
        )}
      </div>
      {workflowId && (result || shareLink || products.length > 0) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          {result?.sqlName && (
            <code className="font-mono">{result.sqlName}</code>
          )}
          {result && (
            <Link
              href={href(`/assets/${result.assetId}`)}
              className="underline"
            >
              {t("workflows.openAsset")}
            </Link>
          )}
          {products.length > 0 && (
            <span
              className="flex flex-wrap items-center gap-x-2"
              data-testid="workflow-output-products"
            >
              <span className="text-muted-foreground">
                {t("workflows.products.sharedBy")}
              </span>
              {products.map((product) => (
                <Link
                  key={`${product.id}/${product.portName}`}
                  href={href(`/data-products/${product.id}`)}
                  className="underline"
                >
                  {product.name}
                </Link>
              ))}
            </span>
          )}
          {shareLink && products.length === 0 && (
            <Link
              href={href(shareLink)}
              className="underline"
              data-testid="workflow-share"
            >
              {t("workflows.outputs.share")}
            </Link>
          )}
          {result?.reason && (
            <span className="text-destructive">{result.reason}</span>
          )}
        </div>
      )}
    </div>
  );
}
