"use client";

import * as React from "react";
import {
  ExternalLink,
  GitBranch,
  Loader2,
  Lock,
  RefreshCw,
  Search,
} from "lucide-react";
import {
  Alert,
  AlertDescription,
  Button,
  Checkbox,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SourceIcon,
  ToneBadge,
} from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";
import type { StatusTone } from "@workspace/ui/lib/status-tone";
import { tileActiveClass, tileIdleClass } from "@/components/panel-card";
import { useTranslation } from "@/hooks/use-translation";
import {
  apiErrorMessage,
  fetchExternalTarget,
  type ExternalTargetDto,
} from "@/lib/data-products";
import type { QueryCatalog } from "@/lib/data-query";
import { InheritedTag } from "../inherited-tag";

/** Radix selects cannot hold an empty value. */
const NONE = "none";

/** What an external port is set to share, as the page keeps it. */
export interface ExternalDraft {
  targetAssetId: string;
  columns: string[];
  transformationUrl: string;
  linkedAssetId: string;
}

export const EMPTY_EXTERNAL: ExternalDraft = {
  targetAssetId: "",
  columns: [],
  transformationUrl: "",
  linkedAssetId: "",
};

/** The request body for a draft that has a table and columns; else null. */
export function externalSpecOf(draft: ExternalDraft) {
  if (!draft.targetAssetId || draft.columns.length === 0) return null;
  return {
    targetAssetId: draft.targetAssetId,
    columns: draft.columns,
    transformationUrl: draft.transformationUrl.trim() || undefined,
    linkedAssetId: draft.linkedAssetId || undefined,
  };
}

export const LINEAGE_TONE: Record<
  ExternalTargetDto["lineageCoverage"],
  StatusTone
> = {
  column: "done",
  table: "progress",
  none: "idle",
};

/**
 * The design step of an external Data Product: pick one scanned table that a
 * pipeline outside Classifyre builds, then the columns readers get. Columns a
 * Data Product may never share (restricted here or upstream) cannot be
 * picked; the masks each column inherits show before anything is published.
 */
export function ExternalTableDesigner({
  catalog,
  catalogFailed,
  onRefreshCatalog,
  value,
  onChange,
  fixed = false,
  disabled = false,
}: {
  catalog: QueryCatalog | null;
  catalogFailed: boolean;
  onRefreshCatalog: () => void;
  value: ExternalDraft;
  onChange: (next: ExternalDraft) => void;
  /**
   * A workflow of this workspace builds the table: only its columns are
   * chosen, and all of them are until somebody takes one away.
   */
  fixed?: boolean;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = React.useState("");
  const [target, setTarget] = React.useState<ExternalTargetDto | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Tables built outside Classifyre: scanned ones it can read, never the
  // ports of other products (that is a chain, built as a live query) nor what a
  // workflow builds (which is a way of its own, tied to the workflow).
  const tables = React.useMemo(
    () =>
      (catalog?.sources ?? [])
        .filter((source) => !["DATA_PRODUCT", "WORKFLOW"].includes(source.type))
        .flatMap((source) =>
          source.tables
            .filter((table) => table.queryable)
            .map((table) => ({ source, table })),
        ),
    [catalog],
  );
  const needle = query.trim().toLowerCase();
  const shown = needle
    ? tables.filter(
        ({ table, source }) =>
          table.sqlName.toLowerCase().includes(needle) ||
          source.name.toLowerCase().includes(needle),
      )
    : tables;

  const latest = React.useRef(value);
  latest.current = value;
  const targetAssetId = value.targetAssetId;
  React.useEffect(() => {
    if (!targetAssetId) {
      setTarget(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    fetchExternalTarget(targetAssetId)
      .then((next) => {
        if (!alive) return;
        setTarget(next);
        // Keep only what may be shared, spelled as the table has it.
        const allowed = new Map(
          next.columns
            .filter((c) => !c.restricted)
            .map((c) => [c.column.name.toLowerCase(), c.column.name] as const),
        );
        const { columns } = latest.current;
        const kept =
          fixed && columns.length === 0
            ? [...allowed.values()]
            : columns.flatMap((c) => allowed.get(c.toLowerCase()) ?? []);
        if (kept.join("\u0000") !== latest.current.columns.join("\u0000")) {
          onChange({ ...latest.current, columns: kept });
        }
      })
      .catch(async (err) => {
        const message = await apiErrorMessage(err);
        if (!alive) return;
        setTarget(null);
        setError(message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
    // onChange is the page's setter; the table is what asks again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetAssetId, fixed]);

  const pick = (assetId: string) =>
    onChange({
      ...value,
      targetAssetId: assetId,
      columns: [],
      linkedAssetId: "",
    });
  const selectable = (target?.columns ?? []).filter((c) => !c.restricted);
  const chosen = new Set(value.columns.map((c) => c.toLowerCase()));
  const toggle = (name: string, on: boolean) =>
    onChange({
      ...value,
      columns: on
        ? [...value.columns, name]
        : value.columns.filter((c) => c.toLowerCase() !== name.toLowerCase()),
    });

  return (
    <div
      className={cn(
        "grid gap-4",
        !fixed && "lg:grid-cols-[18rem_minmax(0,1fr)]",
      )}
      data-testid="dp-external-designer"
    >
      {!fixed && (
        <div className="flex min-h-0 flex-col gap-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("dataProducts.external.searchTables")}
                className="h-8 pl-7 text-xs"
                data-testid="dp-external-search"
              />
            </div>
            <Button
              size="icon"
              variant="outline"
              className="size-8"
              onClick={onRefreshCatalog}
              aria-label={t("dataProducts.external.refresh")}
              title={t("dataProducts.external.refresh")}
            >
              <RefreshCw className="size-3.5" aria-hidden />
            </Button>
          </div>
          {catalogFailed ? (
            <p className="text-xs text-destructive">
              {t("dataProducts.external.catalogFailed")}
            </p>
          ) : !catalog ? (
            <p className="inline-flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              {t("dataProducts.external.loadingTables")}
            </p>
          ) : (
            <ul
              className="max-h-[28rem] space-y-1.5 overflow-y-auto pr-1"
              data-testid="dp-external-tables"
            >
              {shown.map(({ source, table }) => {
                const active = table.assetId === value.targetAssetId;
                return (
                  <li key={table.assetId}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => pick(table.assetId)}
                      className={`w-full cursor-pointer rounded-[4px] border-2 px-2.5 py-2 text-left ${
                        active ? tileActiveClass : tileIdleClass
                      }`}
                      data-testid={`dp-external-table-${table.assetId}`}
                    >
                      <span className="flex items-center gap-1.5">
                        <SourceIcon source={source.type} size="sm" />
                        <span
                          className="min-w-0 truncate font-mono text-xs font-semibold"
                          title={table.sqlName}
                        >
                          {table.sqlName.split(".").slice(1).join(".")}
                        </span>
                      </span>
                      <span className="mt-0.5 block text-[11px] opacity-70">
                        {t("dataProducts.suggest.columns", {
                          source: source.name,
                          count: table.columns.length,
                        })}
                      </span>
                    </button>
                  </li>
                );
              })}
              {shown.length === 0 && (
                <li className="rounded-[4px] border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
                  {t("dataProducts.external.noTables")}
                </li>
              )}
            </ul>
          )}
        </div>
      )}

      <div className="min-w-0 space-y-4">
        {!value.targetAssetId ? (
          <p className="rounded-[4px] border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
            {t("dataProducts.external.pickTable")}
          </p>
        ) : loading && !target ? (
          <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {t("dataProducts.external.loadingTable")}
          </p>
        ) : error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : target ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-semibold">
                {target.sqlName}
              </span>
              <ToneBadge
                tone={LINEAGE_TONE[target.lineageCoverage]}
                data-testid="dp-external-lineage"
              >
                <GitBranch className="mr-1 inline size-3" aria-hidden />
                {t(`dataProducts.external.lineage.${target.lineageCoverage}`)}
              </ToneBadge>
            </div>
            <p className="text-xs text-muted-foreground">
              {target.builtFrom.length > 0
                ? t("dataProducts.external.builtFrom", {
                    list: target.builtFrom.map((u) => u.name).join(", "),
                  })
                : t(
                    `dataProducts.external.lineageHint.${target.lineageCoverage}`,
                  )}
            </p>
            {target.warnings.length > 0 && (
              <Alert data-testid="dp-external-warnings">
                <AlertDescription>
                  <ul className="list-disc space-y-1 pl-4 text-xs">
                    {target.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            <div className="rounded-[4px] border-2 border-border">
              <div className="flex items-center justify-between gap-2 border-b-2 border-border px-3 py-2">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wide">
                  {t("dataProducts.external.columns", {
                    count: value.columns.length,
                    total: selectable.length,
                  })}
                </span>
                <span className="flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs"
                    disabled={disabled}
                    onClick={() =>
                      onChange({
                        ...value,
                        columns: selectable.map((c) => c.column.name),
                      })
                    }
                    data-testid="dp-external-all"
                  >
                    {t("dataProducts.external.all")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs"
                    disabled={disabled}
                    onClick={() => onChange({ ...value, columns: [] })}
                  >
                    {t("dataProducts.external.none")}
                  </Button>
                </span>
              </div>
              <ul className="divide-y divide-border">
                {target.columns.map(({ column, restricted, restrictedVia }) => {
                  const id = `dp-external-col-${column.name}`;
                  return (
                    <li
                      key={column.name}
                      className="flex items-center gap-3 px-3 py-1.5"
                    >
                      <Checkbox
                        id={id}
                        checked={
                          !restricted && chosen.has(column.name.toLowerCase())
                        }
                        disabled={disabled || restricted}
                        onCheckedChange={(on) =>
                          toggle(column.name, on === true)
                        }
                        data-testid={id}
                      />
                      <label
                        htmlFor={id}
                        className={`min-w-0 flex-1 truncate font-mono text-xs ${
                          restricted ? "text-muted-foreground line-through" : ""
                        }`}
                      >
                        {column.name}
                      </label>
                      <span className="hidden font-mono text-[10px] text-muted-foreground sm:inline">
                        {column.type}
                      </span>
                      {restricted ? (
                        <ToneBadge
                          tone="error"
                          title={restrictedVia ?? undefined}
                        >
                          <Lock className="mr-1 inline size-3" aria-hidden />
                          {restrictedVia
                            ? t("dataProducts.external.restrictedVia", {
                                table: restrictedVia,
                              })
                            : t("dataProducts.external.restricted")}
                        </ToneBadge>
                      ) : (
                        <InheritedTag
                          floor={column.floor}
                          from={column.from}
                          traced={column.traced}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </>
        ) : null}

        {!fixed && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="dp-external-url">
                {t("dataProducts.external.transformationUrl")}
              </Label>
              <div className="relative">
                <ExternalLink
                  className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  id="dp-external-url"
                  type="url"
                  className="pl-7"
                  disabled={disabled}
                  value={value.transformationUrl}
                  placeholder="https://github.com/acme/dbt/blob/main/models/orders.sql"
                  onChange={(e) =>
                    onChange({ ...value, transformationUrl: e.target.value })
                  }
                  data-testid="dp-external-url"
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                {t("dataProducts.external.transformationUrlHint")}
              </p>
            </div>
            {(target?.builders.length ?? 0) > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="dp-external-builder">
                  {t("dataProducts.external.builder")}
                </Label>
                <Select
                  value={value.linkedAssetId || NONE}
                  onValueChange={(next) =>
                    onChange({
                      ...value,
                      linkedAssetId: next === NONE ? "" : next,
                    })
                  }
                >
                  <SelectTrigger id="dp-external-builder">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>
                      {t("dataProducts.external.noBuilder")}
                    </SelectItem>
                    {target!.builders.map((b) => (
                      <SelectItem key={b.assetId} value={b.assetId}>
                        {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
