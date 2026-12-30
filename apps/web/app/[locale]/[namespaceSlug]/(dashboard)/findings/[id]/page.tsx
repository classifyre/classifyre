"use client";

import { useNsPath } from "@/lib/ns-path";
import { scanPath } from "@/lib/scan-path";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRouteId } from "@/lib/use-route-id";
import {
  formatDate,
  formatRelative,
  formatDateUTC,
  formatShortUTC,
} from "@/lib/date";
import { toast } from "sonner";
import {
  Activity,
  BrainCircuit,
  Clock,
  Layers,
  PanelRightClose,
  PanelRightOpen,
  ShieldAlert,
} from "lucide-react";
import { api, type FindingResponseDto } from "@workspace/api-client";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card";
import { EmptyState } from "@workspace/ui/components/empty-state";
import {
  FindingDetailDrawer,
  type FindingDrawerSaveData,
  type FindingDrawerSeverity,
  type FindingDrawerStatus,
} from "@workspace/ui/components/finding-detail-drawer";
import { Progress } from "@workspace/ui/components/progress";
import { Separator } from "@workspace/ui/components/separator";
import { SeverityBadge } from "@workspace/ui/components/severity-badge";
import { Spinner } from "@workspace/ui/components/spinner";
import { StatusBadge } from "@workspace/ui/components/status-badge";
import { SourceIcon } from "@workspace/ui/components/source-icon";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import { cn } from "@workspace/ui/lib/utils";
import { FINDING_SEVERITY_COLOR_BY_LEVEL } from "@workspace/ui/lib/finding-severity";
import { DetailBackButton } from "@/components/detail-back-button";
import { useEntityDocumentTitle } from "@/components/document-title-updater";
import { MatchedContentBlock } from "@/components/matched-content-block";
import { WhereElseFound } from "@/components/where-else-found";
import { SimilarFindingsCard } from "@/components/similar-findings-card";
import { FindingExtractionCard } from "@/components/finding-extraction-card";
import { FindingMetadataCard } from "@/components/finding-metadata-card";
import { FindingMeaningCard } from "@/components/glossary/meaning-card";
import { useTranslation } from "@/hooks/use-translation";
import { ChangedBy } from "@/components/audit-history";
import { PageHeading } from "@/components/page-title";

type FindingHistoryEntry = NonNullable<FindingResponseDto["history"]>[number];
type DetectorType = FindingResponseDto["detectorType"];
type HistoryEventType = FindingHistoryEntry["eventType"];
type EvidenceReason = {
  code: string;
  label: string;
  impact: "up" | "down" | "neutral";
};
type RankedFindingDetail = FindingResponseDto & {
  evidenceAnalysis?: {
    importanceScore: number;
    qualityScore: number;
    semanticOutlier: number;
    similarCount: number;
    reasons: EvidenceReason[];
    signals: Record<string, number>;
  } | null;
};

const detectorLabels: Partial<Record<DetectorType, string>> = {
  SECRETS: "Secrets",
  PII: "PII",
  YARA: "YARA",
  BROKEN_LINKS: "Broken Links",
};

const historyEventLabels: Partial<Record<HistoryEventType, string>> = {
  DETECTED: "Detected",
  RE_DETECTED: "Re-detected",
  RESOLVED: "Resolved",
  STATUS_CHANGED: "Status changed",
  SEVERITY_CHANGED: "Priority changed",
  RE_OPENED: "Re-opened",
};

function formatEnumLabel(value: string) {
  return value
    .toLowerCase()
    .split("_")
    .map((chunk) => chunk.charAt(0).toUpperCase() + chunk.slice(1))
    .join(" ");
}

function toSeverityBadgeValue(severity?: string | null) {
  switch ((severity || "").toUpperCase()) {
    case "CRITICAL":
      return "critical" as const;
    case "HIGH":
      return "high" as const;
    case "MEDIUM":
      return "medium" as const;
    case "LOW":
      return "low" as const;
    default:
      return "info" as const;
  }
}

function toStatusBadgeValue(status?: string | null) {
  switch ((status || "").toUpperCase()) {
    case "FALSE_POSITIVE":
      return "false_positive" as const;
    case "RESOLVED":
      return "resolved" as const;
    case "IGNORED":
      return "ignored" as const;
    case "NEW":
      return "new" as const;
    default:
      return "open" as const;
  }
}

function formatConfidence(value?: number | string | null) {
  const numeric = typeof value === "number" ? value : Number(value);
  if (Number.isNaN(numeric)) return { percent: 0, label: "0%" };
  const clamped = Math.min(1, Math.max(0, numeric));
  return {
    percent: Math.round(clamped * 100),
    label: `${Math.round(clamped * 100)}%`,
  };
}

// ── DateCell helper ────────────────────────────────────────────────────────────

function DateCell({ value }: { value?: Date | string | null }) {
  const utc = formatShortUTC(value);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="cursor-default">
          {formatDate(value)}
          {utc && (
            <span className="ml-1.5 text-[10px] text-muted-foreground/60">
              {utc}
            </span>
          )}
        </span>
      </TooltipTrigger>
      {formatShortUTC(value) && (
        <TooltipContent side="top">
          <div className="text-xs">{formatDateUTC(value)}</div>
        </TooltipContent>
      )}
    </Tooltip>
  );
}

export default function FindingDetailPage() {
  const nsPath = useNsPath();
  const router = useRouter();
  const { t } = useTranslation();
  const findingId = useRouteId();

  const [finding, setFinding] = useState<RankedFindingDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    const fetchFinding = async () => {
      if (!findingId) return;
      try {
        setLoading(true);
        setError(null);
        const response = await api.findings.findingsControllerFindOne({
          id: findingId,
        });
        setFinding((response as RankedFindingDetail) || null);
        setDrawerOpen(true);
      } catch (err) {
        console.error("Failed to fetch finding:", err);
        setError(err instanceof Error ? err.message : "Failed to load finding");
      } finally {
        setLoading(false);
      }
    };
    fetchFinding();
  }, [findingId]);

  const handleSave = async (data: FindingDrawerSaveData) => {
    if (!finding) return;
    try {
      setIsUpdating(true);
      await api.findings.findingsControllerBulkUpdate({
        bulkUpdateFindingsDto: {
          ids: [finding.id],
          status: data.status,
          severity: data.severity,
          comment: data.comment,
        },
      });
      const updated = await api.findings.findingsControllerFindOne({
        id: finding.id,
      });
      setFinding(updated as RankedFindingDetail);
      toast.success(t("findings.updated"));
    } catch (err) {
      console.error("Failed to update finding:", err);
      toast.error(
        err instanceof Error ? err.message : t("findings.failedToUpdate"),
      );
    } finally {
      setIsUpdating(false);
    }
  };

  const summary = useMemo(() => {
    if (!finding) return null;
    const confidence = formatConfidence(finding.confidence);
    return {
      confidence,
      historyCount: finding.history?.length || 0,
      firstDetected: formatDate(finding.firstDetectedAt || finding.detectedAt),
      lastDetected: formatDate(finding.lastDetectedAt || finding.detectedAt),
      lastSeenRelative: formatRelative(
        finding.lastDetectedAt || finding.detectedAt,
      ),
    };
  }, [finding]);

  // Tab title mirrors the server-rendered <title> (signal first, then asset).
  // Never the matched content: it is the detected secret or PII, and the
  // title reaches analytics, history and screenshots.
  const entityTitle = useMemo(() => {
    if (!finding) return null;
    const signal = finding.findingType || finding.category || null;
    const assetName =
      finding.asset?.name ||
      finding.asset?.externalUrl ||
      finding.location?.path ||
      null;
    if (signal && assetName) return `${signal} · ${assetName}`;
    return signal ?? assetName;
  }, [finding]);
  useEntityDocumentTitle(entityTitle);

  if (loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Spinner size="lg" label={t("findings.detail.loading")} />
      </div>
    );
  }

  if (error || !finding) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <DetailBackButton fallbackHref="/findings" />
          <div>
            <PageHeading>
              {t("findings.detail.notAvailable")}
            </PageHeading>
            <p className="text-muted-foreground">
              {error || t("findings.detail.couldntLoad")}
            </p>
          </div>
        </div>
        <EmptyState
          icon={ShieldAlert}
          title={t("findings.detail.couldntFetch")}
          description={t("findings.detail.tryAgain")}
          action={{
            label: t("findings.detail.backToDiscovery"),
            onClick: () => router.push(nsPath("/dashboard")),
          }}
          secondaryAction={{
            label: t("findings.detail.goBack"),
            onClick: () => router.back(),
          }}
        />
      </div>
    );
  }

  const severityBadgeValue = toSeverityBadgeValue(finding.severity);
  const severityColor = FINDING_SEVERITY_COLOR_BY_LEVEL[severityBadgeValue];
  const statusBadgeValue = toStatusBadgeValue(finding.status);
  const detectorLabel =
    detectorLabels[finding.detectorType] ||
    (finding.detectorType
      ? formatEnumLabel(finding.detectorType)
      : t("findings.detail.detectedIssue"));
  const assetLabel =
    finding.asset?.name ||
    finding.asset?.externalUrl ||
    finding.location?.path ||
    finding.assetId ||
    t("assets.detail.unknownSource");
  const sourceLabel =
    finding.source?.name ||
    finding.sourceId ||
    t("assets.detail.unknownSource");
  const sourceType = finding.source?.type ?? "filesystem";
  const confidence = summary?.confidence || { percent: 0, label: "0%" };
  const history = finding.history ?? [];
  const sourceHref =
    finding.source?.id || finding.sourceId
      ? nsPath(`/sources/${finding.source?.id || finding.sourceId}`)
      : null;
  const assetHref =
    finding.asset?.id || finding.assetId
      ? nsPath(`/assets/${finding.asset?.id || finding.assetId}`)
      : null;
  const runnerHref = finding.runnerId
    ? nsPath(scanPath(finding.sourceId, finding.runnerId))
    : null;

  // Name the finding by what was detected, never by matchedContent (which is
  // the PII or secret itself; see `ia/objects.md`, "Finding").
  const findingHeading =
    finding.findingType ||
    finding.category ||
    t("findings.detail.detectedIssue");

  const wrapperClass = cn(
    "space-y-6 transition-[padding] duration-200",
    drawerOpen ? "lg:pr-[420px]" : "",
  );

  return (
    <div className={wrapperClass}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <DetailBackButton fallbackHref="/findings" />
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <PageHeading record className="break-words">
                {findingHeading}
              </PageHeading>
              <SeverityBadge severity={severityBadgeValue}>
                {finding.severity?.toString() || "INFO"}
              </SeverityBadge>
              <StatusBadge status={statusBadgeValue}>
                {finding.status?.toString().replace("_", " ") || "OPEN"}
              </StatusBadge>
            </div>
            <ChangedBy entityType="findings" entityId={finding.id} />
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm text-muted-foreground">
              <span>{detectorLabel}</span>
              <span aria-hidden="true">·</span>
              {assetHref ? (
                <Link
                  href={assetHref}
                  className="underline-offset-4 hover:underline break-words"
                >
                  {assetLabel}
                </Link>
              ) : (
                <span className="break-words">{assetLabel}</span>
              )}
              <span aria-hidden="true">·</span>
              {sourceHref ? (
                <Link
                  href={sourceHref}
                  className="underline-offset-4 hover:underline break-words"
                >
                  {sourceLabel}
                </Link>
              ) : (
                <span className="break-words">{sourceLabel}</span>
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Button
            variant="outline"
            size="icon"
            onClick={() => setDrawerOpen((prev) => !prev)}
            aria-label={
              drawerOpen
                ? t("findings.detail.closeDetails")
                : t("findings.detail.openDetails")
            }
          >
            {drawerOpen ? (
              <PanelRightClose className="h-4 w-4" />
            ) : (
              <PanelRightOpen className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>

      {/* ── Summary card ── */}
      <Card className="relative overflow-hidden bg-gradient-to-br from-slate-50 to-white dark:from-slate-950/60 dark:to-slate-900/70">
        <CardHeader className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">
              {finding.detectorType || t("findings.detail.detectedIssue")}
            </Badge>
            <Badge variant="outline">
              {finding.category || t("findings.detail.uncategorized")}
            </Badge>
            <Badge variant="outline">
              {finding.findingType || t("findings.detail.findingType")}
            </Badge>
          </div>
          <CardTitle className="text-xl">
            {finding.findingType || t("findings.detail.detectedIssue")}
          </CardTitle>
          {finding.comment && (
            <CardDescription>{finding.comment}</CardDescription>
          )}
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-3">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Activity className="h-4 w-4" />
              {t("findings.detail.confidence")}
            </div>
            <div className="text-2xl font-semibold">{confidence.label}</div>
            <Progress value={confidence.percent} />
          </div>
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Clock className="h-4 w-4" />
              {t("findings.detail.firstDetected")}
            </div>
            <div className="text-lg font-semibold">
              {summary?.firstDetected}
            </div>
            <p className="text-xs text-muted-foreground">
              {t("findings.detail.lastSeen", {
                relative: summary?.lastSeenRelative || "—",
              })}
            </p>
          </div>
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Layers className="h-4 w-4" />
              {t("findings.detail.historyEntries")}
            </div>
            <div className="text-2xl font-semibold">
              {summary?.historyCount ?? 0}
            </div>
            <p className="text-xs text-muted-foreground">
              {t("findings.detail.trackedAcrossRuns")}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-[6px] border-2">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <BrainCircuit className="h-4 w-4" />
            Evidence ranking
          </CardTitle>
          <CardDescription>
            Importance and evidence quality are evaluated separately from{" "}
            {finding.severity.toLowerCase()} severity.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {finding.evidenceAnalysis ? (
            <div className="grid gap-5 md:grid-cols-[180px_180px_1fr]">
              <div>
                <div className="font-mono text-[10px] uppercase text-muted-foreground">
                  Importance
                </div>
                <div className="mt-1 text-2xl font-semibold">
                  {Math.round(finding.evidenceAnalysis.importanceScore * 100)}
                </div>
                <Progress
                  value={finding.evidenceAnalysis.importanceScore * 100}
                  className="mt-2"
                />
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase text-muted-foreground">
                  Evidence quality
                </div>
                <div className="mt-1 text-2xl font-semibold">
                  {Math.round(finding.evidenceAnalysis.qualityScore * 100)}
                </div>
                <Progress
                  value={finding.evidenceAnalysis.qualityScore * 100}
                  className="mt-2"
                />
              </div>
              <div className="space-y-2">
                {finding.evidenceAnalysis.reasons.map((reason) => (
                  <div
                    key={reason.code}
                    className="flex items-center gap-2 text-sm"
                  >
                    <span
                      className={cn(
                        "w-4 font-mono font-semibold",
                        reason.impact === "up" && "text-emerald-600",
                        reason.impact === "down" && "text-destructive",
                        reason.impact === "neutral" && "text-muted-foreground",
                      )}
                    >
                      {reason.impact === "up"
                        ? "+"
                        : reason.impact === "down"
                          ? "-"
                          : "·"}
                    </span>
                    <span>{reason.label}</span>
                  </div>
                ))}
                {finding.evidenceAnalysis.similarCount > 0 && (
                  <Badge variant="outline" className="rounded-[3px]">
                    1 shown + {finding.evidenceAnalysis.similarCount} identical
                    findings
                  </Badge>
                )}
              </div>
            </div>
          ) : (
            <p className="font-mono text-xs text-muted-foreground">
              Ranking pending until this source completes an embedding-enabled
              scan.
            </p>
          )}
        </CardContent>
      </Card>

      {/* ── Similar findings (semantic neighbours) ── */}
      <SimilarFindingsCard
        findingId={finding.id}
        matchedContent={finding.matchedContent}
        assetId={finding.asset?.id || finding.assetId}
        assetName={assetLabel}
      />

      {/* ── Matched content ── */}
      <MatchedContentBlock
        severity={severityBadgeValue}
        matchedContent={finding.matchedContent}
        redactedContent={finding.redactedContent}
        contextBefore={finding.contextBefore}
        contextAfter={finding.contextAfter}
        contentHidden={finding.contentHidden}
      />

      {/* ── Where else this value appears (correlation reverse index) ── */}
      {finding.findingType &&
        finding.matchedContent &&
        !finding.contentHidden && (
          <WhereElseFound
            label={finding.findingType}
            value={finding.matchedContent}
            currentAssetId={finding.asset?.id || finding.assetId}
            findingId={finding.id}
          />
        )}

      {/* ── Meaning (glossary semantic links) ── */}
      <FindingMeaningCard findingId={finding.id} />

      {/* ── Extracted data (CUSTOM detector only) ── */}
      {finding.detectorType === "CUSTOM" && (
        <FindingExtractionCard findingId={finding.id} />
      )}

      {/* ── Detection signals (built-in detectors) ── */}
      {finding.detectorType !== "CUSTOM" && (
        <FindingMetadataCard
          detectorType={finding.detectorType}
          metadata={finding.metadata}
        />
      )}

      {/* ── Details + Asset/Source ── */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t("findings.detail.title")}</CardTitle>
            <CardDescription>
              {t("findings.detail.coreMetadata")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <Table className="min-w-[560px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-56">
                      {t("findings.detail.field")}
                    </TableHead>
                    <TableHead>{t("findings.detail.value")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell className="text-muted-foreground">
                      {t("common.category")}
                    </TableCell>
                    <TableCell>{finding.category}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="text-muted-foreground">
                      {t("findings.detail.detectedIssue")}
                    </TableCell>
                    <TableCell>{detectorLabel}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="text-muted-foreground">
                      {t("findings.detail.location")}
                    </TableCell>
                    <TableCell>
                      <div className="text-sm break-all">
                        {finding.location?.path ||
                          t("findings.detail.unknownPath")}
                      </div>
                      {finding.location?.description && (
                        <div className="mt-0.5 text-xs text-foreground/80">
                          {finding.location.description}
                        </div>
                      )}
                      <div className="text-xs text-muted-foreground">
                        Line {finding.location?.line ?? "—"} • Column{" "}
                        {finding.location?.start ??
                          finding.location?.column ??
                          "—"}
                        -
                        {finding.location?.end ??
                          finding.location?.column ??
                          "—"}
                      </div>
                    </TableCell>
                  </TableRow>
                  {finding.comment && (
                    <TableRow>
                      <TableCell className="text-muted-foreground">
                        {t("findings.detail.notes")}
                      </TableCell>
                      <TableCell className="text-sm">
                        {finding.comment}
                      </TableCell>
                    </TableRow>
                  )}
                  <TableRow>
                    <TableCell className="text-muted-foreground">
                      {t("findings.detail.firstDetectedLabel")}
                    </TableCell>
                    <TableCell>
                      <DateCell
                        value={finding.firstDetectedAt || finding.detectedAt}
                      />
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="text-muted-foreground">
                      {t("findings.detail.lastDetected")}
                    </TableCell>
                    <TableCell>
                      <DateCell
                        value={finding.lastDetectedAt || finding.detectedAt}
                      />
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="text-muted-foreground">
                      {t("findings.detail.resolvedAt")}
                    </TableCell>
                    <TableCell>
                      {finding.resolvedAt ? (
                        <DateCell value={finding.resolvedAt} />
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("findings.detail.assetSource")}</CardTitle>
            <CardDescription>
              {t("findings.detail.assetSourceDesc")}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-md border border-dashed border-border/60 bg-muted/40 p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <SourceIcon source={sourceType} size="sm" />
                {t("common.source")}
              </div>
              {sourceHref ? (
                <Link
                  href={sourceHref}
                  className="mt-2 block text-base font-semibold underline-offset-4 hover:underline break-words"
                >
                  {sourceLabel}
                </Link>
              ) : (
                <div className="mt-2 text-base font-semibold break-words">
                  {sourceLabel}
                </div>
              )}
              <div className="text-xs text-muted-foreground">
                {finding.source?.type || t("findings.detail.unknownType")}
              </div>
            </div>
            <Separator />
            <div className="rounded-md border border-dashed border-border/60 bg-muted/40 p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                {t("findings.detail.sourceAsset")}
              </div>
              {assetHref ? (
                <Link
                  href={assetHref}
                  className="mt-2 block text-base font-semibold underline-offset-4 hover:underline break-words"
                >
                  {assetLabel}
                </Link>
              ) : (
                <div className="mt-2 text-base font-semibold break-words">
                  {assetLabel}
                </div>
              )}
              <div className="text-xs text-muted-foreground">
                {finding.asset?.assetType ||
                  finding.asset?.sourceType ||
                  t("findings.detail.unknownAssetType")}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ── History ── */}
      <Card>
        <CardHeader>
          <CardTitle>{t("findings.detail.history")}</CardTitle>
          <CardDescription>{t("findings.detail.historyDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <EmptyState
              icon={Clock}
              title={t("findings.detail.noHistory")}
              description={t("findings.detail.noHistoryHint")}
            />
          ) : (
            <div className="max-h-[70vh] overflow-auto rounded-[4px] bg-white dark:bg-card">
              <Table className="min-w-[680px]">
                <TableHeader className="sticky top-0 z-20 bg-white/95 dark:bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-white/80 dark:supports-[backdrop-filter]:bg-card/80">
                  <TableRow>
                    <TableHead className="bg-white/95 text-[10px] uppercase tracking-[0.14em] text-muted-foreground dark:bg-card/95">
                      {t("findings.detail.historyTimestamp")}
                    </TableHead>
                    <TableHead className="bg-white/95 text-[10px] uppercase tracking-[0.14em] text-muted-foreground dark:bg-card/95">
                      {t("findings.detail.historyEvent")}
                    </TableHead>
                    <TableHead className="bg-white/95 text-[10px] uppercase tracking-[0.14em] text-muted-foreground dark:bg-card/95">
                      {t("findings.detail.historyStatus")}
                    </TableHead>
                    <TableHead className="bg-white/95 text-[10px] uppercase tracking-[0.14em] text-muted-foreground dark:bg-card/95">
                      {t("findings.detail.historyScan")}
                    </TableHead>
                    <TableHead className="bg-white/95 text-[10px] uppercase tracking-[0.14em] text-muted-foreground dark:bg-card/95">
                      {t("findings.detail.historyNotes")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.map((entry: FindingHistoryEntry, index: number) => {
                    const utc = formatShortUTC(entry.timestamp);
                    return (
                      <TableRow
                        key={`${entry.timestamp}-${index}`}
                        className="align-top"
                      >
                        <TableCell className="py-2">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div className="cursor-default">
                                <div className="text-sm">
                                  {formatDate(entry.timestamp)}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                  {formatRelative(entry.timestamp)}
                                </div>
                                {utc && (
                                  <div className="text-[10px] text-muted-foreground/50">
                                    {utc}
                                  </div>
                                )}
                              </div>
                            </TooltipTrigger>
                            {utc && (
                              <TooltipContent side="top">
                                <div className="text-xs">
                                  {formatDateUTC(entry.timestamp)}
                                </div>
                              </TooltipContent>
                            )}
                          </Tooltip>
                        </TableCell>
                        <TableCell className="py-2">
                          <Badge variant="secondary">
                            {historyEventLabels[entry.eventType] ||
                              entry.eventType}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-2">
                          <StatusBadge
                            status={toStatusBadgeValue(entry.status)}
                          >
                            {entry.status?.toString().replaceAll("_", " ") ||
                              "OPEN"}
                          </StatusBadge>
                        </TableCell>
                        <TableCell className="py-2 text-xs">
                          {entry.runnerId ? (
                            <Link
                              href={nsPath(scanPath(finding.sourceId, entry.runnerId))}
                              className="underline-offset-4 hover:underline font-mono"
                            >
                              {formatRelative(entry.timestamp)}
                            </Link>
                          ) : (
                            <span className="text-muted-foreground">
                              {t("findings.detail.manual")}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="py-2 text-xs text-muted-foreground">
                          {entry.changeReason || entry.changedBy || "—"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <FindingDetailDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        finding={{
          id: finding.id,
          status: (finding.status || "OPEN") as FindingDrawerStatus,
          severity: (finding.severity || "INFO") as FindingDrawerSeverity,
          confidence: finding.confidence,
          comment: finding.comment,
          detectedAt: finding.detectedAt,
          firstDetectedAt: finding.firstDetectedAt,
          lastDetectedAt: finding.lastDetectedAt,
          resolvedAt: finding.resolvedAt,
          runnerId: finding.runnerId,
          runnerHref,
        }}
        onSave={handleSave}
        isSaving={isUpdating}
        strings={{
          title: t("findings.drawer.title"),
          description: t("findings.drawer.description"),
          closeAriaLabel: t("findings.drawer.closeAriaLabel"),
          statusSectionLabel: t("findings.drawer.statusSectionLabel"),
          severitySectionLabel: t("findings.drawer.severitySectionLabel"),
          commentSectionLabel: t("findings.drawer.commentSectionLabel"),
          commentPlaceholder: t("findings.drawer.commentPlaceholder"),
          confidenceSectionLabel: t("findings.drawer.confidenceSectionLabel"),
          saveChanges: t("findings.drawer.saveChanges"),
          saving: t("findings.drawer.saving"),
          firstDetected: t("findings.drawer.firstDetected"),
          lastDetected: t("findings.drawer.lastDetected"),
          openFor: t("findings.drawer.openFor"),
          resolvedAt: t("findings.drawer.resolvedAt"),
          setBy: t("findings.drawer.setBy"),
          manual: t("findings.drawer.manual"),
          confidenceHigh: t("findings.drawer.confidenceHigh"),
          confidenceMedium: t("findings.drawer.confidenceMedium"),
          confidenceLow: t("findings.drawer.confidenceLow"),
          confidenceVeryLow: t("findings.drawer.confidenceVeryLow"),
          statusLabels: {
            OPEN: t("findings.statusLabels.OPEN"),
            FALSE_POSITIVE: t("findings.statusLabels.FALSE_POSITIVE"),
            RESOLVED: t("findings.statusLabels.RESOLVED"),
            IGNORED: t("findings.statusLabels.IGNORED"),
          },
          severityLabels: {
            CRITICAL: t("findings.severityLabels.CRITICAL"),
            HIGH: t("findings.severityLabels.HIGH"),
            MEDIUM: t("findings.severityLabels.MEDIUM"),
            LOW: t("findings.severityLabels.LOW"),
            INFO: t("findings.severityLabels.INFO"),
          },
        }}
      />
    </div>
  );
}
