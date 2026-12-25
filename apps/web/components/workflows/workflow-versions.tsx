"use client";

import * as React from "react";
import { ChevronRight, History, Pencil, Undo2 } from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type WorkflowChangeDto,
  type WorkflowDetailDto,
  type WorkflowEngineDto,
  type WorkflowVersionDetailDto,
  type WorkflowVersionDto,
} from "@workspace/api-client";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Badge,
  Button,
  Input,
  Skeleton,
} from "@workspace/ui/components";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@workspace/ui/components/toggle-group";
import { cn } from "@workspace/ui/lib/utils";
import { ActorChip } from "@/components/actor-chip";
import { useTranslation } from "@/hooks/use-translation";
import { formatDate, formatRelative } from "@/lib/date";
import { useAttempt } from "@/hooks/use-attempt";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import {
  afterRestoring,
  compareSnapshots,
  type SnapshotNames,
  snapshotOfWorkflow,
  summarize,
  type Change,
} from "@/lib/workflow-versions";
import { LoadFailed } from "@/components/load-failed";
import { WorkflowDiff } from "./workflow-diff";

const CHANGES: Change[] = ["added", "changed", "removed"];

/** "Cells changed: 2, Input orders added": one line per version. */
export function useChangeSummary() {
  const { t } = useTranslation();
  return React.useCallback(
    (changes: readonly WorkflowChangeDto[]): string => {
      const { cells, others } = summarize(changes);
      return [
        ...CHANGES.flatMap((change) =>
          cells[change]
            ? [
                t(`workflows.versions.cells.${change}`, {
                  count: cells[change],
                }),
              ]
            : [],
        ),
        ...others.map((entry) =>
          entry.what === "order"
            ? t("workflows.versions.reordered")
            : [
                t(
                  `workflows.versions.what.${entry.what as Exclude<typeof entry.what, "cell" | "order">}`,
                ),
                entry.name,
                t(`workflows.versions.change.${entry.change}`),
              ]
                .filter(Boolean)
                .join(" "),
        ),
      ].join(", ");
    },
    [t],
  );
}

/** Every saved version: who, when and what, and the way back to it. */
export function WorkflowVersions({
  workflow,
  open,
  onOpen,
  canEdit,
  changed,
  names,
  engines,
  onRestored,
}: {
  workflow: WorkflowDetailDto;
  /** The version shown in full. */
  open: number | null;
  onOpen: (revision: number | null) => void;
  canEdit: boolean;
  /** The page holds changes that restoring would throw away. */
  changed: boolean;
  names: SnapshotNames;
  /** The Spark sources the person may use; null while unknown. */
  engines: WorkflowEngineDto[] | null;
  onRestored: (workflow: WorkflowDetailDto) => void;
}) {
  const { t } = useTranslation();
  const summary = useChangeSummary();
  const [versions, setVersions] = React.useState<WorkflowVersionDto[] | null>(
    null,
  );
  const [error, setError] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    let alive = true;
    api.workflows
      .workflowsControllerVersions({ id: workflow.id })
      .then((next) => {
        if (!alive) return;
        setVersions(next);
        setError(null);
      })
      .catch(async (cause) => {
        const why = await extractApiErrorMessage(
          cause,
          t("workflows.loadFailed"),
        );
        if (alive) setError(why);
      });
    return () => {
      alive = false;
    };
  }, [workflow.id, workflow.revision, attempt, t]);

  if (error) {
    return (
      <LoadFailed message={error} onRetry={() => setAttempt((n) => n + 1)} />
    );
  }
  if (!versions) return <Skeleton className="h-40 w-full" />;

  return (
    <div className="space-y-3">
      <p className="max-w-[80ch] text-sm text-muted-foreground">
        {t("workflows.versions.description")}
      </p>
      <ol
        className="divide-y rounded-[4px] border bg-card"
        data-testid="workflow-versions"
      >
        {versions.map((version) => {
          const { revision } = version;
          const shown = open === revision;
          return (
            <li key={revision} data-testid={`version-${revision}`}>
              <button
                type="button"
                className="flex w-full items-start gap-2 px-3 py-2.5 text-left hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                aria-expanded={shown}
                onClick={() => onOpen(shown ? null : revision)}
              >
                <ChevronRight
                  className={cn(
                    "mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none",
                    shown && "rotate-90",
                  )}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-medium">
                      {version.note ||
                        (version.restoredFrom
                          ? t("workflows.versions.restoredFrom", {
                              version: version.restoredFrom,
                            })
                          : summary(version.changes) ||
                            t("workflows.versions.first"))}
                    </span>
                    {revision === workflow.revision && (
                      <Badge variant="outline" className="rounded-[4px]">
                        {t("workflows.versions.current")}
                      </Badge>
                    )}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>
                      {t("workflows.versions.number", { version: revision })}
                    </span>
                    {version.actor && <ActorChip actorRef={version.actor} />}
                    <time
                      dateTime={version.createdAt.toISOString()}
                      title={formatDate(version.createdAt)}
                    >
                      {formatRelative(version.createdAt)}
                    </time>
                    {(version.note || version.restoredFrom) && (
                      <span>{summary(version.changes)}</span>
                    )}
                  </span>
                </span>
              </button>
              {shown && (
                <VersionDetail
                  workflow={workflow}
                  revision={revision}
                  canEdit={canEdit}
                  changed={changed}
                  names={names}
                  engines={engines}
                  onRestored={onRestored}
                  onNoted={(next) =>
                    setVersions(
                      (all) =>
                        all?.map((entry) =>
                          entry.revision === revision
                            ? { ...entry, note: next.note }
                            : entry,
                        ) ?? null,
                    )
                  }
                />
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function VersionDetail({
  workflow,
  revision,
  canEdit,
  changed,
  names,
  engines,
  onRestored,
  onNoted,
}: {
  workflow: WorkflowDetailDto;
  revision: number;
  canEdit: boolean;
  changed: boolean;
  names: SnapshotNames;
  /** The Spark sources the person may use; null while unknown. */
  engines: WorkflowEngineDto[] | null;
  onRestored: (workflow: WorkflowDetailDto) => void;
  onNoted: (version: WorkflowVersionDto) => void;
}) {
  const { t } = useTranslation();
  const [version, setVersion] = React.useState<WorkflowVersionDetailDto | null>(
    null,
  );
  const [error, setError] = React.useState<string | null>(null);
  const [against, setAgainst] = React.useState<"before" | "now">("before");
  const [note, setNote] = React.useState<string | null>(null);
  const { busy, attempt } = useAttempt(toast.error);
  const isCurrent = revision === workflow.revision;

  React.useEffect(() => {
    let alive = true;
    api.workflows
      .workflowsControllerVersion({ id: workflow.id, revision })
      .then((next) => alive && setVersion(next))
      .catch(async (cause) => {
        const why = await extractApiErrorMessage(
          cause,
          t("workflows.loadFailed"),
        );
        if (alive) setError(why);
      });
    return () => {
      alive = false;
    };
  }, [workflow.id, revision, t]);

  const diff = React.useMemo(() => {
    if (!version) return null;
    const { snapshot, previous } = version;
    if (against === "before") {
      return compareSnapshots(previous ?? null, snapshot, names);
    }
    const now = snapshotOfWorkflow(workflow);
    const mayUseEngine = (id: string) =>
      !engines || engines.some((engine) => engine.id === id);
    return compareSnapshots(
      now,
      afterRestoring(snapshot, now, mayUseEngine),
      names,
    );
  }, [version, against, workflow, names, engines]);

  const restore = () =>
    attempt(async () => {
      onRestored(
        await api.workflows.workflowsControllerRestore({
          id: workflow.id,
          revision,
          restoreWorkflowVersionDto: { revision: workflow.revision },
        }),
      );
      toast.success(t("workflows.versions.restored", { version: revision }));
    }, t("workflows.versions.restoreFailed"));
  const saveNote = () =>
    attempt(async () => {
      onNoted(
        await api.workflows.workflowsControllerAnnotate({
          id: workflow.id,
          revision,
          workflowVersionNoteDto: { note: note?.trim() ?? "" },
        }),
      );
      setNote(null);
    }, t("workflows.versions.noteFailed"));

  if (error)
    return <p className="px-9 pb-3 text-sm text-destructive">{error}</p>;
  if (!version || !diff) {
    return (
      <div className="px-9 pb-3">
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  return (
    <div className="space-y-3 border-t bg-muted/20 px-3 py-3 sm:pl-9">
      <div className="flex flex-wrap items-center gap-2">
        {!isCurrent && (
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={against}
            onValueChange={(next) =>
              next && setAgainst(next as "before" | "now")
            }
            aria-label={t("workflows.versions.compare")}
          >
            <ToggleGroupItem value="before" className="px-2.5 text-xs">
              {t("workflows.versions.whatChanged")}
            </ToggleGroupItem>
            <ToggleGroupItem
              value="now"
              className="px-2.5 text-xs"
              data-testid="version-against-now"
            >
              {t("workflows.versions.againstNow")}
            </ToggleGroupItem>
          </ToggleGroup>
        )}
        <span className="flex-1" />
        {canEdit && note === null && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setNote(version.note ?? "")}
            data-testid="version-note-edit"
          >
            <Pencil className="mr-1.5 size-3.5" aria-hidden />
            {t(
              version.note
                ? "workflows.versions.editNote"
                : "workflows.versions.addNote",
            )}
          </Button>
        )}
        {canEdit && !isCurrent && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                size="sm"
                variant="outline"
                className="rounded-[4px]"
                disabled={busy || changed}
                title={changed ? t("workflows.versions.saveFirst") : undefined}
                data-testid="version-restore"
              >
                <Undo2 className="mr-1.5 size-4" aria-hidden />
                {t("workflows.versions.restore")}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="rounded-[6px] border-2 border-border">
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {t("workflows.versions.restoreTitle", { version: revision })}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {t("workflows.versions.restoreBody", {
                    version: workflow.revision + 1,
                  })}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                <AlertDialogAction onClick={() => void restore()}>
                  {t("workflows.versions.restore")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
      {canEdit && changed && !isCurrent && (
        <p className="text-xs text-muted-foreground">
          {t("workflows.versions.saveFirst")}
        </p>
      )}
      {note !== null && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void saveNote();
          }}
        >
          <Input
            autoFocus
            value={note}
            maxLength={500}
            onChange={(event) => setNote(event.target.value)}
            placeholder={t("workflows.versions.notePlaceholder")}
            aria-label={t("workflows.versions.note")}
            className="h-8 min-w-[200px] flex-1 rounded-[4px] text-sm"
            data-testid="version-note"
          />
          <Button size="sm" type="submit" disabled={busy}>
            {t("common.save")}
          </Button>
          <Button
            size="sm"
            type="button"
            variant="ghost"
            onClick={() => setNote(null)}
          >
            {t("common.cancel")}
          </Button>
        </form>
      )}
      <WorkflowDiff diff={diff} />
    </div>
  );
}

/** What somebody else just saved, over the notebook it changed. */
export function WorkflowNews({
  version,
  waiting,
  onSee,
  onLoad,
  onDismiss,
}: {
  version: WorkflowVersionDto;
  /** Not on the page yet: there are changes here it would replace. */
  waiting: boolean;
  onSee: () => void;
  onLoad: () => void;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const summary = useChangeSummary();
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[4px] border px-3 py-2 text-sm",
        waiting
          ? "border-amber-600/50 dark:border-amber-400/50"
          : "border-violet-600/40 dark:border-violet-400/40",
      )}
      role="status"
      data-testid="workflow-news"
    >
      <History className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1 basis-60 space-y-0.5">
        <p className="flex flex-wrap items-center gap-x-2">
          <ActorChip actorRef={version.actor} />
          <span className="text-xs text-muted-foreground">
            {t("workflows.news.saved", { version: version.revision })}
          </span>
        </p>
        <p className="break-words">
          {version.note || summary(version.changes)}
        </p>
        {waiting && (
          <p className="text-xs text-muted-foreground">
            {t("workflows.news.waiting")}
          </p>
        )}
      </div>
      <Button size="sm" variant="outline" onClick={onSee}>
        {t("workflows.news.see")}
      </Button>
      {waiting ? (
        <Button size="sm" variant="outline" onClick={onLoad}>
          {t("workflows.news.load")}
        </Button>
      ) : (
        <Button size="sm" variant="ghost" onClick={onDismiss}>
          {t("workflows.news.dismiss")}
        </Button>
      )}
    </div>
  );
}
