"use client";

import * as React from "react";
import { Code2, Lightbulb, RefreshCw, X } from "lucide-react";
import {
  VISUAL_QUERY_MAX_TABLES,
  type VisualQueryExtras,
} from "@workspace/schemas/visual-query";
import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Skeleton,
} from "@workspace/ui/components";
import { SqlEditor } from "@/components/data-query/sql-editor";
import {
  QuerySchemaHistoryBar,
  useQuerySchemaAdapter,
} from "@/components/data-query/use-query-schema-adapter";
import type {
  SchemaRailSection,
  VisualSchemaAi,
  VisualSchemaAiAsk,
  VisualSchemaRightTab,
} from "@/components/visual-schema/types";
import { VisualSchemaWorkspace } from "@/components/visual-schema/visual-schema-workspace";
import {
  resultRows,
  type DescribedColumn,
} from "@/components/visual-schema/lib/result-spec";
import { useTranslation } from "@/hooks/use-translation";
import type { DataProductInputOptionDto } from "@/lib/data-products";
import type { QueryCatalog } from "@/lib/data-query";
import {
  EmbeddedAssistantLauncher,
  EmbeddedAssistantOverlay,
} from "@/components/embedded-assistant/embedded-assistant";
import type { EmbeddedSurface } from "@/components/embedded-assistant/surface";
import { useEmbeddedAssistant } from "@/components/embedded-assistant/use-embedded-assistant";
import { InputConsentMark } from "../input-consent";
import { SuggestedTab } from "./suggested-tab";
import type { PortDesign } from "./use-port-design";

/**
 * Where an output port is designed, the same for a new product and for one
 * that exists: suggestions, SQL and properties on the left, the canvas, and
 * the catalog on the right. Tables come in by dragging from either side.
 */
export function PortDesigner({
  design,
  catalog,
  catalogFailed,
  onRefreshCatalog,
  canEdit = true,
  about,
  ownSlug,
  inputOptions,
  teamName = null,
  extraTabs = [],
  editorPath,
  header,
  described = null,
  assistant,
}: {
  /** What the canvas chat is about: the page the canvas is on. */
  assistant: EmbeddedSurface;
  design: PortDesign;
  catalog: QueryCatalog | null;
  catalogFailed: boolean;
  onRefreshCatalog: () => void;
  canEdit?: boolean;
  /** What suggestions go by. */
  about: { name: string; description: string; productId?: string };
  /** The product itself: its ports are no inputs of its own. */
  ownSlug?: string;
  /** What each table needs before the product may use it. */
  inputOptions?: ReadonlyMap<string, DataProductInputOptionDto> | null;
  teamName?: string | null;
  extraTabs?: VisualSchemaRightTab[];
  editorPath: string;
  /** Above the canvas, in the same frame: which port is open. */
  header?: React.ReactNode;
  /** What the port's SQL returns, from the last preview. */
  described?: readonly DescribedColumn[] | null;
}) {
  const { t } = useTranslation();
  const chat = useEmbeddedAssistant(assistant);
  const aiEnabled = chat.block === null;

  const { store, spec } = design;
  const writtenInSql = Boolean(design.mapping && !design.mapping.ok);
  const askChat = chat.ask;
  // Ask the chat for what the result table still needs, where it can be seen.
  const fillWithAi = React.useCallback(() => {
    const waiting = resultRows(store.getState().spec, catalog, described, writtenInSql)
      .filter((row) => row.source.kind === "none")
      .map((row) => {
        const about = [
          row.description,
          row.type && row.type !== "any"
            ? t(`visualSchema.result.types.${row.type}`)
            : null,
        ].filter(Boolean);
        return about.length ? `${row.name} (${about.join("; ")})` : row.name;
      });
    // Nothing waits for a source: with no rows at all, start from what readers need.
    const rows = store.getState().spec.result?.columns.length ?? 0;
    if (!waiting.length && rows > 0) return;
    askChat(
      waiting.length
        ? `${t("dataProducts.result.fillPrompt")} ${waiting.join("; ")}`
        : t("dataProducts.result.startPrompt"),
    );
  }, [askChat, store, catalog, described, writtenInSql, t]);

  // The inspector asks the same chat, about the same canvas.
  const askFromCanvas = React.useCallback(
    (ask: VisualSchemaAiAsk) => {
      if (ask.kind === "describe-columns") {
        askChat(
          ask.columns.length === 1
            ? t("embeddedAssistant.dataProduct.prompt.describeColumn", {
                column: ask.columns[0] ?? "",
              })
            : t("embeddedAssistant.dataProduct.prompt.describeColumns", {
                columns: ask.columns.join(", "),
              }),
        );
      } else {
        askChat(
          t("embeddedAssistant.dataProduct.prompt.aboutTable", {
            table: ask.sqlName,
          }),
        );
      }
    },
    [askChat, t],
  );
  const canvasAi = React.useMemo<VisualSchemaAi | undefined>(
    () =>
      canEdit
        ? {
            launcher: <EmbeddedAssistantLauncher session={chat} />,
            overlay: (
              <EmbeddedAssistantOverlay
                session={chat}
                placeholder={t("embeddedAssistant.dataProduct.placeholder")}
              />
            ),
            ask: askFromCanvas,
            busy: chat.working !== null || !aiEnabled,
          }
        : undefined,
    [canEdit, chat, askFromCanvas, aiEnabled, t],
  );
  const adapter = useQuerySchemaAdapter(store, catalog, {
    canEdit,
    maxTables: VISUAL_QUERY_MAX_TABLES,
    onRefreshCatalog,
    result: {
      mode: "promise",
      sql: design.sql,
      described,
      writtenInSql,
      fillWithAi: canEdit && aiEnabled ? fillWithAi : undefined,
    },
  });
  const [initialFallbackTab] = React.useState(() =>
    canEdit && spec.tables.length === 0 && design.typed === null
      ? "suggested"
      : "sql",
  );

  const railSections = React.useMemo<SchemaRailSection[]>(() => {
    const kindOf = (assetId: string, sqlName: string) =>
      inputOptions?.get(assetId)?.kind ??
      (sqlName.startsWith("products.")
        ? "upstream_output_port"
        : "catalog_asset");
    return (
      ["catalog_asset", "governed_asset", "upstream_output_port"] as const
    ).map((kind) => ({
      key: kind,
      label: t(`dataProducts.builder.rail.${kind}`),
      hint: t(`dataProducts.builder.rail.${kind}_hint`),
      includes: (table) =>
        !(ownSlug && table.sqlName.startsWith(`products.${ownSlug}.`)) &&
        kindOf(table.assetId, table.sqlName) === kind,
    }));
  }, [inputOptions, ownSlug, t]);

  const renderTableBadge = React.useCallback(
    (assetId: string) => {
      const option = inputOptions?.get(assetId);
      return option ? (
        <InputConsentMark option={option} teamName={teamName} />
      ) : null;
    },
    [inputOptions, teamName],
  );

  if (catalogFailed && !catalog) {
    return (
      <Alert variant="destructive">
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          {t("dataQuery.catalogFailed")}
          <Button size="sm" variant="outline" onClick={onRefreshCatalog}>
            <RefreshCw className="mr-1.5 size-4" aria-hidden />
            {t("dataProducts.builder.reload")}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div
      className="flex h-[min(78vh,820px)] min-h-[480px] flex-col overflow-hidden rounded-[4px] border-2 border-border"
      data-testid="dp-designer"
    >
      {header}
      <div className="min-h-0 flex-1">
        {!catalog ? (
          <Skeleton className="h-full w-full rounded-none" />
        ) : (
          <VisualSchemaWorkspace
            adapter={adapter}
            extensions={{
              resultColumnNote: t("dataProducts.result.contractNote"),
              topLeftSlot: canEdit ? (
                <QuerySchemaHistoryBar adapter={adapter} />
              ) : undefined,
              defaultRightTab: initialFallbackTab,
              ai: canvasAi,
              railSections,
              renderTableBadge,
              rightTabs: [
                ...(canEdit
                  ? [
                      {
                        value: "suggested",
                        label: t("dataProducts.create.suggested"),
                        icon: <Lightbulb className="size-3.5" aria-hidden />,
                        testId: "dp-tab-suggested",
                        content: (
                          <SuggestedTab
                            {...about}
                            catalog={catalog}
                            tables={spec.tables}
                            onAdd={(table) => adapter.addTables([table])}
                          />
                        ),
                      },
                    ]
                  : []),
                {
                  value: "sql",
                  label: t("dataQuery.schema.viewSql"),
                  icon: <Code2 className="size-3.5" aria-hidden />,
                  testId: "dp-tab-sql",
                  content: (
                    <SqlTab
                      design={design}
                      catalog={catalog}
                      canEdit={canEdit}
                      editorPath={editorPath}
                    />
                  ),
                },
                ...extraTabs,
              ],
            }}
          />
        )}
      </div>
    </div>
  );
}

/** The SQL of the port: written by the canvas, or typed and read back. */
function SqlTab({
  design,
  catalog,
  canEdit,
  editorPath,
}: {
  design: PortDesign;
  catalog: QueryCatalog;
  canEdit: boolean;
  editorPath: string;
}) {
  const { t } = useTranslation();
  const { spec, sql, typed, mapping, diagnostics } = design;
  const [confirmRebuild, setConfirmRebuild] = React.useState(false);
  const failed = mapping && !mapping.ok && mapping.reason !== "empty";

  return (
    <div
      className="flex h-full flex-col gap-2.5 p-3"
      data-testid="dp-builder-sql"
    >
      {failed && (
        <div
          className="space-y-1.5 rounded-[4px] border border-[var(--cb-amber)]/50 bg-[var(--cb-amber-soft)]/40 px-2.5 py-1.5 text-xs"
          data-testid="dp-builder-hand-sql"
          data-reason={mapping.reason}
        >
          <p>
            {t(`dataProducts.sqlMap.${mapping.reason}`, {
              detail: mapping.detail ?? "",
            })}{" "}
            {t("dataProducts.sqlMap.staysTyped")}
          </p>
          {canEdit && spec.tables.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => setConfirmRebuild(true)}
              data-testid="dp-builder-rebuild"
            >
              <RefreshCw className="mr-1 size-3" aria-hidden />
              {t("dataProducts.builder.rebuild")}
            </Button>
          )}
        </div>
      )}
      {mapping?.ok && canEdit && (
        <p
          className="text-[11px] text-muted-foreground"
          data-testid="dp-builder-sql-mapped"
        >
          {t(
            mapping.hasComments
              ? "dataProducts.sqlMap.mappedComments"
              : "dataProducts.sqlMap.mapped",
          )}
        </p>
      )}
      {typed === null && spec.tables.length > 0 && diagnostics.length > 0 && (
        <ul className="space-y-1">
          {diagnostics.map((d, index) => (
            <li
              key={`${d.code}-${index}`}
              className="rounded-[4px] border border-destructive/40 bg-destructive/10 px-2 py-1 text-[11px] text-destructive"
              data-testid={`sql-diagnostic-${d.code}`}
            >
              {d.message}
            </li>
          ))}
        </ul>
      )}
      <div className="min-h-[160px] flex-1 overflow-hidden rounded-[4px] border border-border/60">
        <SqlEditor
          value={sql}
          onChange={(next) => {
            if (canEdit && next !== sql) design.type(next);
          }}
          onRun={() => undefined}
          catalog={catalog}
          path={editorPath}
          height="100%"
          readOnly={!canEdit}
        />
      </div>
      {spec.extras && (typed === null || mapping?.ok) && (
        <KeptSql
          extras={spec.extras}
          onChange={canEdit ? design.setExtras : undefined}
        />
      )}
      {!sql.trim() && (
        <p className="text-xs text-muted-foreground">
          {t("dataProducts.builder.emptySql")}
        </p>
      )}

      <AlertDialog open={confirmRebuild} onOpenChange={setConfirmRebuild}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("dataProducts.builder.rebuildTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("dataProducts.builder.rebuildDesc")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={design.rebuild}
              data-testid="dp-builder-rebuild-confirm"
            >
              {t("dataProducts.builder.rebuild")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** What the SQL says beyond the cards: it stays when the canvas changes. */
function KeptSql({
  extras,
  onChange,
}: {
  extras: VisualQueryExtras;
  onChange?: (extras: VisualQueryExtras) => void;
}) {
  const { t } = useTranslation();
  const without = (list: string[] | undefined, index: number) =>
    list?.filter((_, i) => i !== index);
  const rows: { key: string; text: string; rest: VisualQueryExtras }[] = [
    ...(extras.distinct
      ? [
          {
            key: "distinct",
            text: "DISTINCT",
            rest: { ...extras, distinct: undefined },
          },
        ]
      : []),
    ...(extras.select ?? []).map((text, i) => ({
      key: `select-${i}`,
      text,
      rest: { ...extras, select: without(extras.select, i) },
    })),
    ...(extras.where ?? []).map((text, i) => ({
      key: `where-${i}`,
      text: `WHERE ${text}`,
      rest: { ...extras, where: without(extras.where, i) },
    })),
    ...(extras.groupByKept
      ? [
          {
            key: "group",
            text: t("dataProducts.sqlMap.groupByKept"),
            rest: { ...extras, groupByKept: undefined },
          },
        ]
      : []),
    ...(extras.tail
      ? [
          {
            key: "tail",
            text: extras.tail,
            rest: { ...extras, tail: undefined },
          },
        ]
      : []),
  ];
  return (
    <div
      className="max-h-[35%] shrink-0 space-y-1.5 overflow-y-auto"
      data-testid="dp-kept-sql"
    >
      <p className="text-[11px] text-muted-foreground">
        {t("dataProducts.sqlMap.kept")}
      </p>
      <ul className="space-y-1">
        {rows.map((row) => (
          <li
            key={row.key}
            className="flex items-start gap-1 rounded-[4px] border border-border px-2 py-1"
          >
            <code className="min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-[11px]">
              {row.text}
            </code>
            {onChange && (
              <button
                type="button"
                onClick={() => onChange(row.rest)}
                className="shrink-0 cursor-pointer rounded-xs p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label={t("dataProducts.sqlMap.remove", { name: row.text })}
                data-testid={`dp-kept-remove-${row.key}`}
              >
                <X className="size-3" aria-hidden />
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
