"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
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
import { assistantChatSubject } from "@workspace/schemas/assistant";
import { carryDraftChat } from "@/lib/assistant-chats";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { useNsPath } from "@/lib/ns-path";
import { RunsOn } from "./runs-on";
import { useNewWorkflow } from "./use-new-workflow";
import { WorkflowStorage } from "./workflow-storage";
import { WorkflowTablesEditor } from "./workflow-tables";

const STEPS = ["name", "tables", "runsOn", "storage", "schedule"] as const;
/** Where the chat about a table waits until the workflow has an id. */
const DRAFT_CHAT = "new-workflow";

type StepId = (typeof STEPS)[number];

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
  const canAddEngine = useCan("source.manage");
  const {
    draft,
    patch,
    engines,
    keeps,
    storage,
    catalog,
    catalogFailed,
    refreshCatalog,
    reloadEngines,
    cells,
    tablesNamed,
    stored,
    save,
  } = useNewWorkflow({ enabled: canManage });
  const [saving, setSaving] = React.useState(false);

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

  const offersEngines =
    engines !== null && (engines.length > 0 || canAddEngine);
  const named = draft.name.trim() !== "";
  const ready = named && tablesNamed && stored;
  const complete: Record<StepId, boolean> = {
    name: named,
    tables: draft.inputs.length > 0 || draft.outputs.length > 0,
    runsOn: draft.engineSourceId !== null,
    storage: storage.placeId !== undefined,
    schedule: draft.schedule.enabled,
  };
  const steps: StepperNavItem<StepId>[] = STEPS.filter(
    (id) => (id !== "runsOn" || offersEngines) && (id !== "storage" || keeps),
  ).map((id) => ({
    id,
    title: t(`workflows.steps.${id}`),
    description: t(`workflows.steps.${id}Hint`),
    complete: complete[id],
  }));

  const create = async () => {
    setSaving(true);
    try {
      const stored = await save();
      if (!stored) {
        scrollTo("storage");
        setSaving(false);
        return;
      }
      carryDraftChat(
        DRAFT_CHAT,
        assistantChatSubject("workflow-table", stored.id),
      );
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
            <div className="min-w-0 flex-1 space-y-8">
              <section
                ref={section("name")}
                className="scroll-mt-20"
                onFocusCapture={() => setActive("name")}
              >
                {/* Enter in a name creates it; on the canvas it must not. */}
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (ready && !saving) void create();
                  }}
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
                          data-testid="workflow-name"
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
                </form>
              </section>

              <section
                ref={section("tables")}
                className="scroll-mt-20"
                onFocusCapture={() => setActive("tables")}
              >
                <WorkflowTablesEditor
                  draftKey={DRAFT_CHAT}
                  tables={{
                    inputs: draft.inputs,
                    outputs: draft.outputs,
                    engineSourceId: draft.engineSourceId,
                    cells,
                  }}
                  catalog={catalog}
                  catalogFailed={catalogFailed}
                  onRefreshCatalog={refreshCatalog}
                  disabled={saving}
                  onChange={({ inputs, outputs }) => patch({ inputs, outputs })}
                />
              </section>

              {offersEngines && (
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
                    onEngineAdded={reloadEngines}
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
                onSaveAndRun={() => void create()}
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
            </div>

            <aside className="hidden self-start md:sticky md:top-6 md:block md:w-44 lg:w-52">
              <VerticalStepperNav {...nav} />
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
