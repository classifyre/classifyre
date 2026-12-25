"use client";

import { nsPath } from "@/lib/ns-path";
import { scanPath } from "@/lib/scan-path";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { useRouter } from "next/navigation";
import { useRouteId } from "@/lib/use-route-id";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@workspace/ui/components/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card";
import {
  SourceForm,
  type SourceFormHandle,
  type SourceType,
} from "@/components/source-form";
import {
  SourceScanConfig,
  type DetectorConfigInput,
  type SourceScanConfigHandle,
} from "@/components/source-scan-config";
import { SourceDetectorConfigCard } from "@/components/source-detector-config-card";
import {
  CUSTOM_SOURCE_STEP_IDS,
  DEFAULT_SOURCE_STEP_IDS,
  HorizontalStepperNav,
  VerticalStepperNav,
  type SourceStepId,
} from "@/components/source-stepper";
import { StickyActionToolbar } from "@/components/sticky-action-toolbar";
import { DetailBackButton } from "@/components/detail-back-button";
import { TestConnectionDialog } from "@/components/test-connection-dialog";
import { useSourceConnectionTest } from "@/hooks/use-source-connection-test";
import {
  defaultScheduleValue,
  scheduleFieldsFor,
  type ScheduleValue,
} from "@/components/schedule-card";
import { toast } from "sonner";
import {
  api,
  type StartRunnerDto,
} from "@workspace/api-client";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import {
  findActiveScanIds,
  isScanAlreadyRunning,
  stopScans,
} from "@/lib/active-scans";
import { useTranslation } from "@/hooks/use-translation";
import {
  type UploadedFileMetadata,
} from "@/components/uploaded-files";
import { SourceFiles } from "@/components/storage/source-files";
import { deleteSourceFile, listSourceFiles, uploadSourceFile } from "@/lib/source-files-api";
import { AlertTriangle, Eye, Loader2, Play, X } from "lucide-react";
import Link from "next/link";
import { useMe } from "@/hooks/use-me";
import { Button } from "@workspace/ui/components/button";
import {
  PreviewAssetsDialog,
  type PreviewAsset,
} from "@/components/notebook/preview-assets-dialog";
import { PageHeading } from "@/components/page-title";
import { isEngineSourceType } from "@workspace/schemas/engine-sources";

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

/**
 * Editing a source shows everything it is configured with — connection,
 * sampling, detectors, a CUSTOM source's code — so the page is for people
 * who can change sources (`source.manage`) only, like the API: anyone else,
 * visitors of a public workspace included, sees neither the form nor what
 * would be in it.
 */
export default function EditSourcePage() {
  const { t } = useTranslation();
  const me = useMe();
  const sourceId = useRouteId();
  if (!me) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }
  if (!(me.capabilities as string[]).includes("source.manage")) {
    return (
      <div
        className="mx-auto max-w-lg rounded-md border border-dashed p-8 text-center"
        data-testid="source-edit-no-access"
      >
        <p className="font-medium">{t("sources.editNoAccessTitle")}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("sources.editNoAccessDescription")}
        </p>
        <Button asChild variant="outline" size="sm" className="mt-4">
          <Link href={nsPath(`/sources/${sourceId}`)}>
            {t("sources.editNoAccessBack")}
          </Link>
        </Button>
      </div>
    );
  }
  return <EditSourceForm />;
}

function EditSourceForm() {
  const router = useRouter();
  const { t } = useTranslation();
  const sourceId = useRouteId();
  const sourceFormRef = useRef<SourceFormHandle | null>(null);
  const lastSaveError = useRef<string | null>(null);
  const [source, setSource] = useState<{
    id: string;
    name: string;
    description: string;
    type: SourceType;
    config?: Record<string, unknown>;
  } | null>(null);
  const [detectors, setDetectors] = useState<DetectorConfigInput[]>([]);
  const [selectedCustomDetectorIds, setSelectedCustomDetectorIds] = useState<
    string[]
  >([]);
  const [schedule, setSchedule] = useState<ScheduleValue>(
    defaultScheduleValue(),
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [isStoppingAndRestarting, setIsStoppingAndRestarting] = useState(false);
  const [runningScanConflict, setRunningScanConflict] = useState<{
    data: Record<string, unknown>;
    activeIds: string[];
  } | null>(null);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileMetadata[]>(
    [],
  );
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [pendingRemovalIds, setPendingRemovalIds] = useState<Set<string>>(
    new Set(),
  );
  const {
    isTesting: isTestingConfig,
    dialog: testConnectionDialog,
    runTest: runConnectionTest,
    cancelTest: cancelConnectionTest,
    handleOpenChange: handleTestDialogOpenChange,
  } = useSourceConnectionTest();

  useEffect(() => {
    const fetchSource = async () => {
      try {
        setIsLoading(true);
        const data = await api.sources.sourcesControllerGetSource({
          id: sourceId,
          // The editor is the one caller that genuinely needs the cells
          // inlined. Everyone else gets `{ revision, cellCount }` — the whole
          // connector program is many kilobytes and most reads discard it.
          include: "notebook",
        });
        if (!data) {
          throw new Error("Source not found");
        }
        setSource({
          id: data.id || sourceId,
          name: data.name || "",
          description: data.description ?? "",
          type: (data.type as SourceType) || "CUSTOM",
          config: data.config as Record<string, unknown> | undefined,
        });
        // Both file-capable types, not just SANDBOX. A CUSTOM source's files
        // are what `ctx.files` reads, and skipping this left the page showing
        // an empty uploader over files the connector could already see — and
        // told the assistant the source had nothing attached.
        if (data.type === "SANDBOX" || data.type === "CUSTOM") {
          setUploadedFiles(await listSourceFiles(sourceId));
        }
        if (data.scheduleEnabled) {
          setSchedule({
            enabled: true,
            preset: "custom",
            cron:
              typeof data.scheduleCron === "string" ? data.scheduleCron : "",
            timezone:
              typeof data.scheduleTimezone === "string"
                ? data.scheduleTimezone
                : "UTC",
          });
        }
      } catch (error) {
        console.error("Failed to fetch source:", error);
        toast.error(
          error instanceof Error
            ? `Failed to load source: ${error.message}`
            : "Failed to load source",
        );
        router.push(nsPath("/sources"));
      } finally {
        setIsLoading(false);
      }
    };

    if (sourceId) {
      fetchSource();
    }
  }, [sourceId, router]);

  const formDefaults = useMemo(() => {
    const {
      detectors: _detectors,
      custom_detectors: _customDetectors,
      ...configFields
    } = (source?.config || {}) as Record<string, unknown>;
    return {
      ...configFields,
      name: source?.name || "",
      description: source?.description || "",
    };
  }, [source?.config, source?.name, source?.description]);

  const configuredDetectors = useMemo(() => {
    const configDetectors = (source?.config as { detectors?: unknown })
      ?.detectors;
    if (!Array.isArray(configDetectors)) {
      return [] as DetectorConfigInput[];
    }
    return configDetectors.map((detector) => ({
      type: String((detector as { type?: unknown }).type ?? ""),
      enabled: Boolean((detector as { enabled?: unknown }).enabled ?? true),
      config: (detector as { config?: Record<string, unknown> }).config ?? {},
    }));
  }, [source?.config]);

  // What the detector card seeds its switches from. It starts as whatever the
  // source was saved with, but the assistant can replace it -- which is why it
  // is state here rather than the memo it is derived from.
  const [defaultDetectors, setDetectorDefaults] = useState<
    DetectorConfigInput[]
  >([]);

  useEffect(() => {
    setDetectors(configuredDetectors);
    setDetectorDefaults(configuredDetectors);
  }, [configuredDetectors]);

  useEffect(() => {
    const configured = (source?.config as { custom_detectors?: unknown })
      ?.custom_detectors;
    if (!Array.isArray(configured)) {
      setSelectedCustomDetectorIds([]);
      return;
    }
    setSelectedCustomDetectorIds(
      configured
        .map((entry) => String(entry).trim())
        .filter((entry) => entry.length > 0),
    );
  }, [source?.config]);

  const persistUploadedFiles = async () => {
    if (source?.type !== "SANDBOX") return true;
    const retained = uploadedFiles.filter(
      (file) => !pendingRemovalIds.has(file.id),
    );
    const uploadResults = await Promise.allSettled(
      pendingFiles.map((file) => uploadSourceFile(sourceId, file)),
    );
    const additions = uploadResults
      .filter(
        (result): result is PromiseFulfilledResult<UploadedFileMetadata> =>
          result.status === "fulfilled",
      )
      .map((result) => result.value);
    if (retained.length + additions.length === 0) {
      toast.error(t("sources.uploadedFiles.keepOne"));
      return false;
    }

    const removalIds = [...pendingRemovalIds];
    const deletionResults = await Promise.allSettled(
      removalIds.map((fileId) => deleteSourceFile(sourceId, fileId)),
    );
    const failedDeletionIds = new Set(
      removalIds.filter(
        (_, index) => deletionResults[index]?.status === "rejected",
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
      pendingFiles.filter(
        (_, index) => uploadResults[index]?.status === "rejected",
      ),
    );
    setPendingRemovalIds(failedDeletionIds);

    const uploadFailures = uploadResults.filter(
      (result) => result.status === "rejected",
    ).length;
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

  const persistSource = async (data: Record<string, unknown>) => {
    if (!source) return;

    try {
      setIsSavingConfig(true);

      if (
        source.type === "SANDBOX" &&
        uploadedFiles.filter((file) => !pendingRemovalIds.has(file.id)).length +
          pendingFiles.length ===
          0
      ) {
        toast.error(t("sources.uploadedFiles.keepOne"));
        return false;
      }

      const {
        name,
        description,
        type: _type,
        detectors: _detectors,
        ...configFields
      } = data;
      const detectorPayload = normalizeDetectors(detectors);
      const config = {
        type: source.type,
        ...configFields,
        ...(selectedCustomDetectorIds.length > 0
          ? { custom_detectors: selectedCustomDetectorIds }
          : {}),
        ...(detectorPayload.length > 0 ? { detectors: detectorPayload } : {}),
      };

      const scheduleFields = isEngineSourceType(source.type)
        ? {}
        : scheduleFieldsFor(schedule);

      const updated = await api.sources.sourcesControllerUpdateSource({
        id: sourceId,
        updateSourceDto: {
          name: name ? String(name) : undefined,
          description:
            typeof description === "string" ? description : undefined,
          config,
          ...scheduleFields,
        },
      });

      if (!(await persistUploadedFiles())) return false;

      if (updated) {
        setSource({
          id: updated.id || sourceId,
          name: updated.name || source.name,
          description: updated.description ?? "",
          type: (updated.type as SourceType) || source.type,
          config: updated.config as Record<string, unknown> | undefined,
        });
      }

      lastSaveError.current = null;
      return true;
    } catch (error) {
      console.error("Failed to update source:", error);
      const message = await extractApiErrorMessage(
        error,
        "Failed to update source",
      );
      lastSaveError.current = message;
      toast.error(message);
      return false;
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleTestConfig = async (data: Record<string, unknown>) => {
    if (!source) return;
    await runConnectionTest(
      async () => {
        const didPersist = await persistSource(data);
        return didPersist ? sourceId : null;
      },
      {
        getSaveFailureMessage: () =>
          lastSaveError.current ?? t("sources.new.connectionFailed"),
      },
    );
  };

  const startNewScan = async (sourceName: string) => {
    const startRunnerDto: StartRunnerDto = { triggerType: "MANUAL" };
    const runner = await api.runners.cliRunnerControllerStartRunner({
      sourceId,
      startRunnerDto,
    });
    toast.success(t("sources.updated", { name: sourceName }));
    if (runner?.id) {
      router.push(nsPath(scanPath(runner.sourceId, runner.id)));
    } else {
      router.push(nsPath(`/sources/${sourceId}?tab=scans`));
    }
  };

  const handleSaveAndRun = async (data: Record<string, unknown>) => {
    if (!source) return;

    try {
      // Check for an active scan before saving & starting, because the API
      // refuses parallel runs for the same source with 409.
      const activeIds = await findActiveScanIds(sourceId).catch(() => []);
      if (activeIds.length > 0) {
        setRunningScanConflict({ data, activeIds });
        return;
      }

      const didPersist = await persistSource(data);
      if (!didPersist) return;

      await startNewScan(source.name);
    } catch (error) {
      if (isScanAlreadyRunning(error)) {
        const activeIds = await findActiveScanIds(sourceId).catch(() => []);
        setRunningScanConflict({ data, activeIds });
        return;
      }
      console.error("Failed to save and run source:", error);
      toast.error(
        await extractApiErrorMessage(error, "Failed to update source"),
      );
    }
  };

  const handleSaveOnlyFromConflict = async () => {
    if (!source || !runningScanConflict) return;
    const { data } = runningScanConflict;
    setRunningScanConflict(null);
    const didPersist = await persistSource(data);
    if (!didPersist) return;
    toast.success(t("sources.updated", { name: source.name }));
  };

  const handleStopAndSaveAndRun = async () => {
    if (!source || !runningScanConflict) return;
    const { data, activeIds } = runningScanConflict;
    setIsStoppingAndRestarting(true);
    try {
      const idsToStop =
        activeIds.length > 0
          ? activeIds
          : await findActiveScanIds(sourceId).catch(() => []);
      if (idsToStop.length > 0) {
        await stopScans(idsToStop);
      }

      const didPersist = await persistSource(data);
      if (!didPersist) return;

      setRunningScanConflict(null);
      await startNewScan(source.name);
    } catch (error) {
      console.error("Failed to stop scan and restart:", error);
      toast.error(
        await extractApiErrorMessage(error, t("scans.failedToStop")),
      );
    } finally {
      setIsStoppingAndRestarting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <DetailBackButton fallbackHref="/sources" />
          <div>
            <PageHeading>
              {t("sources.editSource")}
            </PageHeading>
            <p className="text-muted-foreground">{t("sources.edit.loading")}</p>
          </div>
        </div>
      </div>
    );
  }

  if (!source) {
    return null;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <DetailBackButton fallbackHref="/sources" />
        <div>
          <PageHeading>
            {t("sources.editSource")}
          </PageHeading>
          <p className="text-muted-foreground">
            {t("sources.edit.configure", { name: source.name })}
          </p>
        </div>
      </div>

      <SourceEditStepperContent
        sourceType={source.type}
        sourceId={sourceId}
        sourceFormRef={sourceFormRef}
        formDefaults={formDefaults}
        defaultDetectors={defaultDetectors}
        schedule={schedule}
        isSavingConfig={isSavingConfig || isStoppingAndRestarting}
        isTestingConfig={isTestingConfig}
        onSave={async (data) => {
          setRunningScanConflict(null);
          const didPersist = await persistSource(data);
          if (!didPersist) return;
          toast.success(t("sources.updated", { name: source.name }));
        }}
        onSilentSave={(data) => persistSource(data)}
        onTestConfig={(data) => {
          setRunningScanConflict(null);
          void handleTestConfig(data);
        }}
        onSaveAndRun={handleSaveAndRun}
        toolbarNotice={
          runningScanConflict ? (
            <Alert
              data-testid="running-scan-conflict-alert"
              className="mb-3 border-amber-500/60 bg-amber-50/70 text-foreground dark:border-amber-500/40 dark:bg-amber-950/30"
            >
              <AlertTriangle className="text-amber-600 dark:text-amber-400" />
              <div className="col-start-2 flex items-start justify-between gap-2">
                <AlertTitle>
                  {t("sources.edit.runningScanConflictTitle")}
                </AlertTitle>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="-mr-2 -mt-1 size-6 shrink-0"
                  disabled={isSavingConfig || isStoppingAndRestarting}
                  onClick={() => setRunningScanConflict(null)}
                  aria-label={t("common.close")}
                >
                  <X className="size-3.5" />
                </Button>
              </div>
              <AlertDescription className="space-y-3">
                <p>{t("sources.edit.runningScanConflictDescription")}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isSavingConfig || isStoppingAndRestarting}
                    onClick={() => void handleSaveOnlyFromConflict()}
                    data-testid="btn-conflict-save-only"
                  >
                    {t("common.save")}
                  </Button>
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    disabled={isSavingConfig || isStoppingAndRestarting}
                    onClick={() => void handleStopAndSaveAndRun()}
                    data-testid="btn-conflict-stop-and-run"
                  >
                    {isStoppingAndRestarting ? (
                      <>
                        <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                        {t("sources.edit.stoppingAndRestarting")}
                      </>
                    ) : (
                      t("sources.edit.stopAndSaveAndScan")
                    )}
                  </Button>
                </div>
              </AlertDescription>
            </Alert>
          ) : null
        }
        onDetectorsChange={setDetectors}
        selectedCustomDetectorIds={selectedCustomDetectorIds}
        onCustomDetectorsChange={setSelectedCustomDetectorIds}
        onScheduleChange={setSchedule}
        uploadedFiles={uploadedFiles}
        pendingFiles={pendingFiles}
        pendingRemovalIds={pendingRemovalIds}
        onPendingFilesChange={setPendingFiles}
        onPendingRemovalIdsChange={setPendingRemovalIds}
        onUploadedFilesChange={setUploadedFiles}
      />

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

function SourceEditStepperContent({
  sourceType,
  sourceId,
  sourceFormRef,
  formDefaults,
  defaultDetectors,
  schedule,
  isSavingConfig,
  isTestingConfig,
  onSave,
  /** Persist without the success toast — runs save first, but the author asked
   * for a run, not a save, and a "saved" toast on every cell run is noise. */
  onSilentSave,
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
  onUploadedFilesChange,
  toolbarNotice,
}: {
  sourceType: SourceType;
  sourceId: string;
  sourceFormRef: RefObject<SourceFormHandle | null>;
  formDefaults: Record<string, unknown>;
  defaultDetectors: DetectorConfigInput[];
  schedule: ScheduleValue;
  isSavingConfig: boolean;
  isTestingConfig: boolean;
  onSave: (data: Record<string, unknown>) => void | Promise<void>;
  onSilentSave: (data: Record<string, unknown>) => Promise<boolean | undefined>;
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
  onUploadedFilesChange: (files: UploadedFileMetadata[]) => void;
  toolbarNotice?: ReactNode;
}) {
  const { t } = useTranslation();
  const isCustom = sourceType === "CUSTOM";
  const configRef = useRef<HTMLDivElement>(null);
  const detectorsRef = useRef<HTMLDivElement>(null);
  // A CUSTOM source registers one anchor per section of its config, so the
  // stepper walks the page the way it actually reads instead of calling four
  // screens of scrolling "Source details".
  const customSectionsRef = useRef(new Map<SourceStepId, HTMLElement>());
  const [activeStepId, setActiveStepId] = useState<SourceStepId>("config");
  const [notebookBusy, setNotebookBusy] = useState(false);
  // The last extract() sample, shown in a dialog rather than inline: the
  // toolbar that starts a preview sits at the bottom of a long page, and a
  // result rendered under the notebook scrolled past unseen.
  const [previewAssets, setPreviewAssets] = useState<PreviewAsset[] | null>(
    null,
  );
  const [previewOpen, setPreviewOpen] = useState(false);
  const [scanSummary, setScanSummary] = useState({
    visibleCount: 0,
    enabledCount: 0,
  });
  const stepIds = isCustom ? CUSTOM_SOURCE_STEP_IDS : DEFAULT_SOURCE_STEP_IDS;

  const sectionElement = (id: SourceStepId): HTMLElement | null => {
    if (id === "config") return configRef.current;
    if (id === "detectors") return detectorsRef.current;
    return customSectionsRef.current.get(id) ?? null;
  };

  // IntersectionObserver: highlight whichever section is in the top half of the viewport.
  // Works correctly regardless of which DOM element is the actual scroll container.
  useEffect(() => {
    const els = stepIds
      .map((id) => ({ id, el: sectionElement(id) }))
      .filter((x): x is { id: SourceStepId; el: HTMLElement } => x.el !== null);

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepIds.join(",")]);

  const scrollToSection = (id: SourceStepId) => {
    sectionElement(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const scanConfigRef = useRef<SourceScanConfigHandle>(null);
  // It runs code and is never scanned: a connection, and nothing after it.
  const isEngine = isEngineSourceType(sourceType);
  const hasRequiredFiles =
    sourceType !== "SANDBOX" ||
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
      const errorMsg = validation?.errors?.length
        ? `${t("sources.new.incompleteSettings")}: ${validation.errors.slice(0, 3).join(", ")}`
        : t("sources.new.incompleteSettings");
      toast.error(errorMsg);
      scrollToSection("config");
      return;
    }
    const flushed = await scanConfigRef.current?.flushDetectorChanges();
    if (flushed === false) return;
    await handler(sourceFormRef.current?.getValues() ?? {});
  };

  /**
   * Save the source, then execute the notebook.
   *
   * Every way of running goes through here — the toolbar's Run all and Preview,
   * and a cell's own play button — because an execution names a stored revision
   * of a stored source. Running before saving would execute the previous
   * version, which is worse than refusing. The save is silent on purpose: the
   * author asked for a run, not a save, and a "saved" toast on every cell run
   * is how the toolbar trained everyone to ignore toasts.
   */
  const saveThenRun = (
    mode: "cell" | "all" | "test_connection" | "preview_extract",
    targetCellId?: string,
    scope?: "connector" | "augmentation",
  ) =>
    withValidFormData(async (data) => {
      const didPersist = await onSilentSave(data);
      if (!didPersist) return;
      const result = await sourceFormRef.current?.runNotebook(
        mode,
        targetCellId,
        scope,
      );
      if (mode === "preview_extract" && result) {
        if (result.status === "SUCCESS" && Array.isArray(result.outputs?.assets)) {
          setPreviewAssets(result.outputs.assets as PreviewAsset[]);
          setPreviewOpen(true);
        } else if (result.error) {
          toast.error(
            `${result.error.type ?? "Error"}: ${result.error.message ?? t("notebook.failed")}`,
          );
        }
      }
    });

  return (
    <div>
      {/* Mobile sticky horizontal nav */}
      {!isEngine && (
        <div className="sticky top-0 z-20 -mx-4 mb-6 border-b-2 border-border bg-background/95 px-4 py-2 backdrop-blur-sm md:hidden">
          <HorizontalStepperNav
            activeStepId={activeStepId}
            configSaved={true}
            onNavigate={scrollToSection}
            stepIds={stepIds}
          />
        </div>
      )}

      {/* Desktop: content + right sticky sidebar */}
      <div className="flex gap-8 lg:gap-12">
        {/* Scrollable content */}
        <div className="min-w-0 flex-1 space-y-16 pb-32">
          <section ref={configRef}>
            <Card className="rounded-[6px] border-2 border-border">
              <CardHeader>
                <CardTitle className="uppercase tracking-[0.06em]">
                  {t("sources.edit.configuration")}
                </CardTitle>
                <CardDescription>
                  {t("sources.edit.updateSettings")}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <SourceForm
                  ref={sourceFormRef}
                  sourceType={sourceType}
                  sourceId={sourceId}
                  defaultValues={formDefaults}
                  onSubmit={() => undefined}
                  onTest={onTestConfig}
                  mode="edit"
                  disabled={isSavingConfig || isTestingConfig}
                  showActions={false}
                  schedule={isEngine ? undefined : schedule}
                  onScheduleChange={onScheduleChange}
                  files={uploadedFiles}
                  onFilesChange={onUploadedFilesChange}
                  onNotebookBusyChange={setNotebookBusy}
                  onRunCell={(cellId) => void saveThenRun("cell", cellId)}
                  onAugmentationRunCell={(cellId) =>
                    void saveThenRun("cell", cellId, "augmentation")
                  }
                  customSectionRef={(id, element) => {
                    if (element) customSectionsRef.current.set(id, element);
                    else customSectionsRef.current.delete(id);
                  }}
                  afterNameContent={
                    sourceType === "SANDBOX" ? (
                      // SANDBOX keeps its own card: its files are the source,
                      // not one input among several.
                      <Card className="rounded-[6px] border-2 border-border">
                        <CardHeader>
                          <CardTitle className="uppercase tracking-[0.06em]">
                            {t("sources.uploadedFiles.title")}
                          </CardTitle>
                        </CardHeader>
                        <CardContent>
                          <SourceFiles
                            existingFiles={uploadedFiles}
                            sourceId={sourceId}
                            onFilesChange={onUploadedFilesChange}
                            requireAtLeastOne
                            disabled={isSavingConfig || isTestingConfig}
                          />
                        </CardContent>
                      </Card>
                    ) : undefined
                  }
                />
              </CardContent>
            </Card>
          </section>

          {!isEngine && <section ref={detectorsRef}>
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
                defaultDetectors={defaultDetectors}
                onDetectorsChange={onDetectorsChange}
                onSummaryChange={setScanSummary}
                selectedCustomDetectorIds={selectedCustomDetectorIds}
                onCustomDetectorsChange={onCustomDetectorsChange}
                mode="edit"
              />
            </SourceDetectorConfigCard>
          </section>}
          <StickyActionToolbar
            notice={toolbarNotice}
            onSave={
              isEngine ? undefined : () => void withValidFormData(onSave)
            }
            onTest={() => void withValidFormData(onTestConfig)}
            onSaveAndRun={() =>
              void withValidFormData(isEngine ? onSave : onSaveAndRun)
            }
            saveLabel={t("common.save")}
            testLabel={t("sources.edit.testSource")}
            saveAndRunLabel={
              isEngine ? t("common.save") : t("sources.edit.saveAndScan")
            }
            saveAndRunTestId={isEngine ? "btn-save-source" : undefined}
            isBusy={isSavingConfig || isTestingConfig}
            disabled={!hasRequiredFiles}
            className="mt-0"
            extraActions={
              // CUSTOM only: Run all replays every cell; Preview assets replays
              // extract() over a bounded sample and shows it as a dialog.
              // Augmentation has no toolbar action — it runs as part of a scan,
              // and a sample run over random assets answered nothing its author
              // could act on.
              isCustom ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void saveThenRun("all")}
                    disabled={isSavingConfig || isTestingConfig || notebookBusy}
                    data-testid="notebook-run-all"
                  >
                    <Play className="mr-2 h-4 w-4" />
                    {t("notebook.runAll")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void saveThenRun("preview_extract")}
                    disabled={isSavingConfig || isTestingConfig || notebookBusy}
                    data-testid="notebook-preview"
                  >
                    <Eye className="mr-2 h-4 w-4" />
                    {t("notebook.previewExtract")}
                  </Button>
                </>
              ) : null
            }
          />
          {isCustom && previewAssets && (
            <PreviewAssetsDialog
              open={previewOpen}
              assets={previewAssets}
              onOpenChange={setPreviewOpen}
            />
          )}
        </div>

        {/* Right sticky sidebar — desktop only */}
        {!isEngine && (
          <aside className="hidden self-start md:sticky md:top-6 md:block md:w-44 lg:w-52">
            <VerticalStepperNav
              activeStepId={activeStepId}
              configSaved={true}
              onNavigate={scrollToSection}
              stepIds={stepIds}
            />
          </aside>
        )}
      </div>
    </div>
  );
}
