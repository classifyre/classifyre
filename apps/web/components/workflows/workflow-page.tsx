"use client";

import * as React from "react";
import { UserRoundCog } from "lucide-react";
import {
  api,
  WorkflowRunKind,
  type WorkflowDetailDto,
  type WorkflowRunDetailDto,
} from "@workspace/api-client";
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
  AlertDialogTrigger,
  Button,
  Label,
  Skeleton,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components";
import {
  EmbeddedAssistantLauncher,
  EmbeddedAssistantOverlay,
} from "@/components/embedded-assistant/embedded-assistant";
import { DetailBackButton } from "@/components/detail-back-button";
import { useEmbeddedAssistant } from "@/components/embedded-assistant/use-embedded-assistant";
import { CellList, goToCell } from "@/components/notebook/cell-list";
import { AuditEventTable } from "@/components/audit-history";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { WORKFLOW_NOTEBOOK } from "@/lib/monaco/python-completions";
import { useQueryCatalog } from "@/hooks/use-query-catalog";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { useUrlParams } from "@/lib/url-filters";
import {
  draftOf,
  isChanged,
  isRunOver,
  runnableDraft,
  updateOf,
  writtenBy,
  type WorkflowDraft,
} from "@/lib/workflows";
import { buildCatalogLookup } from "@/components/visual-schema/lib/spec-reducer";
import { changeTables } from "@/lib/workflow-starter";
import { ConnectAgent } from "./connect-agent";
import { LoadFailed } from "@/components/load-failed";
import { useWorkflowAssistant } from "./use-workflow-assistant";
import { useWorkflowRun } from "./use-workflow-run";
import { WorkflowRunList } from "./workflow-run-list";
import { WaitingProducts, WorkflowFacts } from "./workflow-facts";
import { WorkflowScans } from "./workflow-scans";
import { WorkflowSettings } from "./workflow-settings";
import { useWorkflowTabs, type WorkflowTab } from "./workflow-tabs";
import { MakeDataProduct } from "./make-data-product";
import { useWorkflowEngines } from "./runs-on";
import { catalogTables, WorkflowTablesEditor } from "./workflow-tables";
import type { SnapshotNames } from "@/lib/workflow-versions";
import { useCellRuns } from "./use-cell-runs";
import { useWorkflowNews } from "./use-workflow-news";
import { CurrentRun, WorkflowToolbar } from "./workflow-toolbar";
import { WorkflowNews, WorkflowVersions } from "./workflow-versions";
import { PageHeading } from "@/components/page-title";
import { useEntityDocumentTitle } from "@/components/document-title-updater";
import { IncidentButton } from "@/components/incidents/incident-button";
import { FollowButton } from "@/components/notifications/follow-button";

/** `/workflows/:id`: loads the workflow and the tables the person may use. */
export function WorkflowPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const [workflow, setWorkflow] = React.useState<WorkflowDetailDto | null>(
    null,
  );
  useEntityDocumentTitle(workflow?.name);
  const [error, setError] = React.useState<string | null>(null);
  /** Another copy to edit: after a reload the page starts from what is stored. */
  const [generation, setGeneration] = React.useState(0);

  const load = React.useCallback(async () => {
    setError(null);
    try {
      setWorkflow(await api.workflows.workflowsControllerGet({ id }));
      setGeneration((n) => n + 1);
    } catch (cause) {
      setError(await extractApiErrorMessage(cause, t("workflows.loadFailed")));
    }
  }, [id, t]);
  React.useEffect(() => void load(), [load]);

  if (error) {
    return (
      <div className="space-y-4">
        <DetailBackButton fallbackHref="/workflows" />
        <LoadFailed message={error} onRetry={() => void load()} />
      </div>
    );
  }
  if (!workflow) {
    return (
      <div className="space-y-4" data-testid="workflow-loading">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }
  return (
    <WorkflowEditor
      key={generation}
      workflow={workflow}
      onStored={setWorkflow}
      onReload={load}
    />
  );
}

function WorkflowEditor({
  workflow,
  onStored,
  onReload,
}: {
  workflow: WorkflowDetailDto;
  /** The server's copy after a save or a run. */
  onStored: (workflow: WorkflowDetailDto) => void;
  onReload: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const canManage = useCan("workflow.manage");
  const canShare = useCan("data_product.view");
  const canEdit = workflow.mine && canManage;
  const { searchParams, setParams } = useUrlParams();
  const asked = searchParams.get("tab") as WorkflowTab;
  const canViewActivity = useCan("activity.view");
  const { engines, reload: reloadEngines } = useWorkflowEngines(
    useCan("workflow.manage"),
  );
  const tabs = useWorkflowTabs();
  const tab = tabs.includes(asked) ? asked : "notebook";
  const openVersion = Number(searchParams.get("version")) || null;
  const showVersion = (revision: number | null) =>
    setParams({
      tab: "versions",
      version: revision === null ? null : String(revision),
    });

  const [draft, setDraft] = React.useState<WorkflowDraft>(() =>
    draftOf(workflow),
  );
  // Chosen but not saved counts too: a run saves first.
  const canKeepResults =
    draft.storage?.id === workflow.storage?.id
      ? workflow.canKeepResults
      : draft.storage !== null || workflow.canKeepResults;
  const [saving, setSaving] = React.useState(false);
  const [problem, setProblem] = React.useState<{
    message: string;
    conflict: boolean;
  } | null>(null);
  const {
    catalog,
    failed: catalogFailed,
    refresh: refreshCatalog,
  } = useQueryCatalog();
  const lookup = React.useMemo(() => buildCatalogLookup(catalog), [catalog]);
  const changed = React.useMemo(
    () => canEdit && isChanged(draft, workflow),
    [canEdit, draft, workflow],
  );
  const patch = React.useCallback(
    (change: Partial<WorkflowDraft>) =>
      setDraft((current) => ({ ...current, ...change })),
    [],
  );

  /** Tables or the place it runs on changed: the code of the canvas follows. */
  const patchTables = React.useCallback(
    (change: Partial<WorkflowDraft>) =>
      setDraft((current) => ({
        ...current,
        ...change,
        ...changeTables(current, change, lookup),
        ...(change.cells ? { cells: change.cells } : {}),
      })),
    [lookup],
  );

  // Leaving with changes asks first.
  React.useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  const refresh = React.useCallback(async () => {
    try {
      onStored(await api.workflows.workflowsControllerGet({ id: workflow.id }));
    } catch {
      // The run list shows the same news; nothing is lost here.
    }
  }, [workflow.id, onStored]);

  const session = useWorkflowRun(
    workflow.id,
    React.useCallback(
      (run: WorkflowRunDetailDto) => {
        if (run.kind === WorkflowRunKind.Run) void refresh();
      },
      [refresh],
    ),
  );
  const { run, busy, follow } = session;
  const written = React.useMemo(() => writtenBy(run), [run]);

  // A run that was going on when the page opened is followed as if started here.
  const running =
    workflow.lastRun && !isRunOver(workflow.lastRun.status)
      ? workflow.lastRun.id
      : null;
  React.useEffect(() => {
    if (running) void follow(running).catch(() => undefined);
    // Only the one found on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Put what is stored on the page, in place of what is on it. */
  const show = React.useCallback(
    (stored: WorkflowDetailDto) => {
      onStored(stored);
      setDraft(draftOf(stored));
      setProblem(null);
    },
    [onStored],
  );
  const { news, setNews, changedBy } = useWorkflowNews({
    workflow,
    changed,
    saving,
    busy,
    follow,
    refresh,
    show,
  });

  const fail = React.useCallback(async (cause: unknown, fallback: string) => {
    const status = (cause as { response?: Response }).response?.status;
    setProblem({
      message: await extractApiErrorMessage(cause, fallback),
      conflict: status === 409,
    });
  }, []);

  /** Resolves with what is stored now, or null when it was refused. */
  const save =
    React.useCallback(async (): Promise<WorkflowDetailDto | null> => {
      setSaving(true);
      setProblem(null);
      try {
        const stored = await api.workflows.workflowsControllerUpdate({
          id: workflow.id,
          updateWorkflowDto: updateOf(draft, workflow),
        });
        onStored(stored);
        setNews(null);
        // Typed secrets are the server's now; what else was typed meanwhile stays.
        const { secrets } = draftOf(stored);
        setDraft((current) => ({
          ...current,
          secrets:
            current.secrets === draft.secrets ? secrets : current.secrets,
        }));
        return stored;
      } catch (cause) {
        await fail(cause, t("workflows.saveFailed"));
        return null;
      } finally {
        setSaving(false);
      }
    }, [draft, workflow, onStored, setNews, fail, t]);

  const cellRuns = useCellRuns({
    workflow,
    cells: draft.cells,
    run,
    targetCellId: session.targetCellId,
  });

  const start = async (kind: WorkflowRunKind, targetCellId?: string) => {
    setProblem(null);
    // A run that publishes is of the saved workflow; a test may be of changes.
    if (kind === WorkflowRunKind.Run && changed && !(await save())) return;
    cellRuns.startWith(draft.cells);
    try {
      await session.start(kind, {
        ...(targetCellId ? { targetCellId } : {}),
        ...(kind === WorkflowRunKind.Run || !changed
          ? {}
          : { draft: runnableDraft(draft) }),
      });
    } catch (cause) {
      cellRuns.startWith(null);
      await fail(cause, t("workflows.startFailed"));
    }
  };

  const takeOver = async () => {
    try {
      await api.workflows.workflowsControllerTakeOver({ id: workflow.id });
      await onReload();
    } catch (cause) {
      await fail(cause, t("workflows.takeOver.failed"));
    }
  };

  /** Said yes to once per visit: a test the chat starts is real code. */
  const [mayUseSecrets, setMayUseSecrets] = React.useState(false);
  const holdsSettings = draft.variables.length > 0 || draft.secrets.length > 0;
  const chat = useEmbeddedAssistant(
    useWorkflowAssistant({
      workflow,
      draft,
      catalog,
      canEdit,
      run,
      mayUseSecrets,
      patch: patchTables,
    }),
  );

  // Versions know what they refer to by its id only.
  const names = React.useMemo<SnapshotNames>(() => {
    const tables = catalogTables(catalog);
    const places = new Map((engines ?? []).map(({ id, name }) => [id, name]));
    if (workflow.engineSourceId && workflow.engineName) {
      places.set(workflow.engineSourceId, workflow.engineName);
    }
    return {
      table: (id) =>
        tables.get(id)?.sqlName ?? t("workflows.versions.unknownTable"),
      engine: (id) => places.get(id) ?? t("workflows.versions.unknownEngine"),
      storage: (id) =>
        workflow.storage?.id === id
          ? `${workflow.storage.sourceName}: ${workflow.storage.container}`
          : t("workflows.versions.otherStorage"),
    };
  }, [
    catalog,
    engines,
    workflow.engineSourceId,
    workflow.engineName,
    workflow.storage,
    t,
  ]);

  return (
    <div className="space-y-5" data-testid="workflow-page">
      <div className="flex flex-wrap items-start gap-3">
        <DetailBackButton fallbackHref="/workflows" />
        <div className="min-w-0 flex-1 basis-56 space-y-1.5">
          <PageHeading record>{draft.name || workflow.name}</PageHeading>
          <p className="text-xs text-muted-foreground">
            {workflow.mine
              ? t("workflows.runsAsYou")
              : t("workflows.runsAs", { name: workflow.owner.displayName })}
          </p>
          <WorkflowFacts workflow={workflow} />
        </div>
        <IncidentButton type="workflow" id={workflow.id} name={workflow.name} />
        <FollowButton type="workflow" id={workflow.id} name={workflow.name} />
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-2">
            {canShare && <MakeDataProduct workflow={workflow} />}
            <ConnectAgent workflow={workflow} onStored={onStored} />
            {/* The canvas of a table has a chat of its own. */}
            {tab !== "tables" && (
              <EmbeddedAssistantLauncher
                session={chat}
                className="h-8 rounded-[4px]"
              />
            )}
          </div>
        ) : (
          canManage && <TakeOver workflow={workflow} onConfirm={takeOver} />
        )}
      </div>

      <WaitingProducts workflow={workflow} />

      {problem && (
        <Alert variant="destructive" data-testid="workflow-problem">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            {problem.message}
            {problem.conflict && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void onReload()}
              >
                {t("workflows.reload")}
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      {news && (
        <WorkflowNews
          version={news.version}
          waiting={Boolean(news.waiting)}
          onSee={() => showVersion(news.version.revision)}
          onLoad={() => {
            if (news.waiting) show(news.waiting);
            setNews({ ...news, waiting: null });
          }}
          onDismiss={() => setNews(null)}
        />
      )}

      <Tabs
        value={tab}
        onValueChange={(next) =>
          setParams({ tab: next === "notebook" ? null : next, version: null })
        }
      >
        {/* Stays in reach however long the notebook is. */}
        <div className="sticky top-0 z-20 -mx-1 flex flex-wrap items-center justify-between gap-2 bg-background px-1 py-2">
          <div className="max-w-full overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <TabsList>
              {tabs.map((one) => (
                <TabsTrigger
                  key={one}
                  value={one}
                  data-testid={`workflow-tab-${one}`}
                >
                  {t(`workflows.tabs.${one}`)}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {canEdit && (
            <WorkflowToolbar
              keepsResults={canKeepResults || draft.outputs.length === 0}
              changed={changed}
              saving={saving}
              busy={busy}
              onSave={() => void save()}
              onCancel={() =>
                void session
                  .cancel()
                  .catch((cause) => fail(cause, t("workflows.cancelFailed")))
              }
              onStart={(kind) => void start(kind)}
            />
          )}
        </div>
        {run && (
          <CurrentRun
            run={run}
            onGoToFailed={
              cellRuns.failedCell
                ? () => {
                    if (tab !== "notebook") {
                      setParams({ tab: null, version: null });
                    }
                    // After the tab has shown its cells.
                    setTimeout(() => goToCell(cellRuns.failedCell!), 50);
                  }
                : undefined
            }
          />
        )}
        <TabsContent value="notebook" className="mt-4">
          <CellList
            notebookId={`${WORKFLOW_NOTEBOOK}${workflow.id}`}
            scope="workflow"
            outline
            changedBy={changedBy}
            cells={draft.cells}
            disabled={!canEdit}
            onChange={(cells) => patch({ cells })}
            onSave={() => void (changed && save())}
            onRunCell={
              canEdit
                ? (cellId) => {
                    if (!busy) void start(WorkflowRunKind.Cell, cellId);
                  }
                : undefined
            }
            runState={cellRuns.runState}
          />
        </TabsContent>
        <TabsContent value="tables" className="mt-4 space-y-4">
          <WorkflowTablesEditor
            workflowId={workflow.id}
            tables={draft}
            catalog={catalog}
            catalogFailed={catalogFailed}
            onRefreshCatalog={refreshCatalog}
            results={workflow.results}
            products={workflow.dataProducts}
            builds={workflow.builds}
            written={written}
            canKeepResults={canKeepResults}
            onChooseStorage={
              canEdit ? () => setParams({ tab: "settings" }) : undefined
            }
            canShare={canShare}
            disabled={!canEdit}
            onChange={({ inputs, outputs, cells }) =>
              patch({ inputs, outputs, cells })
            }
          />
        </TabsContent>
        <TabsContent value="runs" className="mt-4">
          <WorkflowRunList
            workflowId={workflow.id}
            refreshKey={
              run?.kind === WorkflowRunKind.Run ? `${run.id}:${run.status}` : ""
            }
            logsOf={workflow.mine ? workflow.owner.ref : null}
            cellNumber={(cellId) => {
              const index = draft.cells.findIndex(({ id }) => id === cellId);
              return index < 0 ? null : index + 1;
            }}
            onOpenVersion={showVersion}
          />
        </TabsContent>
        <TabsContent value="scans" className="mt-4">
          <WorkflowScans
            key={workflow.publishedAt?.toString()}
            workflow={workflow}
            disabled={!canEdit}
          />
        </TabsContent>
        <TabsContent value="versions" className="mt-4">
          <WorkflowVersions
            workflow={workflow}
            open={openVersion}
            onOpen={showVersion}
            canEdit={canEdit}
            changed={changed}
            names={names}
            engines={engines}
            onRestored={(stored) => {
              show(stored);
              setNews(null);
            }}
          />
        </TabsContent>
        {canViewActivity && (
          <TabsContent value="activity" className="mt-4">
            <AuditEventTable
              key={`${workflow.revision}:${run?.id}:${run?.status}`}
              filter={{ entityType: "workflows", entityId: workflow.id }}
            />
          </TabsContent>
        )}
        <TabsContent value="settings" className="mt-4">
          <WorkflowSettings
            workflow={workflow}
            draft={draft}
            engines={engines}
            onEngineAdded={reloadEngines}
            disabled={!canEdit}
            onChange={patchTables}
          />
        </TabsContent>
      </Tabs>
      {canEdit && tab !== "tables" && (
        <EmbeddedAssistantOverlay
          session={chat}
          placeholder={t("embeddedAssistant.workflow.placeholder")}
          floatingOnly
          notice={
            holdsSettings && (
              <div className="flex shrink-0 items-start gap-2 border-b border-border p-2.5">
                <Switch
                  id="workflow-chat-secrets"
                  checked={mayUseSecrets}
                  onCheckedChange={setMayUseSecrets}
                  data-testid="workflow-chat-secrets"
                />
                <Label
                  htmlFor="workflow-chat-secrets"
                  className="text-xs font-normal leading-snug"
                >
                  {t("embeddedAssistant.workflow.mayUseSecrets")}
                </Label>
              </div>
            )
          }
        />
      )}
    </div>
  );
}

function TakeOver({
  workflow,
  onConfirm,
}: {
  workflow: WorkflowDetailDto;
  onConfirm: () => Promise<void>;
}) {
  const { t } = useTranslation();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          className="rounded-[4px] border-2"
          data-testid="workflow-take-over"
        >
          <UserRoundCog className="mr-1.5 size-4" aria-hidden />
          {t("workflows.takeOver.button")}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="rounded-[6px] border-2 border-border">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("workflows.takeOver.title", { name: workflow.name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("workflows.takeOver.body", {
              owner: workflow.owner.displayName,
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={() => void onConfirm()}>
            {t("workflows.takeOver.button")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
