"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  api,
  type AgentDetailDto,
  type AgentTemplateDto,
  type AgentTemplatesResponseDto,
  type CreateAgentDto,
} from "@workspace/api-client";
import {
  Alert,
  AlertDescription,
  Button,
  Skeleton,
} from "@workspace/ui/components";
import { ArrowLeft, Bot, Save } from "lucide-react";
import { toast } from "sonner";
import { useInstanceSettings } from "@/components/instance-settings-provider";
import {
  HorizontalStepperNav,
  VerticalStepperNav,
  type StepperNavItem,
} from "@/components/stepper-nav";
import { StickyActionToolbar } from "@/components/sticky-action-toolbar";
import { useAiProviderConfigs } from "@/hooks/use-ai-provider-configs";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";
import { useRouteId } from "@/lib/use-route-id";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { AiProviderMissingBanner } from "./agent-badges";
import {
  ActionsStep,
  BasicsStep,
  InstructionsStep,
  ScopeStep,
  TriggersStep,
  type SimpleOption,
} from "./agent-editor-steps";
import type { AgentCategoryValue } from "./agent-helpers";
import { AgentTemplateSelector } from "./agent-template-selector";
import { PageHeading } from "@/components/page-title";

type StepId = "basics" | "triggers" | "scope" | "instructions" | "actions";

export function AgentEditorPage({ mode }: { mode: "new" | "edit" }) {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const nsPath = useNsPath();
  const routeId = useRouteId();
  const { providers } = useAiProviderConfigs();
  const { settings } = useInstanceSettings();

  const prefillAssetId = searchParams.get("assetId")?.trim() || null;
  const prefillSourceId = searchParams.get("sourceId")?.trim() || null;
  const prefillTemplateId = searchParams.get("template")?.trim() || null;

  const [stage, setStage] = React.useState<"templates" | "form">(
    mode === "edit" ? "form" : "templates",
  );
  const [catalog, setCatalog] =
    React.useState<AgentTemplatesResponseDto | null>(null);
  const [sources, setSources] = React.useState<SimpleOption[]>([]);
  const [assets, setAssets] = React.useState<SimpleOption[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [activeStep, setActiveStep] = React.useState<StepId>("basics");

  // Form state
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState<AgentCategoryValue>("CUSTOM");
  const [templateId, setTemplateId] = React.useState<string | null>(null);
  const [eventTypes, setEventTypes] = React.useState<string[]>([]);
  const [scopeType, setScopeType] = React.useState<
    "WORKSPACE" | "GOVERNED" | "SELECTED"
  >("WORKSPACE");
  const [scopeSourceIds, setScopeSourceIds] = React.useState<string[]>([]);
  const [scopeAssetIds, setScopeAssetIds] = React.useState<string[]>([]);
  const [instructions, setInstructions] = React.useState("");
  const [toolGroups, setToolGroups] = React.useState<string[]>([]);
  const [aiProviderConfigId, setAiProviderConfigId] =
    React.useState<string>("DEFAULT");
  const [maxRunsPerHour, setMaxRunsPerHour] = React.useState<number>(20);
  const [scopeSearch, setScopeSearch] = React.useState("");
  const [showAdvancedTools, setShowAdvancedTools] = React.useState(false);
  const [extraToolNames, setExtraToolNames] = React.useState<string[]>([]);

  const sectionRefs = React.useRef<Record<StepId, HTMLDivElement | null>>({
    basics: null,
    triggers: null,
    scope: null,
    instructions: null,
    actions: null,
  });

  const applyTemplate = React.useCallback(
    (tpl: AgentTemplateDto | null) => {
      if (tpl) {
        setName(tpl.name);
        setDescription(tpl.description);
        setCategory(tpl.category as AgentCategoryValue);
        setTemplateId(tpl.id);
        setEventTypes([...tpl.eventTypes]);
        setInstructions(tpl.instructions);
        setToolGroups([...tpl.defaultToolGroups]);
        if (prefillAssetId || prefillSourceId) {
          setScopeType("SELECTED");
          setScopeAssetIds(prefillAssetId ? [prefillAssetId] : []);
          setScopeSourceIds(prefillSourceId ? [prefillSourceId] : []);
        } else {
          setScopeType(
            tpl.defaultScopeType as "WORKSPACE" | "GOVERNED" | "SELECTED",
          );
          setScopeAssetIds([]);
          setScopeSourceIds([]);
        }
      } else {
        setName("");
        setDescription("");
        setCategory("CUSTOM");
        setTemplateId(null);
        setEventTypes([]);
        setInstructions("");
        setToolGroups([]);
        if (prefillAssetId || prefillSourceId) {
          setScopeType("SELECTED");
          setScopeAssetIds(prefillAssetId ? [prefillAssetId] : []);
          setScopeSourceIds(prefillSourceId ? [prefillSourceId] : []);
        } else {
          setScopeType("WORKSPACE");
          setScopeAssetIds([]);
          setScopeSourceIds([]);
        }
      }
      setStage("form");
    },
    [prefillAssetId, prefillSourceId],
  );

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all([
      api.agents.agentsControllerTemplates(),
      mode === "edit" && routeId
        ? api.agents.agentsControllerGet({ id: routeId })
        : Promise.resolve(null),
      api
        .searchSources({ page: { limit: 100 } })
        .then((res) =>
          (res.items ?? []).map((s) => ({
            id: s.id,
            label: s.name,
            sub: s.type,
          })),
        )
        .catch(() => [] as SimpleOption[]),
      api
        .searchAssets({ page: { limit: 100 } })
        .then((res) =>
          (res.items ?? []).map((a) => ({
            id: a.asset.id,
            label: a.asset.name || a.asset.id,
            sub: a.asset.sourceType,
          })),
        )
        .catch(() => [] as SimpleOption[]),
    ])
      .then(([tplRes, existing, srcList, assetList]) => {
        if (cancelled) return;
        setCatalog(tplRes);
        setSources(srcList);
        setAssets(assetList);

        if (existing) {
          const agent = existing as AgentDetailDto;
          setName(agent.name);
          setDescription(agent.description ?? "");
          setCategory(agent.category as AgentCategoryValue);
          setTemplateId(agent.templateId ?? null);
          setEventTypes([...agent.eventTypes]);
          setScopeType(
            agent.scopeType as "WORKSPACE" | "GOVERNED" | "SELECTED",
          );
          setScopeSourceIds([...agent.scopeSourceIds]);
          setScopeAssetIds([...agent.scopeAssetIds]);
          setInstructions(agent.instructions);
          setToolGroups([...agent.toolGroups]);
          setExtraToolNames([...agent.extraToolNames]);
          setAiProviderConfigId(agent.aiProviderConfigId ?? "DEFAULT");
          setMaxRunsPerHour(agent.maxRunsPerHour);
          setStage("form");
        } else if (prefillTemplateId) {
          const match = tplRes.templates.find(
            (item: AgentTemplateDto) => item.id === prefillTemplateId,
          );
          if (match) applyTemplate(match);
        }
      })
      .catch(async (err) => {
        if (!cancelled) {
          setError(await extractApiErrorMessage(err, t("agents.failedToLoad")));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [applyTemplate, mode, prefillTemplateId, routeId, t]);

  // Scroll-linked active step tracking (same pattern as NewSourcePage).
  React.useEffect(() => {
    if (stage !== "form") return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = entry.target.getAttribute(
              "data-step-id",
            ) as StepId | null;
            if (id) setActiveStep(id);
          }
        }
      },
      { rootMargin: "0px 0px -60% 0px", threshold: 0.1 },
    );
    for (const el of Object.values(sectionRefs.current)) {
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [stage, loading]);

  const navigateStep = (id: StepId) => {
    setActiveStep(id);
    sectionRefs.current[id]?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };

  const steps: StepperNavItem<StepId>[] = [
    {
      id: "basics",
      title: t("agents.editor.steps.basics"),
      complete: name.trim().length >= 2,
    },
    {
      id: "triggers",
      title: t("agents.editor.steps.triggers"),
      complete: eventTypes.length > 0,
    },
    {
      id: "scope",
      title: t("agents.editor.steps.scope"),
      complete:
        scopeType !== "SELECTED" ||
        scopeSourceIds.length > 0 ||
        scopeAssetIds.length > 0,
    },
    {
      id: "instructions",
      title: t("agents.editor.steps.instructions"),
      complete: instructions.trim().length >= 10,
    },
    {
      id: "actions",
      title: t("agents.editor.steps.actions"),
      complete: toolGroups.length > 0 || extraToolNames.length > 0,
    },
  ];

  const eventsByCategory = React.useMemo(() => {
    const groups = new Map<
      string,
      { title: string; events: AgentTemplatesResponseDto["events"] }
    >();
    for (const ev of catalog?.events ?? []) {
      const bucket = groups.get(ev.category) ?? {
        title: ev.categoryTitle,
        events: [],
      };
      bucket.events.push(ev);
      groups.set(ev.category, bucket);
    }
    return [...groups.entries()];
  }, [catalog]);

  const toggleEvent = (type: string) => {
    setEventTypes((prev) =>
      prev.includes(type) ? prev.filter((e) => e !== type) : [...prev, type],
    );
  };

  const setGroupMode = (
    groupId: string,
    modeType: "read" | "write",
    on: boolean,
  ) => {
    setToolGroups((prev) => {
      const next = new Set(prev);
      if (modeType === "write") {
        if (on) {
          next.add(`${groupId}:write`);
          next.add(`${groupId}:read`);
        } else {
          next.delete(`${groupId}:write`);
        }
      } else {
        if (on) {
          next.add(`${groupId}:read`);
        } else {
          next.delete(`${groupId}:read`);
          next.delete(`${groupId}:write`);
        }
      }
      return [...next];
    });
  };

  const canSave =
    name.trim().length >= 2 &&
    eventTypes.length > 0 &&
    instructions.trim().length >= 10;

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    const providerId =
      aiProviderConfigId === "DEFAULT" ? null : aiProviderConfigId;

    try {
      if (mode === "edit" && routeId) {
        const updated = await api.agents.agentsControllerUpdate({
          id: routeId,
          updateAgentDto: {
            name: name.trim(),
            description: description.trim() || null,
            category: category as CreateAgentDto["category"],
            eventTypes,
            scopeType: scopeType as CreateAgentDto["scopeType"],
            scopeSourceIds: scopeType === "SELECTED" ? scopeSourceIds : [],
            scopeAssetIds: scopeType === "SELECTED" ? scopeAssetIds : [],
            instructions: instructions.trim(),
            toolGroups,
            extraToolNames,
            aiProviderConfigId: providerId,
            maxRunsPerHour,
          },
        });
        toast.success(t("agents.editor.updatedToast"));
        router.push(nsPath(`/settings/agents/${updated.id}`));
      } else {
        const created = await api.agents.agentsControllerCreate({
          createAgentDto: {
            name: name.trim(),
            description: description.trim() || undefined,
            category: category as CreateAgentDto["category"],
            templateId: templateId ?? undefined,
            eventTypes,
            scopeType: scopeType as CreateAgentDto["scopeType"],
            scopeSourceIds: scopeType === "SELECTED" ? scopeSourceIds : [],
            scopeAssetIds: scopeType === "SELECTED" ? scopeAssetIds : [],
            instructions: instructions.trim(),
            toolGroups,
            extraToolNames,
            aiProviderConfigId: providerId,
            maxRunsPerHour,
          },
        });
        toast.success(t("agents.editor.createdToast"));
        router.push(nsPath(`/settings/agents/${created.id}`));
      }
    } catch (err) {
      setError(
        await extractApiErrorMessage(err, t("agents.editor.saveFailed")),
      );
    } finally {
      setSaving(false);
    }
  };

  const returnHref = nsPath("/settings?tab=agents");
  const chatProviders = providers.filter((p) => !p.supportsEmbedding);
  const workspaceHasDefaultAi = Boolean(
    settings.agentAiProviderConfigId || settings.aiProviderConfigId,
  );
  const missingAiProvider =
    chatProviders.length === 0 ||
    (aiProviderConfigId === "DEFAULT" && !workspaceHasDefaultAi);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 pb-24">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          {stage === "form" && mode === "new" ? (
            <Button
              variant="ghost"
              size="sm"
              className="-ml-3"
              onClick={() => setStage("templates")}
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              {t("agents.editor.backToTemplates")}
            </Button>
          ) : (
            <Button variant="ghost" size="sm" className="-ml-3" asChild>
              <Link href={returnHref}>
                <ArrowLeft className="mr-2 h-4 w-4" />
                {t("agents.editor.backToAgents")}
              </Link>
            </Button>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-[4px] border-2 border-border bg-muted/30 p-2.5">
            <Bot className="h-5 w-5 text-primary" />
          </div>
          <div>
            <PageHeading>
              {mode === "edit"
                ? t("agents.editor.editTitle")
                : t("agents.editor.newTitle")}
            </PageHeading>
            <p className="text-sm text-muted-foreground">
              {t("agents.editor.subtitle")}
            </p>
          </div>
        </div>
      </div>

      {missingAiProvider && <AiProviderMissingBanner />}

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : error && !catalog ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : stage === "templates" && catalog ? (
        <AgentTemplateSelector
          templates={catalog.templates}
          onSelect={applyTemplate}
        />
      ) : (
        <>
          <div className="sticky top-0 z-20 -mx-4 border-b-2 border-border bg-background/95 px-4 py-2 backdrop-blur-sm md:hidden">
            <HorizontalStepperNav
              steps={steps}
              activeStepId={activeStep}
              onNavigate={navigateStep}
              label={t("agents.editor.stepperLabel")}
            />
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="flex gap-8 lg:gap-12">
            <div className="min-w-0 flex-1 space-y-6">
              <div
                ref={(el) => {
                  sectionRefs.current.basics = el;
                }}
                data-step-id="basics"
                className="scroll-mt-20"
              >
                <BasicsStep
                  name={name}
                  setName={setName}
                  description={description}
                  setDescription={setDescription}
                  category={category}
                  setCategory={setCategory}
                  aiProviderConfigId={aiProviderConfigId}
                  setAiProviderConfigId={setAiProviderConfigId}
                  chatProviders={chatProviders}
                />
              </div>

              <div
                ref={(el) => {
                  sectionRefs.current.triggers = el;
                }}
                data-step-id="triggers"
                className="scroll-mt-20"
              >
                <TriggersStep
                  eventsByCategory={eventsByCategory}
                  eventTypes={eventTypes}
                  onToggleEvent={toggleEvent}
                />
              </div>

              <div
                ref={(el) => {
                  sectionRefs.current.scope = el;
                }}
                data-step-id="scope"
                className="scroll-mt-20"
              >
                <ScopeStep
                  scopeType={scopeType}
                  setScopeType={setScopeType}
                  scopeSearch={scopeSearch}
                  setScopeSearch={setScopeSearch}
                  sources={sources}
                  assets={assets}
                  scopeSourceIds={scopeSourceIds}
                  setScopeSourceIds={setScopeSourceIds}
                  scopeAssetIds={scopeAssetIds}
                  setScopeAssetIds={setScopeAssetIds}
                />
              </div>

              <div
                ref={(el) => {
                  sectionRefs.current.instructions = el;
                }}
                data-step-id="instructions"
                className="scroll-mt-20"
              >
                <InstructionsStep
                  instructions={instructions}
                  setInstructions={setInstructions}
                />
              </div>

              <div
                ref={(el) => {
                  sectionRefs.current.actions = el;
                }}
                data-step-id="actions"
                className="scroll-mt-20"
              >
                <ActionsStep
                  actionGroups={catalog?.actionGroups ?? []}
                  toolGroups={toolGroups}
                  onSetGroupMode={setGroupMode}
                  maxRunsPerHour={maxRunsPerHour}
                  setMaxRunsPerHour={setMaxRunsPerHour}
                  showAdvancedTools={showAdvancedTools}
                  setShowAdvancedTools={setShowAdvancedTools}
                  extraToolNames={extraToolNames}
                  setExtraToolNames={setExtraToolNames}
                />
              </div>
            </div>

            <aside className="hidden self-start md:sticky md:top-6 md:block md:w-44 lg:w-52">
              <VerticalStepperNav
                steps={steps}
                activeStepId={activeStep}
                onNavigate={navigateStep}
                label={t("agents.editor.stepperLabel")}
              />
            </aside>
          </div>

          <StickyActionToolbar
            onCancel={() => router.push(returnHref)}
            cancelLabel={t("common.cancel")}
            onSaveAndRun={() => void handleSave()}
            saveAndRunLabel={
              mode === "edit"
                ? t("agents.editor.saveChanges")
                : t("agents.editor.createAgent")
            }
            saveAndRunDisabled={!canSave || saving}
            isBusy={saving}
            runIcon={<Save className="h-4 w-4" />}
          />
        </>
      )}
    </div>
  );
}
