"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type WorkflowDetailDto,
  type WorkflowEngineDto,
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
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Textarea,
} from "@workspace/ui/components";
import { KeyValueField } from "@/components/key-value-field";
import { AvailablePackages } from "@/components/notebook/available-packages";
import { PackageTable } from "@/components/notebook/package-table";
import { ScheduleCard } from "@/components/schedule-card";
import { useTranslation } from "@/hooks/use-translation";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { useNsPath } from "@/lib/ns-path";
import type { WorkflowDraft } from "@/lib/workflows";
import { useStorageChoice } from "@/components/storage/use-storage-choice";
import { RunsOn } from "./runs-on";
import { WorkflowStorage } from "./workflow-storage";

/** Everything about a workflow besides its code and its tables. */
export function WorkflowSettings({
  workflow,
  draft,
  engines,
  onEngineAdded,
  disabled,
  onChange,
}: {
  workflow: WorkflowDetailDto;
  draft: WorkflowDraft;
  engines: WorkflowEngineDto[] | null;
  onEngineAdded: () => Promise<void>;
  disabled: boolean;
  onChange: (change: Partial<WorkflowDraft>) => void;
}) {
  const { t } = useTranslation();
  const storage = useStorageChoice({
    area: "workflows",
    enabled: !disabled,
    value: draft.storage,
    onChange: (place) => onChange({ storage: place }),
  });
  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="workflow-name">{t("workflows.fields.name")}</Label>
            <Input
              id="workflow-name"
              data-testid="workflow-name"
              value={draft.name}
              maxLength={100}
              disabled={disabled}
              onChange={(event) => onChange({ name: event.target.value })}
            />
            <p className="text-xs text-muted-foreground">
              {t("workflows.fields.nameHint")}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="workflow-description">
              {t("workflows.fields.description")}
            </Label>
            <Textarea
              id="workflow-description"
              value={draft.description}
              maxLength={2000}
              rows={3}
              disabled={disabled}
              onChange={(event) =>
                onChange({ description: event.target.value })
              }
            />
          </div>
        </CardContent>
      </Card>

      <RunsOn
        value={draft.engineSourceId}
        name={workflow.engineName}
        engines={engines}
        disabled={disabled}
        onChange={(engineSourceId) => onChange({ engineSourceId })}
        onEngineAdded={onEngineAdded}
      />

      {!disabled && <WorkflowStorage storage={storage} disabled={disabled} />}

      <ScheduleCard
        title={t("workflows.schedule.title")}
        offHint={t("workflows.schedule.off")}
        value={draft.schedule}
        onChange={(schedule) => onChange({ schedule })}
        disabled={disabled}
      />

      <Card>
        <CardContent className="space-y-6">
          <PackageTable
            packages={draft.packages}
            onChange={(packages) => onChange({ packages })}
            disabled={disabled}
          />
          <AvailablePackages />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            {t("notebook.config.title")}
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {t("workflows.settings.configHint")}
          </p>
        </CardHeader>
        <CardContent className="space-y-6">
          <KeyValueField
            entries={draft.variables}
            onChange={(variables) => onChange({ variables })}
            label={t("notebook.config.variablesTitle")}
            description={t("notebook.config.variablesDescription")}
            emptyHint={t("notebook.config.variablesEmpty")}
            addLabel={t("notebook.config.addVariable")}
            keyPlaceholder="min_amount"
            valuePlaceholder="100"
            disabled={disabled}
            testId="workflow-variables"
          />
          <KeyValueField
            entries={draft.secrets}
            onChange={(secrets) => onChange({ secrets })}
            secret
            label={t("notebook.config.secretsTitle")}
            description={t("notebook.config.secretsDescription")}
            emptyHint={t("notebook.config.secretsEmpty")}
            addLabel={t("notebook.config.addSecret")}
            keyPlaceholder="api_token"
            disabled={disabled}
            testId="workflow-secrets"
          />
        </CardContent>
      </Card>

      {workflow.mine && <DeleteWorkflow workflow={workflow} />}
    </div>
  );
}

function DeleteWorkflow({ workflow }: { workflow: WorkflowDetailDto }) {
  const { t } = useTranslation();
  const router = useRouter();
  const href = useNsPath();
  const [busy, setBusy] = React.useState(false);
  const remove = async () => {
    setBusy(true);
    try {
      await api.workflows.workflowsControllerRemove({ id: workflow.id });
      toast.success(t("workflows.delete.done", { name: workflow.name }));
      router.push(href("/workflows"));
    } catch (error) {
      toast.error(
        await extractApiErrorMessage(error, t("workflows.delete.failed")),
      );
      setBusy(false);
    }
  };
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="outline"
          disabled={busy}
          className="rounded-[4px] border-2 border-destructive text-destructive hover:bg-destructive/10"
          data-testid="workflow-delete"
        >
          <Trash2 className="mr-1.5 size-4" aria-hidden />
          {t("workflows.delete.button")}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="rounded-[6px] border-2 border-border">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("workflows.delete.title", { name: workflow.name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("workflows.delete.body")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={() => void remove()}>
            {t("workflows.delete.button")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
