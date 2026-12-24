"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, Plus, Workflow } from "lucide-react";
import { toast } from "sonner";
import { api, type WorkflowDto } from "@workspace/api-client";
import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Label,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableRow,
  Textarea,
} from "@workspace/ui/components";
import {
  DataTableHead,
  DataTableHeader,
  DataTableScroll,
} from "@/components/data-table-parts";
import { SearchInput } from "@/components/search-input";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { formatDate, formatRelative } from "@/lib/date";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { useNsPath } from "@/lib/ns-path";
import { scheduleText } from "@/lib/workflows";
import { WorkflowRunBadge } from "./workflow-run-badge";

/** `/workflows`: code that builds tables from the tables you may read. */
export function WorkflowsPage() {
  const { t } = useTranslation();
  const href = useNsPath();
  const canManage = useCan("workflow.manage");
  const [workflows, setWorkflows] = React.useState<WorkflowDto[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const [creating, setCreating] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    api.workflows
      .workflowsControllerList()
      .then((rows) => alive && setWorkflows(rows))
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
  }, [t]);

  const wanted = search.trim().toLowerCase();
  const shown = (workflows ?? []).filter((workflow) =>
    [workflow.name, workflow.description ?? "", workflow.owner.displayName]
      .join(" ")
      .toLowerCase()
      .includes(wanted),
  );
  const newButton = canManage && Boolean(workflows?.length) && (
    <Button
      size="sm"
      className="rounded-[4px]"
      onClick={() => setCreating(true)}
      data-testid="workflow-new"
    >
      <Plus className="mr-1.5 size-4" aria-hidden />
      {t("workflows.new")}
    </Button>
  );

  return (
    <div className="space-y-5" data-testid="workflows-page">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-3">
            <Workflow className="size-7 shrink-0" aria-hidden />
            <h1 className="font-serif text-3xl font-black uppercase tracking-[0.08em]">
              {t("workflows.title")}
            </h1>
          </div>
          <p className="max-w-3xl text-sm text-muted-foreground">
            {t("workflows.subtitle")}
          </p>
        </div>
        {newButton}
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : !workflows ? (
        <Skeleton className="h-64 w-full" data-testid="workflows-loading" />
      ) : workflows.length === 0 ? (
        <EmptyState
          icon={Workflow}
          title={t("workflows.empty.title")}
          description={t("workflows.empty.description")}
          action={
            canManage
              ? {
                  label: t("workflows.new"),
                  onClick: () => setCreating(true),
                  testId: "workflow-new-empty",
                }
              : undefined
          }
        />
      ) : (
        <>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={t("workflows.search")}
            className="max-w-sm"
          />
          <DataTableScroll>
            <Table>
              <DataTableHeader>
                <TableRow>
                  <DataTableHead>{t("workflows.list.name")}</DataTableHead>
                  <DataTableHead>{t("workflows.list.builds")}</DataTableHead>
                  <DataTableHead>{t("workflows.list.lastRun")}</DataTableHead>
                  <DataTableHead>{t("workflows.list.schedule")}</DataTableHead>
                  <DataTableHead>{t("workflows.list.owner")}</DataTableHead>
                  <DataTableHead>{t("workflows.list.updated")}</DataTableHead>
                </TableRow>
              </DataTableHeader>
              <TableBody>
                {shown.map((workflow) => (
                  <TableRow key={workflow.id} data-testid="workflow-row">
                    <TableCell className="max-w-[360px] whitespace-normal">
                      <Link
                        href={href(`/workflows/${workflow.id}`)}
                        className="font-semibold hover:underline"
                      >
                        {workflow.name}
                      </Link>
                      {workflow.description && (
                        <p className="line-clamp-2 text-xs text-muted-foreground">
                          {workflow.description}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="max-w-[220px] whitespace-normal font-mono text-xs">
                      {workflow.outputs.map((o) => o.name).join(", ") || "—"}
                    </TableCell>
                    <TableCell>
                      {workflow.lastRun ? (
                        <div className="flex flex-col items-start gap-1">
                          <WorkflowRunBadge status={workflow.lastRun.status} />
                          <span
                            className="text-[11px] text-muted-foreground"
                            title={formatDate(workflow.lastRun.createdAt)}
                          >
                            {formatRelative(workflow.lastRun.createdAt)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {t("workflows.never")}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      {workflow.scheduleEnabled && workflow.scheduleCron ? (
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarClock className="size-3.5" aria-hidden />
                          {scheduleText(
                            workflow.scheduleCron,
                            workflow.scheduleTimezone,
                          )}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          {t("workflows.manual")}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      {workflow.mine
                        ? t("workflows.you")
                        : workflow.owner.displayName}
                    </TableCell>
                    <TableCell
                      className="text-xs"
                      title={formatDate(workflow.updatedAt)}
                    >
                      {formatRelative(workflow.updatedAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {shown.length === 0 && (
              <p className="p-6 text-center text-sm text-muted-foreground">
                {t("workflows.noMatch")}
              </p>
            )}
          </DataTableScroll>
        </>
      )}
      <NewWorkflowDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}

function NewWorkflowDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const href = useNsPath();
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const created = await api.workflows.workflowsControllerCreate({
        createWorkflowDto: {
          name: name.trim(),
          ...(description.trim() ? { description: description.trim() } : {}),
        },
      });
      router.push(href(`/workflows/${created.id}`));
    } catch (error) {
      toast.error(
        await extractApiErrorMessage(error, t("workflows.saveFailed")),
      );
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-[6px] border-2 border-border">
        <form onSubmit={(event) => void create(event)} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t("workflows.new")}</DialogTitle>
            <DialogDescription>{t("workflows.newHint")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="workflow-name">{t("workflows.fields.name")}</Label>
            <Input
              id="workflow-name"
              value={name}
              maxLength={100}
              autoFocus
              onChange={(event) => setName(event.target.value)}
              placeholder={t("workflows.fields.namePlaceholder")}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="workflow-description">
              {t("workflows.fields.description")}
            </Label>
            <Textarea
              id="workflow-description"
              value={description}
              maxLength={2000}
              rows={3}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={!name.trim() || saving}>
              {t("workflows.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
