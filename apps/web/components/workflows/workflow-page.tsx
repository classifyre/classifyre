"use client";

import * as React from "react";
import {
  FlaskConical,
  Loader2,
  Play,
  Save,
  Square,
  UserRoundCog,
} from "lucide-react";
import { toast } from "sonner";
import {
  api,
  WorkflowRunKind,
  type WorkflowDetailDto,
  type WorkflowRunDetailDto,
  type WorkflowStateDto,
  type WorkflowVersionDto,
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
import type { CellOutputValue } from "@/components/notebook/cell-output";
import {
  CellList,
  goToCell,
  type CellRunState,
} from "@/components/notebook/cell-list";
import { AuditEventTable } from "@/components/audit-history";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { WORKFLOW_NOTEBOOK } from "@/lib/monaco/python-completions";
import { fetchCatalog, type QueryCatalog } from "@/lib/data-query";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { useUrlParams } from "@/lib/url-filters";
import {
  cellResults,
  draftOf,
  isChanged,
  isRunOver,
  runnableDraft,
  updateOf,
  type WorkflowDraft,
} from "@/lib/workflows";
import { ConnectAgent } from "./connect-agent";
import { LoadFailed } from "./load-failed";
import { useWorkflowAssistant } from "./use-workflow-assistant";
import { useWorkflowRun } from "./use-workflow-run";
import { WorkflowRunBadge } from "./workflow-run-badge";
import { WorkflowRunList } from "./workflow-run-list";
import { WorkflowSettings } from "./workflow-settings";
import {
  catalogTables,
  WorkflowInputs,
  WorkflowOutputs,
} from "./workflow-tables";
import { useWorkflowNews } from "./use-workflow-news";
import { WorkflowNews, WorkflowVersions } from "./workflow-versions";
import { PageHeading } from "@/components/page-title";
import { useActor } from "@/hooks/use-actors";
import { useEntityDocumentTitle } from "@/components/document-title-updater";

const TABS = [
  "notebook",
  "tables",
  "runs",
  "versions",
  "activity",
  "settings",
] as const;
type Tab = (typeof TABS)[number];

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
  const asked = searchParams.get("tab") as Tab;
  const canViewActivity = useCan("activity.view");
  const tabs = TABS.filter((one) => one !== "activity" || canViewActivity);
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
  const [saving, setSaving] = React.useState(false);
  const [problem, setProblem] = React.useState<{
    message: string;
    conflict: boolean;
  } | null>(null);
  const [catalog, setCatalog] = React.useState<QueryCatalog | null>(null);
  const changed = React.useMemo(
    () => canEdit && isChanged(draft, workflow),
    [canEdit, draft, workflow],
  );
  const patch = React.useCallback(
    (change: Partial<WorkflowDraft>) =>
      setDraft((current) => ({ ...current, ...change })),
    [],
  );

  React.useEffect(() => {
    let alive = true;
    fetchCatalog()
      .then((next) => alive && setCatalog(next))
      .catch(async (cause) => {
        const why = await extractApiErrorMessage(
          cause,
          t("workflows.catalogFailed"),
        );
        if (alive) toast.error(why);
      });
    return () => {
      alive = false;
    };
  }, [t]);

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

  // -- what happens elsewhere ----------------------------------------------

  /** Saved by somebody else while the page was open. */
  const [news, setNews] = React.useState<{
    version: WorkflowVersionDto;
    /** Set while it waits for the changes made here. */
    waiting: WorkflowDetailDto | null;
  } | null>(null);
  const newsActor = useActor(news?.version.actor);
  // The agent, when there is one: its person is the one looking at the page.
  const newsBy = newsActor?.via ?? newsActor?.name;
  const changedCells = React.useMemo(
    () =>
      new Set(
        news && !news.waiting
          ? news.version.changes.flatMap((change) =>
              change.what === "cell" && change.name ? [change.name] : [],
            )
          : [],
      ),
    [news],
  );
  const knownRun = React.useRef<string | null | undefined>(undefined);
  const local = React.useRef({ workflow, changed, saving, busy, news });
  local.current = { workflow, changed, saving, busy, news };

  /** Put what is stored on the page, in place of what is on it. */
  const show = React.useCallback(
    (stored: WorkflowDetailDto) => {
      onStored(stored);
      setDraft(draftOf(stored));
      setProblem(null);
    },
    [onStored],
  );

  useWorkflowNews(
    workflow.id,
    React.useCallback(
      (state: WorkflowStateDto) => {
        const { workflow, saving, busy, news } = local.current;
        const latest = state.latestRun;
        const first = knownRun.current === undefined;
        const unknown = latest && latest.id !== knownRun.current;
        // A run started here is known already.
        if (!busy) {
          knownRun.current = latest?.id ?? null;
          // Tests the chat makes of its own proposals belong to the chat.
          const shown =
            latest?.kind === WorkflowRunKind.Run ||
            latest?.triggeredBy?.includes("@mcp:");
          if (unknown && shown && (!first || !isRunOver(latest.status))) {
            void follow(latest.id).catch(() => undefined);
          }
        }
        const { version } = state;
        if (saving || !version) return;
        if (state.revision <= workflow.revision) {
          if (state.agentAccess !== workflow.agentAccess) void refresh();
          return;
        }
        if (news?.waiting?.revision === state.revision) return;
        void api.workflows
          .workflowsControllerGet({ id: workflow.id })
          .then((stored) => {
            const now = local.current;
            if (now.saving || stored.revision <= now.workflow.revision) return;
            // Saved again since the question: the next answer names it.
            if (stored.revision !== version.revision) return;
            if (!now.changed) show(stored);
            setNews({ version, waiting: now.changed ? stored : null });
          })
          .catch(() => undefined);
      },
      [follow, refresh, show],
    ),
  );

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
    }, [draft, workflow, onStored, fail, t]);

  const savedCells = React.useRef(new Map<number, WorkflowDraft["cells"]>());
  const ranCells = React.useRef(
    new Map<string, WorkflowDraft["cells"] | null>(),
  );
  const startedWith = React.useRef<WorkflowDraft["cells"] | null>(null);

  const start = async (kind: WorkflowRunKind, targetCellId?: string) => {
    setProblem(null);
    // A run that publishes is of the saved workflow; a test may be of changes.
    if (kind === WorkflowRunKind.Run && changed && !(await save())) return;
    startedWith.current = draft.cells;
    try {
      await session.start(kind, {
        ...(targetCellId ? { targetCellId } : {}),
        ...(kind === WorkflowRunKind.Run || !changed
          ? {}
          : { draft: runnableDraft(draft) }),
      });
    } catch (cause) {
      startedWith.current = null;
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
      patch,
    }),
  );

  const results = React.useMemo(() => cellResults(run), [run]);
  /** What each cell said when the run on screen started, where that is known. */
  savedCells.current.set(workflow.revision, workflow.cells);
  if (run && !ranCells.current.has(run.id)) {
    ranCells.current.set(run.id, startedWith.current);
    startedWith.current = null;
  }
  const ran =
    run &&
    (ranCells.current.get(run.id) ?? savedCells.current.get(run.revision));
  const tableName = React.useMemo(() => {
    const tables = catalogTables(catalog);
    return (assetId: string) =>
      tables.get(assetId)?.sqlName ?? t("workflows.versions.unknownTable");
  }, [catalog, t]);
  const runState = (cellId: string): CellRunState => {
    const cell = results.get(cellId);
    const failed = run?.error?.cellId === cellId;
    const target = session.targetCellId;
    return {
      status: failed
        ? "error"
        : run &&
            !isRunOver(run.status) &&
            // The code is through by then; only its results are looked at.
            run.status !== "CHECKING" &&
            (!target || target === cellId)
          ? run.status === "PENDING"
            ? "queued"
            : "running"
          : cell
            ? "success"
            : "idle",
      outputs: (cell?.outputs ?? []) as CellOutputValue[],
      durationMs: cell?.durationMs ?? null,
      error:
        failed && run?.error
          ? { type: run.error.code, message: run.error.message, cellId }
          : null,
      blamed: failed && target !== null && target !== cellId,
      stale: ran
        ? ran.some(
            (one) =>
              one.id === cellId &&
              one.source !==
                draft.cells.find((cell) => cell.id === cellId)?.source,
          )
        : false,
    };
  };

  const failedCell =
    draft.cells.find((cell) => cell.id === run?.error?.cellId)?.id ?? null;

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
        </div>
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-2">
            <ConnectAgent workflow={workflow} onStored={onStored} />
            <EmbeddedAssistantLauncher
              session={chat}
              className="h-8 rounded-[4px]"
            />
          </div>
        ) : (
          canManage && <TakeOver workflow={workflow} onConfirm={takeOver} />
        )}
      </div>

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
          <div className="max-w-full overflow-x-auto">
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
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="text-xs text-muted-foreground"
                data-testid="workflow-save-state"
              >
                {saving
                  ? t("notebook.saving")
                  : changed
                    ? t("notebook.unsaved")
                    : t("notebook.saved")}
              </span>
              <Button
                size="sm"
                variant="outline"
                className="rounded-[4px] border-2"
                disabled={!changed || saving}
                onClick={() => void save()}
                data-testid="workflow-save"
              >
                <Save className="mr-1.5 size-4" aria-hidden />
                {t("common.save")}
              </Button>
              {busy ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-[4px] border-2"
                  onClick={() =>
                    void session
                      .cancel()
                      .catch((cause) =>
                        fail(cause, t("workflows.cancelFailed")),
                      )
                  }
                  data-testid="workflow-cancel"
                >
                  <Square className="mr-1.5 size-4" aria-hidden />
                  {t("notebook.cancel")}
                </Button>
              ) : (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-[4px] border-2"
                    title={t("workflows.testHint")}
                    onClick={() => void start(WorkflowRunKind.Test)}
                    data-testid="workflow-test"
                  >
                    <FlaskConical className="mr-1.5 size-4" aria-hidden />
                    {t("workflows.test")}
                  </Button>
                  <Button
                    size="sm"
                    className="rounded-[4px]"
                    title={
                      workflow.canKeepResults
                        ? t("workflows.runHint")
                        : t("workflows.noStorage")
                    }
                    disabled={!workflow.canKeepResults || saving}
                    onClick={() => void start(WorkflowRunKind.Run)}
                    data-testid="workflow-run"
                  >
                    <Play className="mr-1.5 size-4" aria-hidden />
                    {t("workflows.run")}
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
        {run && (
          <div
            className="flex flex-wrap items-center gap-3 rounded-[4px] border px-3 py-2 text-sm mt-3"
            data-testid="workflow-current-run"
          >
            <WorkflowRunBadge status={run.status} />
            <span className="text-xs text-muted-foreground">
              {t(`workflows.kind.${run.kind}`)}
            </span>
            {run.error ? (
              <>
                <span className="min-w-0 flex-1 basis-60 break-words text-destructive">
                  {run.error.cellId ? `${run.error.code}: ` : ""}
                  {run.error.message}
                </span>
                {failedCell && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (tab !== "notebook") {
                        setParams({ tab: null, version: null });
                      }
                      // After the tab has shown its cells.
                      setTimeout(() => goToCell(failedCell), 50);
                    }}
                    data-testid="workflow-go-to-failed"
                  >
                    {t("workflows.goToFailed")}
                  </Button>
                )}
              </>
            ) : isRunOver(run.status) ? (
              <span className="font-mono text-xs">
                {run.outputs
                  .map((output) =>
                    t("workflows.runs.rows", {
                      name: output.name,
                      count: output.rowCount.toLocaleString(),
                    }),
                  )
                  .join(", ")}
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                {t(
                  run.status === "CHECKING"
                    ? "workflows.checking"
                    : "workflows.starting",
                )}
              </span>
            )}
          </div>
        )}
        <TabsContent value="notebook" className="mt-4">
          <CellList
            notebookId={`${WORKFLOW_NOTEBOOK}${workflow.id}`}
            scope="workflow"
            outline
            changedBy={(cellId) =>
              changedCells.has(cellId)
                ? (newsBy ?? t("actors.person"))
                : undefined
            }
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
            runState={runState}
          />
        </TabsContent>
        <TabsContent value="tables" className="mt-4 space-y-4">
          <WorkflowInputs
            inputs={draft.inputs}
            catalog={catalog}
            disabled={!canEdit}
            onChange={(inputs) => patch({ inputs })}
          />
          <WorkflowOutputs
            outputs={draft.outputs}
            results={workflow.results}
            canKeepResults={workflow.canKeepResults}
            canShare={canShare}
            disabled={!canEdit}
            onChange={(outputs) => patch({ outputs })}
          />
        </TabsContent>
        <TabsContent value="runs" className="mt-4">
          <WorkflowRunList
            workflowId={workflow.id}
            refreshKey={
              run?.kind === WorkflowRunKind.Run ? `${run.id}:${run.status}` : ""
            }
            onOpenVersion={showVersion}
          />
        </TabsContent>
        <TabsContent value="versions" className="mt-4">
          <WorkflowVersions
            workflow={workflow}
            open={openVersion}
            onOpen={showVersion}
            canEdit={canEdit}
            changed={changed}
            tableName={tableName}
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
            disabled={!canEdit}
            onChange={patch}
          />
        </TabsContent>
      </Tabs>
      {canEdit && (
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
