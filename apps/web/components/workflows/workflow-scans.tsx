"use client";

import * as React from "react";
import Link from "next/link";
import { Loader2, Lock, Play } from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type WorkflowDetailDto,
  type WorkflowScanSettingsDto,
} from "@workspace/api-client";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  Input,
  Label,
  Skeleton,
} from "@workspace/ui/components";
import { useDetectorLabel } from "@/components/finding-summary-badges";
import { LoadFailed } from "@/components/load-failed";
import { ScansView } from "@/components/scans-view";
import {
  SourceScanConfig,
  type DetectorConfigInput,
  type SourceScanConfigHandle,
} from "@/components/source-scan-config";
import { useTranslation } from "@/hooks/use-translation";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { useNsPath } from "@/lib/ns-path";
import { workflowScanPath } from "@/lib/scan-path";

const DEFAULT_ROWS = 200;

/** Between these the API takes a number of rows. */
const MIN_ROWS = 10;
const MAX_ROWS = 10_000;

/**
 * How the tables a workflow builds are scanned: with which detectors, how many
 * rows, and again without running the workflow. Below, the scans so far.
 */
export function WorkflowScans({
  workflow,
  disabled,
}: {
  workflow: WorkflowDetailDto;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const [scan, setScan] = React.useState<WorkflowScanSettingsDto | null>(null);
  const [failed, setFailed] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);
  const [starting, setStarting] = React.useState(false);
  const [scans, setScans] = React.useState(0);

  React.useEffect(() => {
    let alive = true;
    setFailed(null);
    api.workflows
      .workflowsControllerScanSettings({ id: workflow.id })
      .then((next) => alive && setScan(next))
      .catch(async (error: unknown) => {
        const message = await extractApiErrorMessage(
          error,
          t("workflows.loadFailed"),
        );
        if (alive) setFailed(message);
      });
    return () => {
      alive = false;
    };
  }, [workflow.id, attempt, t]);

  const start = async () => {
    setStarting(true);
    try {
      await api.workflows.workflowsControllerScanResults({ id: workflow.id });
      toast.success(t("workflows.scans.started"));
      setScans((count) => count + 1);
    } catch (error) {
      toast.error(
        await extractApiErrorMessage(error, t("workflows.scans.startFailed")),
      );
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="workflow-scans">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-[80ch] text-sm text-muted-foreground">
            {t("workflows.scans.description")}{" "}
            {workflow.publishedAt && (
              <Link
                href={href(`/sources/${workflow.sourceId}?tab=findings`)}
                className="text-foreground underline underline-offset-4"
                data-testid="workflow-results-link"
              >
                {t("workflows.scans.results")}
              </Link>
            )}
          </p>
          {!disabled && (
            <Button
              size="sm"
              disabled={starting || !workflow.publishedAt}
              title={
                workflow.publishedAt ? undefined : t("workflows.scans.nothing")
              }
              onClick={() => void start()}
              data-testid="workflow-scan-now"
            >
              {starting ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Play className="size-4" aria-hidden />
              )}
              {t("workflows.scans.run")}
            </Button>
          )}
        </CardContent>
      </Card>

      {failed ? (
        <LoadFailed
          message={failed}
          onRetry={() => setAttempt((count) => count + 1)}
        />
      ) : scan ? (
        <ScanSettings
          workflowId={workflow.id}
          scan={scan}
          disabled={disabled}
          onSaved={setScan}
        />
      ) : (
        <Skeleton className="h-40 w-full" />
      )}

      <React.Suspense>
        <ScansView
          key={scans}
          sourceId={workflow.sourceId}
          scanHref={(one) => workflowScanPath(workflow.id, one.id)}
        />
      </React.Suspense>
    </div>
  );
}

function ScanSettings({
  workflowId,
  scan,
  disabled,
  onSaved,
}: {
  workflowId: string;
  scan: WorkflowScanSettingsDto;
  disabled: boolean;
  onSaved: (scan: WorkflowScanSettingsDto) => void;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const nameOf = useDetectorLabel();
  const editor = React.useRef<SourceScanConfigHandle>(null);
  const [choosing, setChoosing] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const saved = scan.detectors as unknown as DetectorConfigInput[];
  // Refs: the editor hands its last edit over just before it is saved.
  const detectors = React.useRef(saved);
  const custom = React.useRef(scan.customDetectors);
  const [selected, setSelected] = React.useState(scan.customDetectors);
  const [everyRow, setEveryRow] = React.useState(scan.rows === null);
  const [rows, setRows] = React.useState(String(scan.rows ?? DEFAULT_ROWS));

  const count = Number(rows);
  const rowsFit =
    everyRow ||
    (Number.isInteger(count) && count >= MIN_ROWS && count <= MAX_ROWS);
  const rowsChanged = (everyRow ? null : count) !== scan.rows;
  // Those of the storage come first, and count for one that both name.
  const storage = scan.storage ?? null;
  const fromStorage = storage
    ? [
        ...storage.detectors.map((type) => nameOf(type)),
        ...(storage.customDetectors
          ? [t("workflows.scans.custom", { count: storage.customDetectors })]
          : []),
      ]
    : [];
  const active = [
    ...saved
      .filter(
        (one) =>
          one.enabled && !storage?.detectors.includes(one.type.toUpperCase()),
      )
      .map((one) => nameOf(one.type)),
    ...(scan.customDetectors.length
      ? [t("workflows.scans.custom", { count: scan.customDetectors.length })]
      : []),
  ];

  const onDetectorsChange = React.useCallback((next: DetectorConfigInput[]) => {
    detectors.current = next;
  }, []);
  const onCustomDetectorsChange = React.useCallback((next: string[]) => {
    custom.current = next;
    setSelected(next);
  }, []);

  const save = async () => {
    if (editor.current && !(await editor.current.flushDetectorChanges()))
      return;
    setSaving(true);
    try {
      const next = await api.workflows.workflowsControllerSaveScanSettings({
        id: workflowId,
        workflowScanDto: {
          detectors: detectors.current
            .filter(({ type }) => type && type.toUpperCase() !== "CUSTOM")
            .map(({ type, enabled, config }) => ({
              type,
              enabled,
              ...(config && Object.keys(config).length ? { config } : {}),
            })),
          customDetectors: custom.current,
          rows: everyRow ? null : count,
        },
      });
      detectors.current = next.detectors as unknown as DetectorConfigInput[];
      onSaved(next);
      setChoosing(false);
      toast.success(t("workflows.scans.saved"));
    } catch (error) {
      toast.error(
        await extractApiErrorMessage(error, t("workflows.scans.saveFailed")),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card data-testid="workflow-scan-settings">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">
          {t("workflows.scans.settings")}
        </CardTitle>
        <p className="max-w-[80ch] text-sm text-muted-foreground">
          {t("workflows.scans.settingsHint")}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {storage && fromStorage.length > 0 && (
          <div className="space-y-2" data-testid="workflow-storage-detectors">
            <div className="flex flex-wrap items-center gap-2">
              {fromStorage.map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center gap-1 rounded-[4px] border bg-muted px-2 py-0.5 text-xs"
                >
                  <Lock className="size-3" aria-hidden />
                  {name}
                </span>
              ))}
            </div>
            <p className="max-w-[80ch] text-sm text-muted-foreground">
              {t("workflows.scans.fromStorage")}{" "}
              <Link
                href={href(`/sources/${storage.sourceId}`)}
                className="text-foreground underline underline-offset-4"
              >
                {storage.sourceName}
              </Link>
            </p>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {active.map((name) => (
            <span
              key={name}
              className="rounded-[4px] border px-2 py-0.5 text-xs"
              data-testid="workflow-active-detector"
            >
              {name}
            </span>
          ))}
          {!disabled && !choosing && (
            <Button
              size="sm"
              variant="outline"
              className="rounded-[4px] border-2"
              onClick={() => setChoosing(true)}
              data-testid="workflow-choose-detectors"
            >
              {t("workflows.scans.choose")}
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Label htmlFor="workflow-scan-rows">
            {t("workflows.scans.rows")}
          </Label>
          <Input
            id="workflow-scan-rows"
            type="number"
            min={MIN_ROWS}
            max={MAX_ROWS}
            value={everyRow ? "" : rows}
            disabled={disabled || everyRow}
            aria-invalid={!rowsFit}
            className="h-9 w-28 rounded-[4px] border-2 border-border"
            onChange={(event) => setRows(event.target.value)}
          />
          <Label className="flex items-center gap-2 font-normal">
            <Checkbox
              checked={everyRow}
              disabled={disabled}
              onCheckedChange={(checked) => setEveryRow(checked === true)}
              data-testid="workflow-scan-every-row"
            />
            {t("workflows.scans.everyRow")}
          </Label>
          {!rowsFit && (
            <span className="text-sm text-destructive">
              {t("workflows.scans.rowsRange")}
            </span>
          )}
        </div>
        {everyRow && (
          <p className="text-sm text-muted-foreground">
            {t("workflows.scans.everyRowHint")}
          </p>
        )}

        {choosing && (
          <SourceScanConfig
            ref={editor}
            defaultDetectors={saved}
            onDetectorsChange={onDetectorsChange}
            selectedCustomDetectorIds={selected}
            onCustomDetectorsChange={onCustomDetectorsChange}
            mode="edit"
          />
        )}

        {!disabled && (choosing || rowsChanged) && (
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={saving || !rowsFit}
              onClick={() => void save()}
              data-testid="workflow-save-scan"
            >
              {t("common.save")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="rounded-[4px] border-2"
              disabled={saving}
              onClick={() => {
                detectors.current = saved;
                custom.current = scan.customDetectors;
                setSelected(scan.customDetectors);
                setEveryRow(scan.rows === null);
                setRows(String(scan.rows ?? DEFAULT_ROWS));
                setChoosing(false);
              }}
            >
              {t("common.cancel")}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
