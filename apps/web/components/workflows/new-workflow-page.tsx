"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, type WorkflowDetailDto } from "@workspace/api-client";
import {
  Alert,
  AlertDescription,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Textarea,
} from "@workspace/ui/components";
import { DetailBackButton } from "@/components/detail-back-button";
import { PageHeading } from "@/components/page-title";
import { ScheduleCard } from "@/components/schedule-card";
import {
  HorizontalStepperNav,
  VerticalStepperNav,
  type StepperNavItem,
} from "@/components/stepper-nav";
import { StickyActionToolbar } from "@/components/sticky-action-toolbar";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { fetchCatalog, type QueryCatalog } from "@/lib/data-query";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { useNsPath } from "@/lib/ns-path";
import {
  draftOf,
  tableNameProblem,
  updateOf,
  type WorkflowDraft,
} from "@/lib/workflows";
import { useStorageChoice } from "@/components/storage/use-storage-choice";
import { RunsOn, useWorkflowEngines } from "./runs-on";
import { WorkflowStorage } from "./workflow-storage";
import { WorkflowInputs, WorkflowOutputs } from "./workflow-tables";

const STEPS = [
  "name",
  "inputs",
  "outputs",
  "runsOn",
  "storage",
  "schedule",
] as const;
type StepId = (typeof STEPS)[number];

type NewWorkflow = Pick<
  WorkflowDraft,
  | "name"
  | "description"
  | "inputs"
  | "outputs"
  | "engineSourceId"
  | "storage"
  | "schedule"
>;

/**
 * `/workflows/new`: what a workflow is called, reads and builds, and where and
 * when it runs. Only the name is needed; the code is written in the notebook that
 * opens next, where everything here can be changed.
 */
export function NewWorkflowPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const href = useNsPath();
  const canManage = useCan("workflow.manage");
  const [draft, setDraft] = React.useState<NewWorkflow>({
    name: "",
    description: "",
    inputs: [],
    outputs: [],
    engineSourceId: null,
    storage: null,
    schedule: { enabled: false, preset: "none", cron: "", timezone: "UTC" },
  });
  const patch = (change: Partial<NewWorkflow>) =>
    setDraft((current) => ({ ...current, ...change }));
  const engines = useWorkflowEngines(canManage);
  // Only results are kept: without outputs there is nothing to choose.
  const keeps = draft.outputs.length > 0;
  const storage = useStorageChoice({
    area: "workflows",
    enabled: canManage && keeps,
    value: draft.storage,
    onChange: (place) => patch({ storage: place }),
  });
  const [catalog, setCatalog] = React.useState<QueryCatalog | null>(null);
  const [saving, setSaving] = React.useState(false);
  /** Made already, when only the rest could not be saved: never make it twice. */
  const created = React.useRef<WorkflowDetailDto | null>(null);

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

  const sections = React.useRef(new Map<StepId, HTMLElement>());
  const section = (id: StepId) => (element: HTMLElement | null) => {
    if (element) sections.current.set(id, element);
    else sections.current.delete(id);
  };
  const [active, setActive] = React.useState<StepId>("name");
  const scrollTo = (id: StepId) => {
    setActive(id);
    sections.current
      .get(id)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const named = draft.name.trim() !== "";
  const tablesNamed = [draft.inputs, draft.outputs].every((all) =>
    all.every(({ name }) => tableNameProblem(name, all) === null),
  );
  const stored = !keeps || storage.possible;
  const ready = named && tablesNamed && stored;
  const complete: Record<StepId, boolean> = {
    name: named,
    inputs: draft.inputs.length > 0,
    outputs: draft.outputs.length > 0,
    runsOn: draft.engineSourceId !== null,
    storage: storage.placeId !== undefined,
    schedule: draft.schedule.enabled,
  };
  const steps: StepperNavItem<StepId>[] = STEPS.filter(
    (id) => (id !== "runsOn" || engines?.length) && (id !== "storage" || keeps),
  ).map((id) => ({
    id,
    title: t(`workflows.steps.${id}`),
    description: t(`workflows.steps.${id}Hint`),
    complete: complete[id],
  }));

  const create = async () => {
    setSaving(true);
    try {
      const place = keeps ? await storage.ensure() : null;
      // The test has said what is wrong with it.
      if (place === undefined) {
        scrollTo("storage");
        setSaving(false);
        return;
      }
      created.current ??= await api.workflows.workflowsControllerCreate({
        createWorkflowDto: { name: draft.name.trim() },
      });
      const stored = created.current;
      await api.workflows.workflowsControllerUpdate({
        id: stored.id,
        updateWorkflowDto: updateOf(
          { ...draftOf(stored), ...draft, storage: place },
          stored,
        ),
      });
      router.replace(href(`/workflows/${stored.id}`));
    } catch (error) {
      toast.error(
        await extractApiErrorMessage(error, t("workflows.saveFailed")),
      );
      setSaving(false);
    }
  };

  const nav = {
    steps,
    activeStepId: active,
    onNavigate: scrollTo,
    label: t("workflows.steps.label"),
  };

  return (
    <div className="space-y-6" data-testid="workflow-new-page">
      <div className="flex items-start gap-3">
        <DetailBackButton fallbackHref="/workflows" />
        <div className="min-w-0 space-y-1">
          <PageHeading>{t("workflows.new")}</PageHeading>
          <p className="max-w-3xl text-sm text-muted-foreground">
            {t("workflows.newHint")}
          </p>
        </div>
      </div>

      {!canManage ? (
        <Alert>
          <AlertDescription>{t("workflows.mayNotCreate")}</AlertDescription>
        </Alert>
      ) : (
        <>
          <div className="sticky top-0 z-20 -mx-4 border-b-2 border-border bg-background/95 px-4 py-2 backdrop-blur-sm md:hidden">
            <HorizontalStepperNav {...nav} />
          </div>
          <div className="flex gap-8 lg:gap-12">
            <form
              className="min-w-0 flex-1 space-y-8"
              onSubmit={(event) => {
                event.preventDefault();
                if (ready && !saving) void create();
              }}
            >
              <section
                ref={section("name")}
                className="scroll-mt-20"
                onFocusCapture={() => setActive("name")}
              >
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">
                      {t("workflows.steps.nameTitle")}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="workflow-name">
                        {t("workflows.fields.name")}{" "}
                        <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        id="workflow-name"
                        value={draft.name}
                        maxLength={100}
                        required
                        autoFocus
                        className="h-9 rounded-[4px] border-2 border-border"
                        onChange={(event) =>
                          patch({ name: event.target.value })
                        }
                        placeholder={t("workflows.fields.namePlaceholder")}
                      />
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
                        className="rounded-[4px] border-2 border-border"
                        onChange={(event) =>
                          patch({ description: event.target.value })
                        }
                      />
                    </div>
                  </CardContent>
                </Card>
              </section>

              <section
                ref={section("inputs")}
                className="scroll-mt-20"
                onFocusCapture={() => setActive("inputs")}
              >
                <WorkflowInputs
                  inputs={draft.inputs}
                  catalog={catalog}
                  disabled={saving}
                  onChange={(inputs) => patch({ inputs })}
                />
              </section>

              <section
                ref={section("outputs")}
                className="scroll-mt-20"
                onFocusCapture={() => setActive("outputs")}
              >
                <WorkflowOutputs
                  outputs={draft.outputs}
                  results={[]}
                  canKeepResults
                  canShare={false}
                  disabled={saving}
                  onChange={(outputs) => patch({ outputs })}
                />
              </section>

              {engines !== null && engines.length > 0 && (
                <section
                  ref={section("runsOn")}
                  className="scroll-mt-20"
                  onFocusCapture={() => setActive("runsOn")}
                >
                  <RunsOn
                    value={draft.engineSourceId}
                    engines={engines}
                    disabled={saving}
                    onChange={(engineSourceId) => patch({ engineSourceId })}
                  />
                </section>
              )}

              {keeps && (
                <section
                  ref={section("storage")}
                  className="scroll-mt-20"
                  onFocusCapture={() => setActive("storage")}
                >
                  <WorkflowStorage storage={storage} disabled={saving} />
                </section>
              )}

              <section
                ref={section("schedule")}
                className="scroll-mt-20"
                onFocusCapture={() => setActive("schedule")}
              >
                <ScheduleCard
                  title={t("workflows.schedule.title")}
                  offHint={t("workflows.schedule.off")}
                  value={draft.schedule}
                  onChange={(schedule) => patch({ schedule })}
                  disabled={saving}
                />
              </section>

              <StickyActionToolbar
                onCancel={() => router.push(href("/workflows"))}
                cancelLabel={t("common.cancel")}
                // The form's own submit creates it, also on Enter.
                onSaveAndRun={() => undefined}
                saveAndRunLabel={t("workflows.create")}
                runIcon={
                  saving ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : undefined
                }
                hint={
                  !named
                    ? t("workflows.steps.needsName")
                    : !tablesNamed
                      ? t("workflows.steps.needsTableNames")
                      : !stored
                        ? t("storage.needed")
                      : t("workflows.steps.next")
                }
                isBusy={saving}
                saveAndRunDisabled={!ready}
                saveAndRunTestId="workflow-create"
              />
            </form>
            <aside className="hidden self-start md:sticky md:top-6 md:block md:w-44 lg:w-52">
              <VerticalStepperNav {...nav} />
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
