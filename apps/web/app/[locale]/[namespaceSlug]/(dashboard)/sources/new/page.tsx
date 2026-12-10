"use client";

import { nsPath } from "@/lib/ns-path";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import {
  api,
  type AssistantUiAction,
  type StartRunnerDto,
} from "@workspace/api-client";
import {
  useRegisterAssistantBridge,
  type AssistantPageBridge,
} from "@/components/assistant-workflow-provider";
import { buildSourceMentions } from "@/lib/assistant-source-mentions";
import { getSourceLabel } from "@workspace/schemas/source-labels";
import { SourceTypeSelector } from "@/components/source-type-selector";
import {
  SourceForm,
  type SourceFormHandle,
  type SourceType,
} from "@/components/source-form";
import { SourceExampleSelector } from "@/components/source-example-selector";
import {
  SourceScanConfig,
  type DetectorConfigInput,
  type SourceScanConfigHandle,
} from "@/components/source-scan-config";
import { SourceDetectorConfigCard } from "@/components/source-detector-config-card";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card";
import {
  HorizontalStepperNav,
  VerticalStepperNav,
  type SourceStepId,
} from "@/components/source-stepper";
import { StickyActionToolbar } from "@/components/sticky-action-toolbar";
import { TestConnectionDialog } from "@/components/test-connection-dialog";
import { useSourceConnectionTest } from "@/hooks/use-source-connection-test";
import {
  createDefaultNightlySchedule,
  scheduleFieldsFor,
  type ScheduleValue,
} from "@/components/schedule-card";
import { toast } from "sonner";
import { getSourceExamples, type SourceExample } from "@/lib/example-loader";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import {
  flattenObjectToPatches,
  setValueAtPath,
} from "@/lib/assistant-form-utils";
import { sanitizeTemplateConfig } from "@/lib/template-example-sanitizer";
import { useTranslation } from "@/hooks/use-translation";
import {
  UploadedFiles,
  type UploadedFileMetadata,
} from "@/components/uploaded-files";
import { deleteSourceFile, uploadSourceFile } from "@/lib/source-files-api";
import { loadScaffold } from "@/components/notebook/custom-source-config";

/**
 * A CUSTOM source is created the moment its starting point is chosen, rather
 * than at the end of the form.
 *
 * Everything a notebook author actually does needs an id: uploading a file,
 * running a cell, testing the connection, previewing extract(). Deferring
 * creation meant the whole page carried a second, worse implementation of each
 * of those — files queued as "pending" and silently dropped, Run disabled until
 * a save that could not happen until a name was typed. So the source is saved
 * first with a placeholder name and the author edits a real thing from the
 * first keystroke. It appears in the source list straight away, which is the
 * honest thing for a record that exists; renaming it is the next field they
 * fill in.
 */
const CUSTOM_DRAFT_NAME_KEY = "sources.new.customDraftName";

const normalizeDetectors = (detectors: DetectorConfigInput[]) =>
  detectors
    .filter((detector) => detector.type.toUpperCase() !== "CUSTOM")
    .filter((detector) => detector.type)
    .map((detector) => ({
      type: detector.type,
      enabled: detector.enabled,
      ...(detector.config && Object.keys(detector.config).length > 0
        ? { config: detector.config }
        : {}),
    }));

export default function NewSourcePage() {
  const router = useRouter();
  const { t } = useTranslation();
  const sourceFormRef = useRef<SourceFormHandle | null>(null);
  const [selectedSourceType, setSelectedSourceType] =
    useState<SourceType | null>(null);
  const [showExamples, setShowExamples] = useState(true);
  const [formDefaultValues, setFormDefaultValues] = useState<
    Record<string, unknown> | undefined
  >(undefined);
  const [detectors, setDetectors] = useState<DetectorConfigInput[]>([]);
  const [selectedCustomDetectorIds, setSelectedCustomDetectorIds] = useState<
    string[]
  >([]);
  const [detectorDefaults, setDetectorDefaults] = useState<
    DetectorConfigInput[]
  >([]);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const sourceIdRef = useRef<string | null>(null);
  const inFlightSaveRef = useRef<Promise<string | null> | null>(null);
  const lastSaveErrorRef = useRef<string | null>(null);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileMetadata[]>(
    [],
  );
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [pendingRemovalIds, setPendingRemovalIds] = useState<Set<string>>(
    new Set(),
  );
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [schedule, setSchedule] = useState<ScheduleValue>(
    createDefaultNightlySchedule,
  );
  const {
    isTesting: isTestingConfig,
    dialog: testConnectionDialog,
    runTest: runConnectionTest,
    cancelTest: cancelConnectionTest,
    handleOpenChange: handleTestDialogOpenChange,
  } = useSourceConnectionTest();

  const updateSourceId = (nextId: string | null) => {
    const previousId = sourceIdRef.current;
    sourceIdRef.current = nextId;
    setSourceId(nextId);
    if (nextId && nextId !== previousId && typeof window !== "undefined") {
      window.history.replaceState(null, "", nsPath(`/sources/${nextId}/edit`));
    }
  };

  /**
   * Create the source now and hand the author its edit page.
   *
   * Only for CUSTOM. Every other type is a form that is answered before it is
   * worth saving; a notebook is a thing you work on, and working on it needs an
   * id (uploads, runs, connection tests all address one).
   */
  const createCustomDraft = async (
    config: Record<string, unknown> | undefined,
    extras?: {
      detectors?: DetectorConfigInput[];
      customDetectorIds?: string[];
    },
  ) => {
    setIsSavingConfig(true);
    try {
      const notebook = (
        config as { required?: { notebook?: { cells?: unknown[] } } } | undefined
      )?.required?.notebook;
      // A blank start still gets the scaffold: the starter cells already
      // satisfy the connector contract, so the first edit is a change to
      // working code rather than a guess at what is required.
      const cells =
        Array.isArray(notebook?.cells) && notebook.cells.length > 0
          ? notebook.cells
          : await loadScaffold();

      const created = await api.sources.sourcesControllerCreateSource({
        createSourceDto: {
          name: t(CUSTOM_DRAFT_NAME_KEY),
          type: "CUSTOM",
          config: {
            ...(config ?? {}),
            type: "CUSTOM",
            required: { notebook: { revision: 1, cells } },
            masked: { secrets: {} },
            optional:
              (config as { optional?: Record<string, unknown> } | undefined)
                ?.optional ?? {},
            ...(extras?.detectors?.length
              ? { detectors: normalizeDetectors(extras.detectors) }
              : {}),
            ...(extras?.customDetectorIds?.length
              ? { custom_detectors: extras.customDetectorIds }
              : {}),
          },
          ...scheduleFieldsFor(createDefaultNightlySchedule()),
        } as never,
      });
      if (!created?.id) {
        throw new Error("The API returned no source id");
      }
      router.replace(nsPath(`/sources/${created.id}/edit`));
    } catch (error) {
      setIsSavingConfig(false);
      toast.error(
        await extractApiErrorMessage(error, t("sources.new.createFailed")),
      );
    }
  };

  const handleSelectExample = (example: SourceExample) => {
    const {
      type: _type,
      detectors: exampleDetectors,
      custom_detectors: exampleCustomDetectors,
      ...configData
    } = example.config as Record<string, unknown>;
    const templateDetectors = Array.isArray(exampleDetectors)
      ? exampleDetectors.map((detector) => ({
          type: String((detector as { type?: unknown }).type ?? ""),
          enabled: Boolean((detector as { enabled?: unknown }).enabled ?? true),
          config:
            (detector as { config?: Record<string, unknown> }).config ?? {},
        }))
      : [];
    const templateCustomDetectorIds = Array.isArray(exampleCustomDetectors)
      ? exampleCustomDetectors
          .map((entry) => String(entry).trim())
          .filter((entry) => entry.length > 0)
      : [];

    // A CUSTOM source is saved here rather than at the end of the form, so the
    // template's detectors travel with the create request instead of into form
    // state this page is about to navigate away from.
    if (selectedSourceType === "CUSTOM") {
      void createCustomDraft(sanitizeTemplateConfig(configData), {
        detectors: templateDetectors,
        customDetectorIds: templateCustomDetectorIds,
      });
      return;
    }

    setFormDefaultValues(sanitizeTemplateConfig(configData));
    setSelectedCustomDetectorIds(templateCustomDetectorIds);
    setDetectors(templateDetectors);
    setDetectorDefaults(templateDetectors);
    setSchedule(createDefaultNightlySchedule());
    updateSourceId(null);
    setUploadedFiles([]);
    setPendingFiles([]);
    setPendingRemovalIds(new Set());
    setShowExamples(false);
  };

  const handleStartBlank = () => {
    if (selectedSourceType === "CUSTOM") {
      void createCustomDraft(undefined);
      return;
    }
    setShowExamples(false);
    setFormDefaultValues(undefined);
    setDetectors([]);
    setSelectedCustomDetectorIds([]);
    setDetectorDefaults([]);
    setSchedule(createDefaultNightlySchedule());
    updateSourceId(null);
    setUploadedFiles([]);
    setPendingFiles([]);
    setPendingRemovalIds(new Set());
  };

  const resetSourceFlowState = () => {
    setShowExamples(true);
    setFormDefaultValues(undefined);
    setDetectors([]);
    setSelectedCustomDetectorIds([]);
    setDetectorDefaults([]);
    setSchedule(createDefaultNightlySchedule());
    updateSourceId(null);
    setUploadedFiles([]);
    setPendingFiles([]);
    setPendingRemovalIds(new Set());
  };

  const handleSelectSourceType = (type: SourceType) => {
    if (selectedSourceType === type) return;
    setSelectedSourceType(type);
    resetSourceFlowState();
    if (type === "SANDBOX") {
      setShowExamples(false);
    }
  };

  const persistUploadedFiles = async (
    savedId: string,
    newlyCreated: boolean,
  ) => {
    if (selectedSourceType !== "SANDBOX") return true;

    const retained = uploadedFiles.filter(
      (file) => !pendingRemovalIds.has(file.id),
    );
    const results = await Promise.allSettled(
      pendingFiles.map((file) => uploadSourceFile(savedId, file)),
    );
    const additions = results
      .filter(
        (result): result is PromiseFulfilledResult<UploadedFileMetadata> =>
          result.status === "fulfilled",
      )
      .map((result) => result.value);
    const uploadFailures = results.length - additions.length;

    if (retained.length + additions.length === 0) {
      if (newlyCreated) {
        await api.sources
          .sourcesControllerDeleteSource({ id: savedId })
          .catch(() => undefined);
      }
      toast.error(t("sources.uploadedFiles.allUploadsFailed"));
      return false;
    }

    // Additions are durable before removals, so an edit cannot transiently
    // leave the source empty and trigger the API's final-file protection.
    const deletionResults = await Promise.allSettled(
      [...pendingRemovalIds].map((fileId) => deleteSourceFile(savedId, fileId)),
    );
    const removalIds = [...pendingRemovalIds];
    const failedDeletionIds = new Set<string>(
      deletionResults.flatMap((result, index) =>
        result.status === "rejected" ? [removalIds[index]!] : [],
      ),
    );

    setUploadedFiles([
      ...uploadedFiles.filter(
        (file) =>
          !pendingRemovalIds.has(file.id) || failedDeletionIds.has(file.id),
      ),
      ...additions,
    ]);
    setPendingFiles(
      pendingFiles.filter((_, index) => results[index]?.status === "rejected"),
    );
    setPendingRemovalIds(failedDeletionIds);
    if (uploadFailures > 0)
      toast.error(
        t("sources.uploadedFiles.uploadFailures", { count: uploadFailures }),
      );
    if (failedDeletionIds.size > 0)
      toast.error(
        t("sources.uploadedFiles.deletionFailures", {
          count: failedDeletionIds.size,
        }),
      );
    return true;
  };

  const saveSourceConfig = async (data: Record<string, unknown>) => {
    if (!selectedSourceType) {
      toast.error(t("sources.typeRequired"));
      return null;
    }

    const {
      name,
      description,
      type: _type,
      detectors: _detectors,
      ...configFields
    } = data;

    if (!name) {
      toast.error(t("sources.nameRequired"));
      return null;
    }

    const descriptionValue =
      typeof description === "string" && description.trim().length > 0
        ? description
        : undefined;

    const detectorPayload = normalizeDetectors(detectors);
    const config = {
      type: selectedSourceType,
      ...configFields,
      ...(selectedCustomDetectorIds.length > 0
        ? { custom_detectors: selectedCustomDetectorIds }
        : {}),
      ...(detectorPayload.length > 0 ? { detectors: detectorPayload } : {}),
    };

    const scheduleFields = scheduleFieldsFor(schedule);

    if (
      selectedSourceType === "SANDBOX" &&
      uploadedFiles.filter((file) => !pendingRemovalIds.has(file.id)).length +
        pendingFiles.length ===
        0
    ) {
      toast.error(t("sources.uploadedFiles.requiredBeforeSave"));
      return null;
    }

    const existingSourceId = sourceIdRef.current;
    if (existingSourceId) {
      const updated = await api.sources.sourcesControllerUpdateSource({
        id: existingSourceId,
        updateSourceDto: {
          name: String(name),
          description: descriptionValue ?? "",
          config,
          ...scheduleFields,
        },
      });
      const savedId = updated?.id || existingSourceId;
      return (await persistUploadedFiles(savedId, false)) ? savedId : null;
    }

    const createPayload = {
      name: String(name),
      ...(descriptionValue ? { description: descriptionValue } : {}),
      type: selectedSourceType,
      config,
      ...scheduleFields,
    };

    const created = await api.sources.sourcesControllerCreateSource({
      createSourceDto: createPayload,
    });
    const savedId = created?.id || null;
    if (!savedId) return null;
    // Record immediately before optional file uploads so retries never double-create.
    updateSourceId(savedId);
    const filesOk = await persistUploadedFiles(savedId, true);
    if (!filesOk) {
      updateSourceId(null);
      return null;
    }
    return savedId;
  };

  const persistSource = async (data: Record<string, unknown>) => {
    if (inFlightSaveRef.current) {
      return inFlightSaveRef.current;
    }
    const run = (async () => {
      try {
        setIsSavingConfig(true);
        lastSaveErrorRef.current = null;
        const savedId = await saveSourceConfig(data);
        if (!savedId) return null;

        updateSourceId(savedId);
        return savedId;
      } catch (error) {
        console.error("Failed to save source:", error);
        const errorMessage = await extractApiErrorMessage(
          error,
          "Failed to save source. Please try again.",
        );
        lastSaveErrorRef.current = errorMessage;
        toast.error(errorMessage);
        return null;
      } finally {
        setIsSavingConfig(false);
        inFlightSaveRef.current = null;
      }
    })();
    inFlightSaveRef.current = run;
    return run;
  };

  const handleTestConfig = async (data: Record<string, unknown>) => {
    await runConnectionTest(() => persistSource(data), {
      getSaveFailureMessage: () =>
        lastSaveErrorRef.current ?? t("sources.new.incompleteSettings"),
    });
  };

  const handleSaveAndRun = async (data: Record<string, unknown>) => {
    try {
      if (!selectedSourceType) {
        toast.error(t("sources.typeRequired"));
        return;
      }

      const sourceToRun = await persistSource(data);
      if (!sourceToRun) {
        return;
      }

      toast.success(t("sources.saved"));
      const startRunnerDto: StartRunnerDto = { triggerType: "MANUAL" };
      const runner = await api.runners.cliRunnerControllerStartRunner({
        sourceId: sourceToRun,
        startRunnerDto,
      });
      if (runner?.id) {
        router.push(nsPath(`/scans/${runner.id}`));
      } else {
        router.push(nsPath("/scans"));
      }
    } catch (error) {
      console.error("Failed to save and run source:", error);
      toast.error(
        error instanceof Error
          ? `Failed to save source: ${error.message}`
          : "Failed to save source. Please try again.",
      );
    }
  };

  const examples = selectedSourceType
    ? getSourceExamples(selectedSourceType)
    : [];

  // Back goes one step back through what was chosen — form → template → source
  // type → the source list — rather than always out to the list. A source that
  // was already saved from the form has nowhere earlier to go back to: picking
  // again would start a second source.
  const inForm = !!selectedSourceType && !(showExamples && !formDefaultValues);
  const backTarget: "sources" | "types" | "templates" =
    !selectedSourceType || sourceId
      ? "sources"
      : inForm && selectedSourceType !== "SANDBOX" && examples.length > 0
        ? "templates"
        : "types";
  const backLabel = t(
    backTarget === "sources"
      ? "sources.new.backToSources"
      : backTarget === "types"
        ? "sources.new.backToSourceTypes"
        : "sources.new.backToTemplates",
  );
  const handleBack = () => {
    if (backTarget === "sources") {
      router.push(nsPath("/sources"));
      return;
    }
    if (backTarget === "types") setSelectedSourceType(null);
    resetSourceFlowState();
  };

  const assistantBridge = useMemo<AssistantPageBridge | null>(() => {
    if (!selectedSourceType || showExamples) {
      return null;
    }

    // Only CUSTOM sources get an assistant. Every other type is a form the
    // schema already explains better than a chat window can, and one offered on
    // all of them was noise on the ones that did not need it. A registered
    // bridge that cannot open is what turns it off here — returning no bridge
    // would instead fall back to the global assistant.
    if (selectedSourceType !== "CUSTOM") {
      return {
        contextKey: "source.create" as const,
        canOpen: false,
        getContext: () => ({
          key: "source.create" as const,
          route: "/sources/new",
          title: t("sources.new.setupAssistant"),
          entityId: null,
          values: {},
          schema: null,
          validation: { isValid: true, missingFields: [], errors: [] },
          metadata: { sourceType: selectedSourceType },
        }),
        applyAction: () => undefined,
      };
    }

    return {
      contextKey: "source.create" as const,
      canOpen: true,
      getMentions: () =>
        buildSourceMentions({
          cells: sourceFormRef.current?.getNotebookContext()?.cells ?? null,
          files: [
            ...uploadedFiles.map((file) => ({
              name: file.fileName,
              detail: "uploaded",
            })),
            ...pendingFiles.map((file) => ({
              name: file.name,
              detail: "pending upload — saved with the source",
            })),
          ],
          localFolders:
            sourceFormRef.current?.getNotebookContext()?.localFolders ?? [],
          detectors,
        }),
      getContext: async () => {
        const formValues = sourceFormRef.current?.getValues() ?? {
          type: selectedSourceType,
        };
        const validation = (await sourceFormRef.current?.validate()) ?? {
          isValid: false,
          missingFields: [],
          errors: ["Source form is not mounted"],
        };

        return {
          key: "source.create" as const,
          route: "/sources/new",
          title: t("sources.new.setupAssistant"),
          entityId: sourceId,
          values: formValues,
          schema: sourceFormRef.current?.getSchema() as Record<
            string,
            unknown
          > | null,
          validation,
          metadata: {
            sourceType: selectedSourceType,
            schedule,
            detectors: normalizeDetectors(detectors),
            customDetectorIds: selectedCustomDetectorIds,
            notebookConfig: sourceFormRef.current?.getNotebookContext() ?? null,
            attachedFiles: [
              ...uploadedFiles.map((file) => file.fileName),
              ...pendingFiles.map((file) => file.name),
            ],
          },
        };
      },
      applyAction: async (action: AssistantUiAction) => {
        if (action.type === "patch_fields") {
          const formPatches = action.patches.filter(
            (patch) => !patch.path.startsWith("schedule."),
          );
          const schedulePatches = action.patches.filter((patch) =>
            patch.path.startsWith("schedule."),
          );

          if (formPatches.length > 0) {
            await sourceFormRef.current?.applyPatches(formPatches);
          }

          if (schedulePatches.length > 0) {
            setSchedule((current) =>
              schedulePatches.reduce<ScheduleValue>((nextSchedule, patch) => {
                const path = patch.path.replace(/^schedule\./, "");
                return setValueAtPath(
                  nextSchedule as Record<string, unknown>,
                  path,
                  patch.value,
                ) as ScheduleValue;
              }, current),
            );
          }
          return;
        }

        if (action.type === "notebook_edit") {
          const touched = sourceFormRef.current?.applyNotebookOperations(
            action.operations,
          );
          if (touched && touched.length > 0) {
            toast.success(t("sources.new.notebookUpdated"), {
              description: action.summary ?? touched.join(", "),
            });
          }
          return;
        }

        if (action.type === "set_detectors") {
          const next = action.detectors.map((detector) => ({
            type: detector.type,
            enabled: detector.enabled ?? true,
            config: detector.config ?? {},
          }));
          // Both, on purpose: the selection the page submits AND the defaults
          // the detector card seeds itself from. Setting only the first leaves
          // every switch showing the old answer.
          setDetectors(next);
          setDetectorDefaults(next);
          return;
        }

        if (action.type === "sync_source") {
          await sourceFormRef.current?.applyPatches(
            flattenObjectToPatches(action.values),
          );
          updateSourceId(action.sourceId);
          if (action.schedule) {
            setSchedule((current) => ({
              ...current,
              enabled: action.schedule?.enabled ?? current.enabled,
              cron: action.schedule?.cron ?? current.cron,
              timezone: action.schedule?.timezone ?? current.timezone,
            }));
          }
        }
      },
    };
  }, [
    detectors,
    pendingFiles,
    schedule,
    selectedCustomDetectorIds,
    selectedSourceType,
    showExamples,
    sourceId,
    t,
    uploadedFiles,
  ]);

  useRegisterAssistantBridge(assistantBridge);

  return (
    <div className="container max-w-6xl py-8 space-y-6">
      <div>
        <Button
          variant="outline"
          onClick={handleBack}
          disabled={isSavingConfig || isTestingConfig}
          className="mb-4 rounded-[4px] border-2 border-border"
          data-testid="btn-back"
          data-back-target={backTarget}
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          {backLabel}
        </Button>
        <h1 className="font-serif text-3xl font-black uppercase tracking-[0.08em]">
          {selectedSourceType
            ? t("sources.new.titleForSource", {
                source: getSourceLabel(selectedSourceType),
              })
            : t("sources.new.title")}
        </h1>
      </div>

      {!selectedSourceType ? (
        <SourceTypeSelector onSelect={handleSelectSourceType} />
      ) : showExamples && !formDefaultValues ? (
        <SourceExampleSelector
          selectedSourceType={selectedSourceType}
          examples={examples}
          onSelectExample={handleSelectExample}
          onStartBlank={handleStartBlank}
        />
      ) : (
        <SourceStepperContent
          selectedSourceType={selectedSourceType}
          sourceId={sourceId ?? undefined}
          formDefaultValues={formDefaultValues}
          detectorDefaults={detectorDefaults}
          schedule={schedule}
          isSavingConfig={isSavingConfig}
          isTestingConfig={isTestingConfig}
          sourceFormRef={sourceFormRef}
          onSave={async (data) => {
            const savedId = await persistSource(data);
            if (!savedId) return;
            toast.success(t("sources.saved"));
          }}
          onTestConfig={handleTestConfig}
          onSaveAndRun={handleSaveAndRun}
          onDetectorsChange={setDetectors}
          selectedCustomDetectorIds={selectedCustomDetectorIds}
          onCustomDetectorsChange={setSelectedCustomDetectorIds}
          onScheduleChange={setSchedule}
          uploadedFiles={uploadedFiles}
          pendingFiles={pendingFiles}
          pendingRemovalIds={pendingRemovalIds}
          onPendingFilesChange={setPendingFiles}
          onPendingRemovalIdsChange={setPendingRemovalIds}
        />
      )}

      <TestConnectionDialog
        open={testConnectionDialog.open}
        status={testConnectionDialog.status}
        message={testConnectionDialog.message}
        logs={testConnectionDialog.logs}
        startedAt={testConnectionDialog.startedAt}
        onCancel={cancelConnectionTest}
        onOpenChange={handleTestDialogOpenChange}
      />
    </div>
  );
}

function SourceStepperContent({
  selectedSourceType,
  sourceId,
  formDefaultValues,
  detectorDefaults,
  schedule,
  isSavingConfig,
  isTestingConfig,
  sourceFormRef,
  onSave,
  onTestConfig,
  onSaveAndRun,
  onDetectorsChange,
  selectedCustomDetectorIds,
  onCustomDetectorsChange,
  onScheduleChange,
  uploadedFiles,
  pendingFiles,
  pendingRemovalIds,
  onPendingFilesChange,
  onPendingRemovalIdsChange,
}: {
  selectedSourceType: SourceType;
  sourceId?: string;
  formDefaultValues: Record<string, unknown> | undefined;
  detectorDefaults: DetectorConfigInput[];
  schedule: ScheduleValue;
  isSavingConfig: boolean;
  isTestingConfig: boolean;
  sourceFormRef: RefObject<SourceFormHandle | null>;
  onSave: (data: Record<string, unknown>) => void | Promise<void>;
  onTestConfig: (data: Record<string, unknown>) => void;
  onSaveAndRun: (data: Record<string, unknown>) => void;
  onDetectorsChange: (detectors: DetectorConfigInput[]) => void;
  selectedCustomDetectorIds: string[];
  onCustomDetectorsChange: (ids: string[]) => void;
  onScheduleChange: (schedule: ScheduleValue) => void;
  uploadedFiles: UploadedFileMetadata[];
  pendingFiles: File[];
  pendingRemovalIds: Set<string>;
  onPendingFilesChange: (files: File[]) => void;
  onPendingRemovalIdsChange: (ids: Set<string>) => void;
}) {
  const { t } = useTranslation();
  const configRef = useRef<HTMLDivElement>(null);
  const detectorsRef = useRef<HTMLDivElement>(null);
  const [activeStepId, setActiveStepId] = useState<SourceStepId>("config");
  const [scanSummary, setScanSummary] = useState({
    visibleCount: 0,
    enabledCount: 0,
  });

  // IntersectionObserver: highlight whichever section is in the top half of the viewport.
  // Works correctly regardless of which DOM element is the actual scroll container.
  useEffect(() => {
    const els = [
      { id: "config" as SourceStepId, el: configRef.current },
      { id: "detectors" as SourceStepId, el: detectorsRef.current },
    ].filter(
      (x): x is { id: SourceStepId; el: HTMLDivElement } => x.el !== null,
    );

    const map = new Map<Element, SourceStepId>(
      els.map(({ id, el }) => [el, id]),
    );

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = map.get(entry.target);
            if (id) setActiveStepId(id);
          }
        }
      },
      // Trigger when a section's top edge crosses 40% from top of viewport
      { rootMargin: "0px 0px -60% 0px", threshold: 0 },
    );

    els.forEach(({ el }) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const scrollToSection = (id: SourceStepId) => {
    const el = id === "config" ? configRef.current : detectorsRef.current;
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const scanConfigRef = useRef<SourceScanConfigHandle>(null);
  const hasRequiredFiles =
    selectedSourceType !== "SANDBOX" ||
    uploadedFiles.filter((file) => !pendingRemovalIds.has(file.id)).length +
      pendingFiles.length >
      0;

  const withValidFormData = async (
    handler: (data: Record<string, unknown>) => void | Promise<void>,
  ) => {
    if (!hasRequiredFiles) {
      toast.error(t("sources.uploadedFiles.requiredBeforeContinue"));
      scrollToSection("config");
      return;
    }
    const validation = await sourceFormRef.current?.validate();
    if (!validation?.isValid) {
      console.warn("[SourcesNew] Validation failed", {
        missingFields: validation?.missingFields,
        errors: validation?.errors,
      });
      toast.error(t("sources.new.incompleteSettings"));
      scrollToSection("config");
      return;
    }
    const flushed = await scanConfigRef.current?.flushDetectorChanges();
    if (flushed === false) return;
    await handler(sourceFormRef.current?.getValues() ?? {});
  };

  return (
    <div>
      {/* Mobile sticky horizontal nav */}
      <div className="sticky top-0 z-20 -mx-4 mb-6 border-b-2 border-border bg-background/95 px-4 py-2 backdrop-blur-sm md:hidden">
        <HorizontalStepperNav
          activeStepId={activeStepId}
          configSaved={true}
          onNavigate={scrollToSection}
        />
      </div>

      {/* Desktop: content + right sticky sidebar */}
      <div className="flex gap-8 lg:gap-12">
        {/* Scrollable content */}
        <div className="min-w-0 flex-1 space-y-16 pb-32">
          <section ref={configRef}>
            <SourceForm
              ref={sourceFormRef}
              sourceType={selectedSourceType}
              sourceId={sourceId}
              defaultValues={formDefaultValues}
              onSubmit={() => undefined}
              onTest={onTestConfig}
              mode="create"
              disabled={isSavingConfig || isTestingConfig}
              showActions={false}
              schedule={schedule}
              onScheduleChange={onScheduleChange}
              afterNameContent={
                // SANDBOX only. A CUSTOM source is saved the moment its
                // starting point is chosen, so it is never created from this
                // page and its files upload straight to the server.
                selectedSourceType === "SANDBOX" ? (
                  <Card className="rounded-[6px] border-2 border-border">
                    <CardHeader>
                      <CardTitle className="uppercase tracking-[0.06em]">
                        {t("sources.uploadedFiles.title")}
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <UploadedFiles
                        existingFiles={uploadedFiles}
                        pendingFiles={pendingFiles}
                        pendingRemovalIds={pendingRemovalIds}
                        onPendingFilesChange={onPendingFilesChange}
                        onPendingRemovalIdsChange={onPendingRemovalIdsChange}
                        requireAtLeastOne
                        disabled={isSavingConfig || isTestingConfig}
                      />
                    </CardContent>
                  </Card>
                ) : undefined
              }
            />
          </section>

          <section ref={detectorsRef}>
            <SourceDetectorConfigCard
              visibleCount={scanSummary.visibleCount}
              enabledCount={scanSummary.enabledCount}
              isSaving={isSavingConfig || isTestingConfig}
              onBack={() => scrollToSection("config")}
              onSave={() => undefined}
              onSaveAndScan={() => undefined}
              showActions={false}
            >
              <SourceScanConfig
                ref={scanConfigRef}
                defaultDetectors={detectorDefaults}
                onDetectorsChange={onDetectorsChange}
                onSummaryChange={setScanSummary}
                selectedCustomDetectorIds={selectedCustomDetectorIds}
                onCustomDetectorsChange={onCustomDetectorsChange}
                mode="create"
              />
            </SourceDetectorConfigCard>
          </section>
          <StickyActionToolbar
            onSave={() => void withValidFormData(onSave)}
            onTest={() => void withValidFormData(onTestConfig)}
            onSaveAndRun={() => void withValidFormData(onSaveAndRun)}
            saveLabel={t("common.save")}
            testLabel={t("sources.edit.testSource")}
            saveAndRunLabel={t("sources.edit.saveAndScan")}
            isBusy={isSavingConfig || isTestingConfig}
            disabled={!hasRequiredFiles}
            saveAndRunTestId="btn-save-and-scan"
            className="mt-0"
          />
        </div>

        {/* Right sticky sidebar — desktop only */}
        <aside className="hidden self-start md:sticky md:top-6 md:block md:w-44 lg:w-52">
          <VerticalStepperNav
            activeStepId={activeStepId}
            configSaved={true}
            onNavigate={scrollToSection}
          />
        </aside>
      </div>
    </div>
  );
}
