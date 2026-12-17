"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useStore } from "zustand";
import {
  Code2,
  GitBranch,
  Loader2,
  PackagePlus,
  Play,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import {
  EMPTY_VISUAL_QUERY_SPEC,
  VISUAL_QUERY_MAX_TABLES,
  VisualQuerySpecSchema,
  type VisualQuerySpec,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  ToneBadge,
} from "@workspace/ui/components";
import { DetailBackButton } from "@/components/detail-back-button";
import { ResultsGrid } from "@/components/data-query/results-grid";
import { SqlEditor } from "@/components/data-query/sql-editor";
import { createQuerySchemaStore } from "@/components/data-query/query-schema-store";
import {
  QuerySchemaHistoryBar,
  useQuerySchemaAdapter,
} from "@/components/data-query/use-query-schema-adapter";
import type { SchemaRailSection } from "@/components/visual-schema/types";
import { VisualSchemaWorkspace } from "@/components/visual-schema/visual-schema-workspace";
import { useRemainingViewportHeight } from "@/hooks/use-remaining-viewport-height";
import { useTranslation } from "@/hooks/use-translation";
import {
  fetchCatalog,
  fetchRows,
  runErrorMessage,
  startQuery,
  waitForRun,
  type QueryCatalog,
  type QueryRows,
} from "@/lib/data-query";
import {
  apiErrorMessage,
  fetchDataProduct,
  publishOutputPort,
  requestInputConsent,
  saveOutputPortDraft,
  useDataProduct,
  useDataProductInputOptions,
  type DataProductDto,
  type DataProductInputOptionDto,
  type DataProductInputPortDto,
  type DataProductOutputPortDto,
  type SavedOutputPortDraftDto,
} from "@/lib/data-products";
import { createDraftAutosave, type DraftSaveState } from "@/lib/draft-autosave";
import { useNsPath } from "@/lib/ns-path";
import { ClaimProductButton } from "../claim-product-dialog";
import { DataProductLifecycleBadge } from "../data-product-badges";
import { InputConsentMark } from "../input-consent";
import { OutputPortInputsList } from "../output-port-cards";
import { OutputPreview, useOutputPreview } from "../output-preview";
import { PublishDataProductSheet } from "../publish-data-product-sheet";

interface DraftContent {
  spec: VisualQuerySpec;
  sql: string;
  sqlEdited: boolean;
}

/** 409 from saving a draft means a newer one; a retired product is 409 too. */
async function isDraftConflict(error: unknown): Promise<boolean> {
  const response = (error as { response?: Response })?.response;
  if (response?.status !== 409) return false;
  const body = (await response.clone().json().catch(() => null)) as {
    code?: string;
  } | null;
  return body?.code === "DRAFT_CHANGED";
}

/**
 * `/data-products/{id}/build`: design an output port on the workbench's
 * canvas. Tables come from the catalog, governed assets and other Data
 * Products; joins write the SQL, or the SQL is written by hand.
 */
export function DataProductBuilder({
  id,
  portId,
}: {
  id: string;
  portId: string | null;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const href = useNsPath();
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const height = useRemainingViewportHeight(containerRef);
  const { data: product, error, setData } = useDataProduct(id);
  const { data: inputOptions, reload: reloadOptions } =
    useDataProductInputOptions(product?.id);
  const [catalog, setCatalog] = React.useState<QueryCatalog | null>(null);
  const [catalogFailed, setCatalogFailed] = React.useState(false);
  const [addPortOpen, setAddPortOpen] = React.useState(false);
  /** Counts up to open the stored draft again, dropping what is on screen. */
  const [opened, setOpened] = React.useState(0);

  const loadCatalog = React.useCallback(() => {
    fetchCatalog()
      .then((next) => {
        setCatalog(next);
        setCatalogFailed(false);
      })
      .catch(() => setCatalogFailed(true));
  }, []);
  React.useEffect(loadCatalog, [loadCatalog]);

  const refresh = React.useCallback(() => {
    loadCatalog();
    reloadOptions();
  }, [loadCatalog, reloadOptions]);

  const port =
    product?.outputPorts.find((p) => p.id === portId || p.portName === portId) ??
    product?.outputPorts[0] ??
    null;

  const openPort = (next: string) =>
    router.replace(href(`/data-products/${id}/build?port=${next}`));

  return (
    <div
      ref={containerRef}
      style={height ? { height } : undefined}
      className="-mx-4 -mb-4 flex min-h-[calc(100dvh-6rem)] min-w-0 flex-col overflow-hidden"
      data-testid="data-product-builder"
    >
      {error || catalogFailed ? (
        <div className="space-y-4 p-4">
          <DetailBackButton fallbackHref={`/data-products/${id}`} />
          <Alert variant="destructive">
            <AlertDescription>
              {error ?? t("dataQuery.catalogFailed")}
            </AlertDescription>
          </Alert>
        </div>
      ) : !product || !catalog ? (
        <div className="space-y-3 p-4">
          <Skeleton className="h-9 w-72" />
          <Skeleton className="h-[60vh] w-full" />
        </div>
      ) : !port ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <PackagePlus className="size-8 text-muted-foreground" aria-hidden />
          <p className="max-w-sm text-sm text-muted-foreground">
            {t("dataProducts.builder.noPort")}
          </p>
          {product.canEdit && (
            <Button size="sm" onClick={() => setAddPortOpen(true)}>
              <Plus className="mr-1.5 size-4" aria-hidden />
              {t("dataProducts.ports.addButton")}
            </Button>
          )}
        </div>
      ) : (
        <PortBuilder
          key={`${port.id}:${opened}`}
          product={product}
          port={port}
          catalog={catalog}
          inputOptions={inputOptions}
          onProduct={setData}
          onInputsChanged={reloadOptions}
          onRefreshCatalog={refresh}
          onReopen={() => {
            // The stored draft first, then the canvas over it.
            void fetchDataProduct(product.id)
              .then((next) => {
                setData(next);
                setOpened((n) => n + 1);
              })
              .catch(async (err) => toast.error(await apiErrorMessage(err)));
          }}
          onPickPort={openPort}
          onAddPort={() => setAddPortOpen(true)}
        />
      )}
      {product && (
        <PublishDataProductSheet
          open={addPortOpen}
          onOpenChange={setAddPortOpen}
          target={product}
          onPublished={(updated, added) => {
            setData(updated);
            if (added) openPort(added.id);
          }}
        />
      )}
    </div>
  );
}

function PortBuilder({
  product,
  port,
  catalog,
  inputOptions,
  onProduct,
  onInputsChanged,
  onRefreshCatalog,
  onReopen,
  onPickPort,
  onAddPort,
}: {
  product: DataProductDto;
  port: DataProductOutputPortDto;
  catalog: QueryCatalog;
  inputOptions: ReadonlyMap<string, DataProductInputOptionDto> | null;
  onProduct: (product: DataProductDto) => void;
  onInputsChanged: () => void;
  onRefreshCatalog: () => void;
  onReopen: () => void;
  onPickPort: (portId: string) => void;
  onAddPort: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const href = useNsPath();
  const canEdit = product.canEdit && product.lifecycleStatus !== "retired";
  const proposed = product.lifecycleStatus === "proposed";

  // A port published from the SQL editor has no draft yet: its SQL is one.
  const [initial] = React.useState(() => {
    const spec = VisualQuerySpecSchema.safeParse(port.draft?.spec ?? {});
    return {
      spec: spec.success ? spec.data : EMPTY_VISUAL_QUERY_SPEC,
      sql: port.draft?.sql ?? port.sqlDefinition ?? "",
      sqlEdited: port.draft?.sqlEdited ?? Boolean(port.sqlDefinition),
      version: port.draft?.version ?? 0,
      inputs: port.draft?.inputs ?? port.inputs,
    };
  });
  const [store] = React.useState(() =>
    createQuerySchemaStore({
      initialCatalog: catalog,
      initialSpec: initial.spec,
      maxTables: VISUAL_QUERY_MAX_TABLES,
      prune: false,
    }),
  );
  React.useEffect(() => store.getState().setCatalog(catalog), [store, catalog]);

  const spec = useStore(store, (s) => s.spec);
  const canvasSql = useStore(store, (s) => s.sql);
  const diagnostics = useStore(store, (s) => s.diagnostics);
  /** SQL written by hand; null while the canvas writes it. */
  const [handSql, setHandSql] = React.useState<string | null>(
    initial.sqlEdited ? initial.sql : null,
  );
  const sql = handSql ?? canvasSql;
  const [inputs, setInputs] = React.useState<DataProductInputPortDto[]>(
    initial.inputs,
  );
  const shownInputs = React.useRef(inputs);
  shownInputs.current = inputs;
  const [saveState, setSaveState] = React.useState<DraftSaveState>("saved");
  const [busy, setBusy] = React.useState(false);
  const [confirmRebuild, setConfirmRebuild] = React.useState(false);

  const inputsChanged = React.useRef(onInputsChanged);
  inputsChanged.current = onInputsChanged;
  const [autosave] = React.useState(() =>
    createDraftAutosave<DraftContent, SavedOutputPortDraftDto>({
      version: initial.version,
      save: (content, baseVersion) =>
        saveOutputPortDraft(product.id, port.id, { ...content, baseVersion }),
      isConflict: isDraftConflict,
      onState: setSaveState,
      onSaved: (saved) => {
        const ids = (list: DataProductInputPortDto[]) =>
          list.map((input) => input.assetId).sort().join();
        // A table used for the first time may have been approved just now.
        if (ids(shownInputs.current) !== ids(saved.inputs)) {
          inputsChanged.current();
        }
        setInputs(saved.inputs);
      },
    }),
  );

  // Opening a draft is not a change: its SQL may read differently for someone
  // who sees other columns. Only a canvas without any SQL yet gets it written.
  const seen = React.useRef({ spec, handSql, hasSql: Boolean(initial.sql) });
  React.useEffect(() => {
    if (!canEdit) return;
    const last = seen.current;
    const changed = last.spec !== spec || last.handSql !== handSql;
    if (!changed && (last.hasSql || !sql)) return;
    seen.current = { spec, handSql, hasSql: true };
    autosave.change({ spec, sql, sqlEdited: handSql !== null });
  }, [autosave, canEdit, spec, sql, handSql]);

  // Leaving the page writes what is still waiting.
  React.useEffect(() => () => void autosave.flush(), [autosave]);

  const adapter = useQuerySchemaAdapter(store, catalog, {
    canEdit,
    maxTables: VISUAL_QUERY_MAX_TABLES,
    onRefreshCatalog,
  });

  const ownPrefix = `products.${product.slug}.`;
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
        !table.sqlName.startsWith(ownPrefix) &&
        kindOf(table.assetId, table.sqlName) === kind,
    }));
  }, [inputOptions, ownPrefix, t]);

  const teamName = product.owningGroup?.name ?? null;
  const renderTableBadge = React.useCallback(
    (assetId: string) => {
      const option = inputOptions?.get(assetId);
      return option ? (
        <InputConsentMark option={option} teamName={teamName} />
      ) : null;
    },
    [inputOptions, teamName],
  );

  const waiting = inputs.filter(
    (input) =>
      input.consent.status === "pending" || input.consent.status === "rejected",
  );
  const unasked = inputs.filter(
    (input) =>
      input.consent.status === "pending" && !input.consent.requestedAt,
  );

  const takeProduct = (next: DataProductDto) => {
    onProduct(next);
    const draft = next.outputPorts.find((p) => p.id === port.id)?.draft;
    if (draft) setInputs(draft.inputs);
    onInputsChanged();
  };

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      if (!(await autosave.flush())) {
        toast.error(t("dataProducts.builder.notSaved"));
        return;
      }
      await action();
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const publish = () =>
    run(async () => {
      const result = await publishOutputPort(product.id, port.id);
      if (result.published) {
        toast.success(
          t("dataProducts.builder.publishedToast", { name: port.sqlName }),
        );
        router.push(href(`/data-products/${product.id}`));
        return;
      }
      takeProduct(result.product);
      toast.info(
        t("dataProducts.builder.waitingToast", {
          tables: result.waitingFor.join(", "),
        }),
      );
    });

  const askForApproval = () =>
    run(async () => {
      takeProduct(
        await requestInputConsent(product.id, {
          assetIds: unasked.map((input) => input.assetId),
        }),
      );
      toast.success(t("dataProducts.builder.askedToast"));
    });

  const canvasErrors =
    handSql === null && diagnostics.some((d) => d.level === "error");

  const sqlTab = (
    <div className="flex h-full flex-col gap-2.5 p-3" data-testid="dp-builder-sql">
      {handSql !== null && (
        <div
          className="flex items-center justify-between gap-2 rounded-[4px] border border-[var(--cb-amber)]/50 bg-[var(--cb-amber-soft)]/40 px-2.5 py-1.5 text-xs"
          data-testid="dp-builder-hand-sql"
        >
          <span>{t("dataProducts.builder.handSql")}</span>
          {canEdit && spec.tables.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 shrink-0 text-xs"
              onClick={() => setConfirmRebuild(true)}
              data-testid="dp-builder-rebuild"
            >
              <RefreshCw className="mr-1 size-3" aria-hidden />
              {t("dataProducts.builder.rebuild")}
            </Button>
          )}
        </div>
      )}
      {handSql === null && spec.tables.length > 0 && diagnostics.length > 0 && (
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
      <div className="min-h-[200px] flex-1 overflow-hidden rounded-[4px] border border-border/60">
        <SqlEditor
          value={sql}
          onChange={(next) => {
            if (canEdit && next !== sql) setHandSql(next);
          }}
          onRun={() => undefined}
          catalog={catalog}
          path={`data-product://${port.id}.sql`}
          height="100%"
          readOnly={!canEdit}
        />
      </div>
      {!sql.trim() && (
        <p className="text-xs text-muted-foreground">
          {t("dataProducts.builder.emptySql")}
        </p>
      )}
    </div>
  );

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2">
        <DetailBackButton fallbackHref={`/data-products/${product.id}`} />
        <h1 className="min-w-0 truncate font-serif text-lg font-black uppercase tracking-[0.06em]">
          {product.name}
        </h1>
        <DataProductLifecycleBadge status={product.lifecycleStatus} />
        <Select value={port.id} onValueChange={onPickPort}>
          <SelectTrigger
            className="h-8 w-auto min-w-40 font-mono text-xs"
            aria-label={t("dataProducts.fields.portName")}
            data-testid="dp-builder-port"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {product.outputPorts.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.portName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {canEdit && (
          <Button
            size="sm"
            variant="ghost"
            onClick={onAddPort}
            aria-label={t("dataProducts.ports.addButton")}
            title={t("dataProducts.ports.addButton")}
          >
            <Plus className="size-4" aria-hidden />
          </Button>
        )}
        <span
          className="font-mono text-[10px] text-muted-foreground"
          data-testid="dp-builder-save-state"
          data-state={saveState}
        >
          {canEdit
            ? t(`dataProducts.builder.save.${saveState}`)
            : t("dataProducts.builder.readOnly")}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {canEdit && !proposed && unasked.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void askForApproval()}
              data-testid="dp-builder-ask"
            >
              <Send className="mr-1.5 size-4" aria-hidden />
              {t("dataProducts.builder.ask", { count: unasked.length })}
            </Button>
          )}
          {proposed ? (
            product.canClaim ? (
              <ClaimProductButton product={product} onClaimed={takeProduct} />
            ) : (
              <span className="text-xs text-muted-foreground">
                {t("dataProducts.proposal.waiting")}
              </span>
            )
          ) : (
            canEdit && (
              <Button
                size="sm"
                disabled={
                  busy || saveState === "conflict" || !sql.trim() || canvasErrors
                }
                onClick={() => void publish()}
                data-testid="dp-builder-publish"
              >
                {busy ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden />
                ) : (
                  <Upload className="mr-1.5 size-4" aria-hidden />
                )}
                {t("dataProducts.builder.publish")}
              </Button>
            )
          )}
        </div>
      </div>

      {saveState === "conflict" && (
        <Alert variant="destructive" className="rounded-none border-x-0">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            {t("dataProducts.builder.conflict")}
            <Button
              size="sm"
              variant="outline"
              onClick={onReopen}
              data-testid="dp-builder-reload"
            >
              <RefreshCw className="mr-1.5 size-4" aria-hidden />
              {t("dataProducts.builder.reload")}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <div className="min-h-0 flex-1">
        <VisualSchemaWorkspace
          adapter={adapter}
          extensions={{
            topLeftSlot: canEdit ? (
              <QuerySchemaHistoryBar adapter={adapter} />
            ) : undefined,
            defaultRightTab: "sql",
            railSections,
            renderTableBadge,
            rightTabs: [
              {
                value: "sql",
                label: t("dataQuery.schema.viewSql"),
                icon: <Code2 className="size-3.5" aria-hidden />,
                testId: "dp-tab-sql",
                content: sqlTab,
              },
              {
                value: "inputs",
                label: t("dataProducts.builder.inputsTab"),
                icon: <GitBranch className="size-3.5" aria-hidden />,
                badge:
                  inputs.length > 0 ? (
                    waiting.length > 0 ? (
                      <ToneBadge tone="changed">{inputs.length}</ToneBadge>
                    ) : (
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {inputs.length}
                      </span>
                    )
                  ) : null,
                testId: "dp-tab-inputs",
                content: (
                  <div className="h-full overflow-y-auto p-3">
                    <OutputPortInputsList inputs={inputs} />
                  </div>
                ),
              },
              {
                value: "output",
                label: t("dataProducts.builder.outputTab"),
                icon: <ShieldCheck className="size-3.5" aria-hidden />,
                testId: "dp-tab-output",
                content: (
                  <OutputTab
                    product={product}
                    port={port}
                    sql={canvasErrors ? "" : sql}
                  />
                ),
              },
            ],
          }}
        />
      </div>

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
              onClick={() => setHandSql(null)}
              data-testid="dp-builder-rebuild-confirm"
            >
              {t("dataProducts.builder.rebuild")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** What consumers get: columns, protection, and a first look at the rows. */
function OutputTab({
  product,
  port,
  sql,
}: {
  product: DataProductDto;
  port: DataProductOutputPortDto;
  sql: string;
}) {
  const { t } = useTranslation();
  const state = useOutputPreview({
    enabled: true,
    sql,
    productId: product.id,
    existingPortId: port.id,
  });
  const [rows, setRows] = React.useState<QueryRows | null>(null);
  const [running, setRunning] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);

  const tryIt = async () => {
    setRunning(true);
    setProblem(null);
    setRows(null);
    try {
      const started = await startQuery(sql);
      const done = await waitForRun(started.id, () => undefined);
      const failed = runErrorMessage(done);
      if (failed) setProblem(failed);
      else setRows(await fetchRows(done));
    } catch (err) {
      setProblem(await apiErrorMessage(err));
    } finally {
      setRunning(false);
    }
  };

  if (!sql.trim()) {
    return (
      <p className="p-3 text-xs text-muted-foreground">
        {t("dataProducts.builder.emptySql")}
      </p>
    );
  }
  return (
    <div className="h-full space-y-4 overflow-y-auto p-3">
      <OutputPreview {...state} />
      <div className="space-y-2 border-t border-border pt-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {t("dataProducts.builder.tryHint")}
          </p>
          <Button
            size="sm"
            variant="outline"
            disabled={running}
            onClick={() => void tryIt()}
            data-testid="dp-builder-try"
          >
            {running ? (
              <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden />
            ) : (
              <Play className="mr-1.5 size-3.5" aria-hidden />
            )}
            {t("dataProducts.builder.try")}
          </Button>
        </div>
        {problem && (
          <Alert variant="destructive">
            <AlertDescription>{problem}</AlertDescription>
          </Alert>
        )}
        {rows && <ResultsGrid result={rows} height={320} />}
      </div>
    </div>
  );
}
