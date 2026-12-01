"use client";

import { useNsPath } from "@/lib/ns-path";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useRouteId } from "@/lib/use-route-id";
import { ArrowLeft, Play, Trash2 } from "lucide-react";
import {
  api,
  SearchFindingsFiltersInputDtoDetectorTypeEnum,
  type CustomDetectorResponseDto,
  type CustomDetectorTrainingRunDto,
  type SearchFindingsRequestDto,
  type UpdateCustomDetectorDto,
} from "@workspace/api-client";
import { useRegisterAssistantBridge } from "@/components/assistant-workflow-provider";
import { Button } from "@workspace/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { toast } from "sonner";
import {
  CustomDetectorEditor,
  type CustomDetectorEditorSubmit,
} from "@/components/custom-detector-editor";
import { PipelineDetectorEditor } from "@/components/pipeline-detector-editor";
import { RegexDetectorEditor } from "@/components/regex-detector-editor";
import { LLMDetectorEditor } from "@/components/llm-detector-editor";
import { DecisionDetectorEditor } from "@/components/decision-detector-editor";
import { TagDetectorEditor } from "@/components/tag-detector-editor";
import { CodeDetectorEditor } from "@/components/code-detector-editor";
import {
  TransformerDetectorEditor,
  type TransformerPipelineType,
} from "@/components/transformer-detector-editor";
import { CustomDetectorTrainingHistoryTable } from "@/components/custom-detector-training-history-table";
import { CustomDetectorExtractionCoverage } from "@/components/custom-detector-extraction-coverage";
import { VisualScanBadge } from "@/components/detector-type-badge";
import { isVisualDetector } from "@/lib/custom-detector-badge";
import {
  canClassifyColumns,
  judgesWholeTable,
  isNonTrainableKind,
  resolveDetectorKind,
} from "@/lib/detector-kind";
import { DetectorColumnSensitivity } from "@/components/detector-column-sensitivity";
import { formatDate } from "@/lib/date";
import { useTranslation } from "@/hooks/use-translation";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs";
import { FindingsTable } from "@/components/findings-table";
import { RetireOutOfScopeFindings } from "@/components/retire-out-of-scope-findings";
import { narrowsDetector } from "@/lib/detector-narrowing";
import { useCan } from "@/hooks/use-me";
import { ChangedBy } from "@/components/audit-history";

// The generated DTO is out-of-sync with the server — pipeline detectors carry
// pipelineSchema rather than config/method. Extend locally until codegen is refreshed.
type DetectorWithPipeline = CustomDetectorResponseDto & {
  pipelineSchema?: Record<string, unknown>;
  aiProviderConfigId?: string | null;
};

export default function CustomDetectorDetailsPage() {
  // How a detector finds things (patterns, prompts, code) is for the people
  // who can change detectors; the API sends others no definition.
  const canManageDetector = useCan("detector.manage");
  const nsPath = useNsPath();
  const router = useRouter();
  const { t } = useTranslation();
  const detectorId = useRouteId();

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isTraining, setIsTraining] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [activeTab, setActiveTab] = useState<"overview" | "results">(
    "overview",
  );
  const [detector, setDetector] = useState<DetectorWithPipeline | null>(null);
  const [history, setHistory] = useState<CustomDetectorTrainingRunDto[]>([]);
  // Bumped when a level is saved in place, so who changed it is read again.
  const [levelChanges, setLevelChanges] = useState(0);

  const load = useCallback(async () => {
    try {
      setIsLoading(true);
      const detectorPayload = (await api.getCustomDetector(
        detectorId,
      )) as DetectorWithPipeline;
      setDetector(detectorPayload);

      // Pipeline detectors get training history (except the non-trainable
      // kinds); legacy detectors skip it for RULESET.
      const loadedKind = resolveDetectorKind(
        detectorPayload.pipelineSchema as Record<string, unknown> | null,
      );
      const isPipeline = loadedKind !== "legacy";
      if (
        !isNonTrainableKind(loadedKind) &&
        (isPipeline || detectorPayload.method !== "RULESET")
      ) {
        const historyPayload = await api.listCustomDetectorTrainingHistory(
          detectorId,
          50,
        );
        setHistory(Array.isArray(historyPayload) ? historyPayload : []);
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("detectors.failedToLoad"),
      );
      router.push(nsPath("/detectors"));
    } finally {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detectorId, router, nsPath]);

  useEffect(() => {
    if (detectorId) {
      void load();
    }
  }, [detectorId, load]);

  const handleSave = async (payload: CustomDetectorEditorSubmit) => {
    const updateRequest: UpdateCustomDetectorDto = {
      name: payload.name,
      key: payload.key,
      description: payload.description,
      method: payload.method,
      isActive: payload.isActive,
      config: payload.config,
    };

    try {
      setIsSaving(true);
      await api.updateCustomDetector(detectorId, updateRequest);
      toast.success(t("detectors.saved"));
      await load();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("detectors.failedToSave"),
      );
    } finally {
      setIsSaving(false);
    }
  };

  const [retireReviewRequested, setRetireReviewRequested] = useState(false);
  const handleRetireReviewStarted = useCallback(
    () => setRetireReviewRequested(false),
    [],
  );

  /**
   * Save a pipeline detector. A save that narrows it (fewer asset kinds, a
   * removed regex pattern) leaves findings it can no longer produce OPEN, so
   * the out-of-scope review opens and counts them — it retires nothing itself.
   */
  const savePipelineDetector = async (
    payload: {
      name: string;
      key?: string;
      description?: string;
      isActive?: boolean;
      pipelineSchema: Record<string, unknown>;
    },
    extra: { aiProviderConfigId?: string | null } = {},
  ) => {
    const narrowed = narrowsDetector(
      detector?.pipelineSchema,
      payload.pipelineSchema,
    );
    try {
      setIsSaving(true);
      // The client's update type predates pipeline detectors; the API accepts both.
      const update: UpdateCustomDetectorDto & {
        pipelineSchema: Record<string, unknown>;
        aiProviderConfigId?: string | null;
      } = {
        name: payload.name,
        key: payload.key,
        description: payload.description,
        isActive: payload.isActive,
        pipelineSchema: payload.pipelineSchema,
        ...extra,
      };
      await api.updateCustomDetector(detectorId, update);
      toast.success(t("detectors.saved"));
      await load();
      if (narrowed) setRetireReviewRequested(true);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("detectors.failedToSave"),
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleTrain = async () => {
    try {
      setIsTraining(true);
      await api.trainCustomDetector(detectorId, {});
      toast.success(t("detectors.trainingStarted"));
      await load();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("detectors.failedToTrain"),
      );
    } finally {
      setIsTraining(false);
    }
  };

  const handleDelete = async () => {
    try {
      setIsDeleting(true);
      await api.deleteCustomDetector(detectorId);
      toast.success(t("detectors.deleted"));
      router.push(nsPath("/detectors"));
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("detectors.failedToDelete"),
      );
      setIsDeleting(false);
      setShowDeleteDialog(false);
    }
  };

  const assistantBridge = useMemo(
    () => ({
      contextKey: "detector.edit" as const,
      canOpen: true,
      getContext: () => ({
        key: "detector.edit" as const,
        route: `/detectors/${detectorId}`,
        title: "Detector Tuning Assistant",
        entityId: detectorId,
        values: detector
          ? {
              name: detector.name,
              key: detector.key,
              method: detector.method,
              config: detector.config,
              description: detector.description ?? "",
              isActive: detector.isActive,
            }
          : {},
        schema: null,
        validation: { isValid: true, missingFields: [], errors: [] },
        metadata: {},
      }),
      // This page renders one of several read-only-with-dialogs detector
      // editors depending on detector kind; field patches aren't applied here.
      applyAction: () => undefined,
    }),
    [detector, detectorId],
  );

  useRegisterAssistantBridge(assistantBridge);

  const detectorKey = detector?.key;
  const findingsFilters = useMemo<SearchFindingsRequestDto["filters"]>(
    () => ({
      detectorType: [SearchFindingsFiltersInputDtoDetectorTypeEnum.Custom],
      customDetectorKey: detectorKey ? [detectorKey] : [],
      includeResolved: true,
    }),
    [detectorKey],
  );

  if (isLoading || !detector) {
    return (
      <div className="text-sm text-muted-foreground">
        {t("detectors.loadingLabel")}
      </div>
    );
  }

  const sourcesUsing = detector.sourcesUsing ?? [];
  // Pipeline detectors (GLiNER2 / REGEX / LLM / TAG / transformer) carry
  // pipelineSchema instead of config. The kind resolves through the shared
  // helper so edit renders the same editor the create flow used.
  const detectorKind = resolveDetectorKind(
    detector.pipelineSchema as Record<string, unknown> | null,
  );
  const isPipelineDetector = detectorKind !== "legacy";
  const pipelineSchemaType = (
    detector.pipelineSchema as Record<string, unknown>
  )?.type as string | undefined;
  const isRegexPipeline = detectorKind === "regex";
  const isLLMPipeline = detectorKind === "llm";
  const isDecisionPipeline = detectorKind === "decision";
  const isTagPipeline = detectorKind === "tag";
  const isCodePipeline = detectorKind === "code";
  const isTransformerPipeline = detectorKind === "transformer";
  // Detectors that have no model-training step (regex / LLM / transformer /
  // tag). A tag detector has nothing to train on at all: it never runs.
  const isNonTrainable = isNonTrainableKind(detectorKind);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="outline"
          size="sm"
          onClick={() => router.push(nsPath("/detectors"))}
        >
          <ArrowLeft className="h-4 w-4" />
          {t("detectors.backToCustom")}
        </Button>
        <div className="flex items-center gap-2">
          {!isNonTrainable &&
            (isPipelineDetector || detector.method !== "RULESET") && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleTrain}
                disabled={isTraining}
                data-testid="btn-train-detector"
              >
                <Play className="h-4 w-4" />
                {isTraining ? t("common.training") : t("detectors.trainNow")}
              </Button>
            )}
          <Button
            size="sm"
            className="rounded-[4px] border-2 border-border bg-destructive text-white hover:bg-destructive/90"
            onClick={() => setShowDeleteDialog(true)}
            data-testid="btn-delete-detector"
          >
            <Trash2 className="h-4 w-4" />
            {t("common.delete")}
          </Button>
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as "overview" | "results")}
        urlParam="tab"
        className="space-y-4"
      >
        <TabsList className="h-auto rounded-[4px] border-2 border-border bg-background p-1">
          <TabsTrigger value="overview" className="rounded-[3px]">
            {t("detectors.overviewTab")}
          </TabsTrigger>
          <TabsTrigger value="results" className="rounded-[3px]">
            {t("detectors.resultsTab")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <Card className="border-2 border-border rounded-[6px]">
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <CardTitle>{detector.name}</CardTitle>
                    {isVisualDetector(pipelineSchemaType) ? (
                      <VisualScanBadge />
                    ) : null}
                  </div>
                  <CardDescription className="font-mono text-xs">
                    {detector.key}
                  </CardDescription>
                  <ChangedBy
                    key={levelChanges}
                    entityType="custom-detectors"
                    entityId={detector.id}
                    createdAt={detector.createdAt}
                    className="mt-1"
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent
              className={`grid gap-3 ${!isNonTrainable && (isPipelineDetector || detector.method !== "RULESET") ? "md:grid-cols-3" : "md:grid-cols-2"}`}
            >
              <div className="rounded-[4px] border border-border/20 p-3">
                <p className="text-xs text-muted-foreground mb-1">
                  {t("detectors.sourcesUsing")}
                </p>
                {sourcesUsing.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {t("common.none")}
                  </p>
                ) : (
                  <ul className="space-y-0.5">
                    {sourcesUsing.map((source) => (
                      <li key={source.id}>
                        <a
                          href={nsPath(`/sources/${source.id}`)}
                          className="text-sm font-medium underline underline-offset-2 hover:text-foreground/70"
                        >
                          {source.name}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-[4px] border border-border/20 p-3">
                <p className="text-xs text-muted-foreground">
                  {t("detectors.sourcesWithFindings")}
                </p>
                <p className="text-lg font-semibold">
                  {detector.sourcesWithFindingsCount}
                </p>
              </div>
              {!isNonTrainable &&
                (isPipelineDetector || detector.method !== "RULESET") && (
                  <div className="rounded-[4px] border border-border/20 p-3">
                    <p className="text-xs text-muted-foreground">
                      {t("detectors.lastTrained")}
                    </p>
                    <p className="text-sm font-medium">
                      {detector.lastTrainedAt
                        ? formatDate(detector.lastTrainedAt)
                        : t("detectors.never")}
                    </p>
                  </div>
                )}
            </CardContent>
          </Card>

          {canManageDetector && canClassifyColumns(detector.pipelineSchema) ? (
            <Card className="border-2 border-border rounded-[6px]">
              <CardContent className="pt-6">
                <DetectorColumnSensitivity
                  detectorId={detectorId}
                  value={{
                    level: detector.columnClassification,
                    columns: detector.classifiedColumns,
                  }}
                  wholeTable={judgesWholeTable(detector.pipelineSchema)}
                  // Not a reload: the editor below may hold unsaved changes.
                  onSaved={({ level, columns }) => {
                    setDetector((current) =>
                      current
                        ? {
                            ...current,
                            columnClassification: level,
                            classifiedColumns: columns,
                          }
                        : current,
                    );
                    setLevelChanges((count) => count + 1);
                  }}
                />
              </CardContent>
            </Card>
          ) : null}

          {canManageDetector ? (
            isPipelineDetector ? (
              isTransformerPipeline ? (
                <TransformerDetectorEditor
                  pipelineType={pipelineSchemaType as TransformerPipelineType}
                  mode="edit"
                  detectorId={detectorId}
                  submitLabel={t("common.save")}
                  isSubmitting={isSaving}
                  initialPipelineSchema={detector.pipelineSchema}
                  initialName={detector.name}
                  initialKey={detector.key}
                  initialDescription={detector.description ?? ""}
                  initialIsActive={detector.isActive}
                  onSubmit={(payload) => savePipelineDetector(payload)}
                />
              ) : isRegexPipeline ? (
                <RegexDetectorEditor
                  mode="edit"
                  detectorId={detectorId}
                  submitLabel={t("common.save")}
                  isSubmitting={isSaving}
                  initialPipelineSchema={detector.pipelineSchema}
                  initialName={detector.name}
                  initialKey={detector.key}
                  initialDescription={detector.description ?? ""}
                  onSubmit={(payload) => savePipelineDetector(payload)}
                />
              ) : isLLMPipeline ? (
                <LLMDetectorEditor
                  mode="edit"
                  detectorId={detectorId}
                  submitLabel={t("common.save")}
                  isSubmitting={isSaving}
                  initialPipelineSchema={detector.pipelineSchema}
                  initialName={detector.name}
                  initialKey={detector.key}
                  initialDescription={detector.description ?? ""}
                  initialIsActive={detector.isActive}
                  initialAiProviderConfigId={
                    detector.aiProviderConfigId ?? null
                  }
                  onSubmit={(payload) =>
                    savePipelineDetector(payload, {
                      aiProviderConfigId: payload.aiProviderConfigId,
                    })
                  }
                />
              ) : isDecisionPipeline ? (
                <DecisionDetectorEditor
                  mode="edit"
                  detectorId={detectorId}
                  submitLabel={t("common.save")}
                  isSubmitting={isSaving}
                  initialPipelineSchema={detector.pipelineSchema}
                  initialSecretKeys={
                    (detector as { secretKeys?: string[] }).secretKeys ?? []
                  }
                  initialName={detector.name}
                  initialKey={detector.key}
                  initialDescription={detector.description ?? ""}
                  initialIsActive={detector.isActive}
                  onSubmit={(payload) => savePipelineDetector(payload)}
                />
              ) : isCodePipeline ? (
                <CodeDetectorEditor
                  mode="edit"
                  detectorId={detectorId}
                  submitLabel={t("common.save")}
                  isSubmitting={isSaving}
                  initialPipelineSchema={detector.pipelineSchema}
                  initialSecretKeys={
                    (detector as { secretKeys?: string[] }).secretKeys ?? []
                  }
                  initialName={detector.name}
                  initialKey={detector.key}
                  initialDescription={detector.description ?? ""}
                  initialIsActive={detector.isActive}
                  onSubmit={(payload) => savePipelineDetector(payload)}
                />
              ) : isTagPipeline ? (
                <TagDetectorEditor
                  mode="edit"
                  submitLabel={t("common.save")}
                  isSubmitting={isSaving}
                  initialPipelineSchema={detector.pipelineSchema}
                  initialName={detector.name}
                  initialKey={detector.key}
                  initialDescription={detector.description ?? ""}
                  initialIsActive={detector.isActive}
                  onSubmit={(payload) => savePipelineDetector(payload)}
                />
              ) : (
                <PipelineDetectorEditor
                  mode="edit"
                  detectorId={detectorId}
                  submitLabel={t("common.save")}
                  isSubmitting={isSaving}
                  initialPipelineSchema={detector.pipelineSchema}
                  initialName={detector.name}
                  initialKey={detector.key}
                  initialDescription={detector.description ?? ""}
                  onSubmit={(payload) => savePipelineDetector(payload)}
                />
              )
            ) : (
              <CustomDetectorEditor
                mode="edit"
                initialValue={{
                  id: detector.id,
                  name: detector.name,
                  key: detector.key,
                  description: detector.description ?? "",
                  method: detector.method,
                  isActive: detector.isActive,
                  config: detector.config,
                }}
                submitLabel={t("common.save")}
                isSubmitting={isSaving}
                onSubmit={handleSave}
              />
            )
          ) : (
            <div
              className="rounded-md border border-dashed p-6 text-sm"
              data-testid="detector-definition-hidden"
            >
              <p className="font-medium">
                {t("detectors.definitionHiddenTitle")}
              </p>
              <p className="mt-1 text-muted-foreground">
                {t("detectors.definitionHiddenDescription")}
              </p>
            </div>
          )}

          {isPipelineDetector && (
            <RetireOutOfScopeFindings
              detectorId={detectorId}
              detectorKey={detector.key}
              reviewRequested={retireReviewRequested}
              onReviewStarted={handleRetireReviewStarted}
            />
          )}

          {Boolean(detector.config?.extractor) && (
            <section className="space-y-4">
              <h2 className="font-serif text-2xl font-black uppercase tracking-[0.06em]">
                {t("detectors.extractionTab")}
              </h2>
              <CustomDetectorExtractionCoverage detectorId={detectorId} />
            </section>
          )}

          {!isNonTrainable &&
            (isPipelineDetector || detector.method !== "RULESET") && (
              <section
                data-testid="training-history-section"
                className="space-y-4"
              >
                <div>
                  <h2 className="font-serif text-2xl font-black uppercase tracking-[0.06em]">
                    {t("detectors.trainingHistoryTab")}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {t("detectors.findingsCount", {
                      count: detector.findingsCount,
                    })}
                  </p>
                </div>
                <CustomDetectorTrainingHistoryTable history={history} />
              </section>
            )}
        </TabsContent>

        <TabsContent value="results" className="space-y-4">
          {activeTab === "results" ? (
            <Suspense>
              <FindingsTable lockedFilters={findingsFilters} disableUrlSync />
            </Suspense>
          ) : null}
        </TabsContent>
      </Tabs>

      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("detectors.deleteTitle", { name: detector.name })}
            </DialogTitle>
            <DialogDescription asChild>
              <div className="space-y-3">
                <p>{t("detectors.deleteConfirm")}</p>
                {sourcesUsing.length > 0 && (
                  <div className="rounded-[4px] border border-destructive/40 bg-destructive/5 p-3">
                    <p className="text-sm font-medium text-destructive mb-2">
                      This detector is used in {sourcesUsing.length} source
                      {sourcesUsing.length !== 1 ? "s" : ""}:
                    </p>
                    <ul className="space-y-1">
                      {sourcesUsing.map((source) => (
                        <li key={source.id}>
                          <a
                            href={nsPath(`/sources/${source.id}`)}
                            className="text-sm underline underline-offset-2 text-destructive hover:text-destructive/70"
                            target="_blank"
                            rel="noreferrer"
                          >
                            {source.name}
                          </a>
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs text-muted-foreground mt-2">
                      {t("detectors.deleteImpact")}
                    </p>
                  </div>
                )}
              </div>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowDeleteDialog(false)}
              disabled={isDeleting}
            >
              {t("common.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={isDeleting}
              data-testid="btn-delete-detector-confirm"
            >
              {isDeleting
                ? t("detectors.deleting")
                : t("detectors.deleteButton")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
