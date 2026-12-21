"use client";

import * as React from "react";
import { ReactFlowProvider } from "@xyflow/react";
import {
  GitCompareArrows,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightOpen,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@workspace/ui/components/resizable";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs";
import { useTranslation } from "@/hooks/use-translation";
import type { QueryCatalogSource } from "@/lib/data-query";
import { ResultColumnPanel } from "./panels/result-column-panel";
import { PreviewDock, type PreviewTarget } from "./preview-dock";
import { ResultFormulaDialog } from "./panels/result-formula-dialog";
import { stripAlias } from "./lib/result-calc";
import type { ResultColumnPatch } from "./lib/result-spec";
import {
  addSuggestedJoins,
  addTablesWithCapToast,
} from "./lib/catalog-helpers";
import { exportDiagramDbml } from "./lib/dbml";
import { findLinks } from "./lib/find-links";
import { layoutConnectedGroups, layoutGrid } from "./lib/layout";
import { SchemaPropertiesPanel } from "./panels/schema-properties-panel";
import { LineageTrace, useLineageState } from "./lineage-overlay";
import { SchemaRelationsPanel } from "./panels/schema-relations-panel";
import { SchemaCatalogRail } from "./schema-catalog-rail";
import type { VisualSchemaAdapter, VisualSchemaExtensions } from "./types";
import {
  VisualSchemaCanvas,
  type VisualSchemaCanvasHandle,
} from "./visual-schema-canvas";

export interface VisualSchemaWorkspaceProps {
  adapter: VisualSchemaAdapter;
  extensions?: VisualSchemaExtensions;
  /** Optional custom right-panel component replacing the default Properties/Relations Tabs. */
  customRightPanel?: (ctx: {
    propertiesPanel: React.ReactNode;
    relationsPanel: React.ReactNode;
  }) => React.ReactNode;
  onExportDbml?: () => void;
}

const TAB_CLASS = "group/tab h-7 min-w-0 flex-none gap-1 rounded-xs px-2 text-xs data-[state=active]:shrink";
/** Many tabs in a narrow panel: the others go by their icon. */
const NARROW_LABEL =
  "hidden truncate group-data-[state=active]/tab:inline @[34rem]:inline";

export function VisualSchemaWorkspace(props: VisualSchemaWorkspaceProps) {
  return (
    <ReactFlowProvider>
      <VisualSchemaWorkspaceInner {...props} />
    </ReactFlowProvider>
  );
}

function VisualSchemaWorkspaceInner({
  adapter: givenAdapter,
  extensions,
  customRightPanel,
  onExportDbml,
}: VisualSchemaWorkspaceProps) {
  const { t } = useTranslation();
  const canvasRef = React.useRef<VisualSchemaCanvasHandle>(null);

  const [railOpen, setRailOpen] = React.useState(true);
  const [inspectorOpen, setInspectorOpen] = React.useState(
    !extensions?.inspectorClosed,
  );
  const [selectedTableIds, setSelectedTableIds] = React.useState<string[]>([]);
  const [selectedJoinId, setSelectedJoinId] = React.useState<string | null>(null);
  const [selectedResultColumn, setSelectedResultColumn] = React.useState<
    string | null
  >(null);
  // Renaming the selected row keeps it selected, under its new name.
  const adapter = React.useMemo(() => {
    const result = givenAdapter.result;
    if (!result) return givenAdapter;
    return {
      ...givenAdapter,
      result: {
        ...result,
        updateColumn: (name: string, patch: ResultColumnPatch) => {
          const error = result.updateColumn(name, patch);
          const renamed = patch.name;
          if (!error && renamed && renamed !== name) {
            setSelectedResultColumn((current) =>
              current?.toLowerCase() === name.toLowerCase() ? renamed : current,
            );
          }
          return error;
        },
      },
    };
  }, [givenAdapter]);

  const labelClass =
    (extensions?.rightTabs?.length ?? 0) > 1 ? NARROW_LABEL : undefined;

  const defaultTab =
    extensions?.defaultRightTab ??
    extensions?.rightTabs?.[0]?.value ??
    "properties";
  const [rightTab, setRightTab] = React.useState(defaultTab);
  const userPickedTabRef = React.useRef(false);
  React.useEffect(() => {
    if (!userPickedTabRef.current) {
      setRightTab(defaultTab);
    }
  }, [defaultTab]);
  const handleRightTabChange = React.useCallback((next: string) => {
    userPickedTabRef.current = true;
    setRightTab(next);
  }, []);

  // Column lineage: drawn by the canvas, traced here in the inspector.
  const lineage = useLineageState(adapter.spec.tables);
  const workspaceRef = React.useRef<HTMLDivElement | null>(null);
  const canvasBoxRef = React.useRef<HTMLDivElement | null>(null);
  const lineageColumn = lineage.selected
    ? `${lineage.selected.assetId}:${lineage.selected.column}`
    : null;
  React.useEffect(() => {
    if (!lineageColumn) return;
    setInspectorOpen(true);
    setRightTab("properties");
  }, [lineageColumn]);

  const placedAssetIds = React.useMemo(
    () => new Set(adapter.spec.tables.map((tbl) => tbl.assetId)),
    [adapter.spec.tables],
  );

  const handleSelectionChange = React.useCallback(
    (tableIds: string[], joinId: string | null) => {
      setSelectedTableIds(tableIds);
      setSelectedJoinId(joinId);
      if (tableIds.length > 0 || joinId) setSelectedResultColumn(null);
    },
    [],
  );

  const handleFindLinks = React.useCallback(
    (scopeTableIds?: string[]) => {
      const scope = scopeTableIds ? new Set(scopeTableIds) : undefined;
      const found = findLinks(
        adapter.spec.tables,
        adapter.spec.joins,
        adapter.catalog,
        scope,
      );
      if (found.length === 0) {
        toast.info(t("visualSchema.toast.noLinksFound"));
        return;
      }
      addSuggestedJoins(adapter, found);
      toast.success(t("visualSchema.toast.linksFound", { count: found.length }));
    },
    [adapter, t],
  );

  const handleArrangeConnected = React.useCallback(async () => {
    const positions = await layoutConnectedGroups(
      adapter.spec.tables,
      adapter.spec.joins,
      adapter.catalog,
    );
    if (Object.keys(positions).length > 0) {
      adapter.applyLayout(positions);
      requestAnimationFrame(() => canvasRef.current?.fitAll());
    }
  }, [adapter]);

  const handleArrangeGrid = React.useCallback(() => {
    const positions = layoutGrid(adapter.spec.tables, adapter.catalog);
    if (Object.keys(positions).length > 0) {
      adapter.applyLayout(positions);
      requestAnimationFrame(() => canvasRef.current?.fitAll());
    }
  }, [adapter]);

  const handleGenerateSource = React.useCallback(
    async (source: QueryCatalogSource) => {
      const eligible = source.tables.filter(
        (tbl) =>
          (tbl.queryable || adapter.capabilities.allowLockedTables) &&
          !placedAssetIds.has(tbl.assetId),
      );
      if (eligible.length === 0) {
        toast.info(t("visualSchema.toast.sourceAlreadyPlaced"));
        return;
      }
      const added = addTablesWithCapToast(adapter, eligible, undefined, t);
      if (added.length === 0) return;

      const nextTables = [...adapter.spec.tables, ...added];
      const discovered = findLinks(
        nextTables,
        adapter.spec.joins,
        adapter.catalog,
      );
      if (discovered.length > 0) {
        addSuggestedJoins(adapter, discovered);
      }
      const nextJoins = [
        ...adapter.spec.joins,
        ...discovered.map((d, i) => ({
          id: `tmp-${i}`,
          left: d.left,
          right: d.right,
          type: "INNER" as const,
        })),
      ];
      const positions = await layoutConnectedGroups(
        nextTables,
        nextJoins,
        adapter.catalog,
      );
      if (Object.keys(positions).length > 0) {
        adapter.applyLayout(positions);
        requestAnimationFrame(() => canvasRef.current?.fitAll());
      }
    },
    [adapter, placedAssetIds, t],
  );

  const handleSelectAndFrameJoin = React.useCallback(
    (joinId: string, leftTableId: string, rightTableId: string) => {
      setSelectedTableIds([]);
      setSelectedJoinId(joinId);
      canvasRef.current?.fitNodes([leftTableId, rightTableId]);
    },
    [],
  );

  const selectedTableId =
    selectedTableIds.length === 1 ? selectedTableIds[0]! : null;

  const resultApi = adapter.result;
  const resultTables = React.useMemo(() => {
    const byAsset = new Map(
      (adapter.catalog?.sources ?? []).flatMap((source) =>
        source.tables.map((table) => [table.assetId, table] as const),
      ),
    );
    return adapter.spec.tables.map((table) => ({
      id: table.id,
      alias: table.alias,
      columns: byAsset.get(table.assetId)?.columns ?? [],
      filters: table.filters,
    }));
  }, [adapter.catalog, adapter.spec.tables]);
  const selectedResultRow =
    resultApi && selectedResultColumn
      ? (resultApi.rows.find((row) => row.name === selectedResultColumn) ?? null)
      : null;
  const [formulaFor, setFormulaFor] = React.useState<string | null>(null);
  const [previewTarget, setPreviewTargetState] = React.useState<PreviewTarget | null>(
    null,
  );
  // Each ask runs the preview, also for the target already showing.
  const [previewAsk, setPreviewAsk] = React.useState(0);
  const setPreviewTarget = React.useCallback((target: PreviewTarget | null) => {
    setPreviewTargetState(target);
    if (target !== null) setPreviewAsk((n) => n + 1);
  }, []);
  const previewTables = React.useMemo(
    () =>
      adapter.spec.tables.map((table) => ({
        id: table.id,
        alias: table.alias,
        sqlName: table.sqlName,
        keep: table.keep,
      })),
    [adapter.spec.tables],
  );
  const previewDescriptions = React.useMemo(
    () =>
      Object.fromEntries(
        (resultApi?.rows ?? [])
          .filter((row) => row.description)
          .map((row) => [row.name, row.description!]),
      ),
    [resultApi?.rows],
  );
  // A table taken off the canvas can't be peeked any more.
  React.useEffect(() => {
    if (
      previewTarget &&
      previewTarget !== "result" &&
      !adapter.spec.tables.some((table) => table.id === previewTarget)
    ) {
      setPreviewTarget("result");
    }
  }, [previewTarget, adapter.spec.tables, setPreviewTarget]);
  const formulaRow =
    resultApi && formulaFor
      ? (resultApi.rows.find((row) => row.name === formulaFor) ?? null)
      : null;

  const chatBox = useChatBox(workspaceRef, canvasBoxRef, Boolean(extensions?.ai));

  const propertiesPanel = selectedResultRow && resultApi ? (
    <ResultColumnPanel
      key={selectedResultRow.name}
      row={selectedResultRow}
      api={resultApi}
      tables={resultTables}
      canEdit={adapter.capabilities.canEdit}
      ai={extensions?.ai}
      note={extensions?.resultColumnNote}
      onOpenFormula={setFormulaFor}
      onClose={() => setSelectedResultColumn(null)}
    />
  ) : lineage.selected ? (
    <LineageTrace state={lineage} tables={adapter.spec.tables} />
  ) : (
    <SchemaPropertiesPanel
      adapter={adapter}
      selectedTableId={selectedTableId}
      selectedJoinId={selectedJoinId}
      onFindLinks={() => handleFindLinks()}
      onArrangeConnected={() => void handleArrangeConnected()}
      result={resultApi}
      ai={extensions?.ai}
      onSelectResultColumn={(name) => {
        setSelectedResultColumn(name);
        setRightTab("properties");
      }}
    />
  );

  const relationsPanel = (
    <SchemaRelationsPanel
      adapter={adapter}
      selectedJoinId={selectedJoinId}
      onSelectAndFrameJoin={handleSelectAndFrameJoin}
    />
  );

  const handleExportDbml = React.useCallback(() => {
    if (onExportDbml) {
      onExportDbml();
      return;
    }
    exportDiagramDbml(adapter.spec, adapter.catalog);
  }, [adapter.catalog, adapter.spec, onExportDbml]);

  return (
    <div
      ref={workspaceRef}
      className="relative flex h-full w-full min-h-0 overflow-hidden bg-background"
      style={{ width: "100%", height: "100%", minHeight: 0 }}
      data-testid="visual-schema-workspace"
    >
      <ResizablePanelGroup orientation="horizontal" className="h-full w-full">
        {inspectorOpen && (
          <>
            <ResizablePanel
              id="vs-inspector"
              defaultSize="32%"
              minSize="22%"
              maxSize="48%"
            >
              {customRightPanel ? (
                customRightPanel({
                  propertiesPanel,
                  relationsPanel,
                })
              ) : (
                <div className="flex h-full flex-col border-r border-border/50 bg-background">
                  <Tabs
                    value={rightTab}
                    onValueChange={handleRightTabChange}
                    className="flex min-h-0 flex-1 flex-col overflow-hidden"
                  >
                    <div className="@container flex shrink-0 items-center border-b border-border/50 px-2 pt-2">
                      <TabsList className="h-8 flex-1 justify-start gap-0.5 bg-transparent p-0">
                        {(extensions?.rightTabs ?? []).map((tab) => (
                          <TabsTrigger
                            key={tab.value}
                            value={tab.value}
                            className={TAB_CLASS}
                            title={tab.label}
                            aria-label={tab.label}
                            data-testid={tab.testId ?? `vs-tab-${tab.value}`}
                          >
                            {tab.icon}
                            <span className={labelClass}>{tab.label}</span>
                            {tab.badge}
                          </TabsTrigger>
                        ))}
                        <TabsTrigger
                          value="properties"
                          className={TAB_CLASS}
                          title={t("visualSchema.inspector.properties")}
                          aria-label={t("visualSchema.inspector.properties")}
                          data-testid="vs-tab-properties"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          <span className={labelClass}>
                            {t("visualSchema.inspector.properties")}
                          </span>
                        </TabsTrigger>
                        <TabsTrigger
                          value="relations"
                          className={TAB_CLASS}
                          title={t("visualSchema.inspector.relations")}
                          aria-label={t("visualSchema.inspector.relations")}
                          data-testid="vs-tab-relations"
                        >
                          <GitCompareArrows className="h-3.5 w-3.5" />
                          <span className={labelClass}>
                            {t("visualSchema.inspector.relations")}
                          </span>
                          {adapter.spec.joins.length > 0 && (
                            <span className="ml-0.5 font-mono text-[10px] text-muted-foreground">
                              {adapter.spec.joins.length}
                            </span>
                          )}
                        </TabsTrigger>
                      </TabsList>
                      <button
                        type="button"
                        onClick={() => setInspectorOpen(false)}
                        className="mb-1 ml-1 shrink-0 rounded-xs p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                        title={t("visualSchema.inspector.collapse")}
                        aria-label={t("visualSchema.inspector.collapse")}
                      >
                        <PanelLeftClose className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {(extensions?.rightTabs ?? []).map((tab) => (
                      <TabsContent
                        key={tab.value}
                        value={tab.value}
                        className="mt-0 min-h-0 flex-1 overflow-hidden"
                      >
                        {tab.content}
                      </TabsContent>
                    ))}
                    <TabsContent
                      value="properties"
                      className="mt-0 min-h-0 flex-1 overflow-hidden"
                    >
                      {propertiesPanel}
                    </TabsContent>
                    <TabsContent
                      value="relations"
                      className="mt-0 min-h-0 flex-1 overflow-hidden"
                    >
                      {relationsPanel}
                    </TabsContent>
                  </Tabs>

                  {extensions?.inspectorFooter && (
                    <div
                      className="shrink-0 border-t border-border/50 bg-background p-3"
                      data-testid="vs-inspector-footer"
                    >
                      {extensions.inspectorFooter}
                    </div>
                  )}
                </div>
              )}
            </ResizablePanel>
            <ResizableHandle withHandle />
          </>
        )}

        <ResizablePanel
          id="vs-canvas"
          defaultSize={
            railOpen && inspectorOpen
              ? "48%"
              : railOpen || inspectorOpen
                ? "68%"
                : "100%"
          }
          minSize="30%"
        >
          <ResizablePanelGroup orientation="vertical" className="h-full w-full">
          <ResizablePanel id="vs-canvas-main" minSize="30%">
          <div
            ref={canvasBoxRef}
            className="relative h-full w-full"
            style={{ position: "relative", width: "100%", height: "100%" }}
          >
            {/* Below the canvas toolbars, which are 58px from the top. */}
            {!inspectorOpen && (
              <button
                type="button"
                onClick={() => setInspectorOpen(true)}
                className="absolute left-4 top-[4.25rem] z-10 flex size-8 items-center justify-center rounded-[4px] border-2 border-border bg-card text-foreground hover:bg-muted"
                title={t("visualSchema.inspector.expand")}
                aria-label={t("visualSchema.inspector.expand")}
                data-testid="vs-open-inspector"
              >
                <PanelLeftOpen className="size-4" />
              </button>
            )}
            {!railOpen && (
              <button
                type="button"
                onClick={() => setRailOpen(true)}
                className="absolute right-4 top-[4.25rem] z-10 flex size-8 items-center justify-center rounded-[4px] border-2 border-border bg-card text-foreground hover:bg-muted"
                title={t("visualSchema.rail.expand")}
                aria-label={t("visualSchema.rail.expand")}
                data-testid="vs-open-rail"
              >
                <PanelRightOpen className="size-4" />
              </button>
            )}

            <VisualSchemaCanvas
              ref={canvasRef}
              lineage={lineage}
              adapter={adapter}
              extensions={extensions}
              selectedTableIds={selectedTableIds}
              selectedJoinId={selectedJoinId}
              onSelectionChange={handleSelectionChange}
              onFindLinks={handleFindLinks}
              onArrangeConnected={() => void handleArrangeConnected()}
              onArrangeGrid={handleArrangeGrid}
              onExportDbml={handleExportDbml}
              onOpenRelations={() => {
                setInspectorOpen(true);
                setRightTab("relations");
              }}
              selectedResultColumn={selectedResultColumn}
              onSelectResultColumn={(name) => {
                setSelectedResultColumn(name);
                if (name) {
                  setSelectedTableIds([]);
                  setSelectedJoinId(null);
                  setInspectorOpen(true);
                  setRightTab("properties");
                }
              }}
              onOpenFormula={setFormulaFor}
              onOpenPreview={resultApi ? () => setPreviewTarget("result") : undefined}
              onPeekRows={resultApi ? (tableId) => setPreviewTarget(tableId) : undefined}
            />
            {resultApi && (
              <ResultFormulaDialog
                name={formulaFor ?? ""}
                initial={
                  formulaRow &&
                  (formulaRow.source.kind === "formula" ||
                    formulaRow.source.kind === "aggregate")
                    ? stripAlias(formulaRow.source.text)
                    : ""
                }
                tables={resultTables}
                catalog={adapter.catalog}
                open={formulaFor !== null}
                onOpenChange={(open) => {
                  if (!open) setFormulaFor(null);
                }}
                onSave={(formula) => {
                  if (formulaFor) resultApi.calculate(formulaFor, { formula });
                }}
              />
            )}
          </div>
          </ResizablePanel>
          {resultApi && previewTarget !== null && (
            <>
              <ResizableHandle withHandle />
              <ResizablePanel
                id="vs-preview"
                defaultSize="240px"
                minSize="120px"
                maxSize="70%"
              >
                <PreviewDock
                  target={previewTarget}
                  ask={previewAsk}
                  onTargetChange={setPreviewTarget}
                  tables={previewTables}
                  resultSql={resultApi.sql}
                  descriptions={previewDescriptions}
                  onClose={() => setPreviewTarget(null)}
                />
              </ResizablePanel>
            </>
          )}
          </ResizablePanelGroup>
        </ResizablePanel>

        {railOpen && (
          <>
            <ResizableHandle withHandle />
            <ResizablePanel
              id="vs-rail"
              defaultSize="20%"
              minSize="15%"
              maxSize="32%"
            >
              <SchemaCatalogRail
                catalog={adapter.catalog}
                loading={adapter.catalogLoading}
                canEdit={adapter.capabilities.canEdit}
                allowLockedTables={adapter.capabilities.allowLockedTables}
                placedAssetIds={placedAssetIds}
                onAddTables={(tbls) => {
                  addTablesWithCapToast(adapter, tbls, undefined, t);
                }}
                onGenerateSource={(src) => void handleGenerateSource(src)}
                onRefresh={adapter.onRefreshCatalog}
                onCollapse={() => setRailOpen(false)}
                sections={extensions?.railSections}
                renderTableBadge={extensions?.renderTableBadge}
                testId={extensions?.railTestId}
              />
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>
      {/* The chat sits over the canvas, under its toolbars, and grows over
          the inspector when the canvas is narrow; the catalog stays in reach. */}
      {extensions?.ai?.overlay && chatBox ? (
        <div
          className="pointer-events-none absolute z-30 flex justify-end"
          style={chatBox}
          data-testid="vs-ai-overlay"
        >
          {extensions.ai.overlay}
        </div>
      ) : null}
    </div>
  );
}

/** Room the chat wants beside the canvas, and its gap to the canvas edges. */
const CHAT_WIDTH = 400;
const CHAT_GAP = 12;
/** Below the canvas toolbars, which end 58px from the top. */
const CHAT_TOP = 68;

/**
 * Where the chat goes in the workspace: along the canvas's right edge,
 * below its toolbars, as wide as it wants if the canvas and the inspector
 * left of it have the room. Measured, so it follows the panels as they are
 * resized, opened or closed.
 */
function useChatBox(
  workspaceRef: React.RefObject<HTMLDivElement | null>,
  canvasRef: React.RefObject<HTMLDivElement | null>,
  on: boolean,
): React.CSSProperties | null {
  const [box, setBox] = React.useState<React.CSSProperties | null>(null);
  React.useLayoutEffect(() => {
    const workspace = workspaceRef.current;
    const canvas = canvasRef.current;
    if (!on || !workspace || !canvas || typeof ResizeObserver === "undefined") {
      setBox(null);
      return;
    }
    const measure = () => {
      const outer = workspace.getBoundingClientRect();
      const inner = canvas.getBoundingClientRect();
      const right = outer.right - inner.right + CHAT_GAP;
      const room = inner.right - outer.left - 2 * CHAT_GAP;
      setBox({
        top: inner.top - outer.top + CHAT_TOP,
        bottom: Math.max(outer.bottom - inner.bottom + CHAT_GAP, CHAT_GAP),
        right,
        width: Math.max(Math.min(CHAT_WIDTH, room), 0),
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(workspace);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [workspaceRef, canvasRef, on]);
  return box;
}
