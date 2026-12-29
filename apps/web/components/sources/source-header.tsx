"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Eraser,
  MoreHorizontal,
  Pencil,
  Play,
  RotateCcw,
  Trash2,
} from "lucide-react";
import type { SourceResponseDto } from "@workspace/api-client";
import { isEngineSourceType } from "@workspace/schemas/engine-sources";
import { getSourceLabel } from "@workspace/schemas/source-labels";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components";
import { DeleteSourceAction } from "@/components/delete-source-action";
import { DetailBackButton } from "@/components/detail-back-button";
import {
  ResultsOfWorkflow,
  TestEngineButton,
} from "@/components/engine-source-view";
import { PageHeading } from "@/components/page-title";
import { PurgeAssetsAction } from "@/components/purge-assets-action";
import { PurgeFindingsAction } from "@/components/purge-findings-action";
import { IncidentButton } from "@/components/incidents/incident-button";
import { FollowButton } from "@/components/notifications/follow-button";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { nsPath } from "@/lib/ns-path";
import { getSourceIcon } from "@/lib/source-type-icon";
import type { StartScan } from "./use-start-scan";

/** The head of a source, on its own page and above each of its scans. */
export function SourceHeader({
  source,
  scan,
  onChanged,
  backHref = "/sources",
}: {
  source: SourceResponseDto;
  scan: StartScan;
  /** Findings or assets were purged. */
  onChanged: () => void;
  backHref?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const canManage = useCan("source.manage");
  const canPurge = useCan("source.purge");
  const canRun = useCan("source.run");
  const canUseAgent = useCan("agent.use");
  const hasActions = canManage || canPurge || canRun || canUseAgent;
  const isEngine = isEngineSourceType(source.type);
  // The results of a workflow: changed and deleted with it, never here.
  const isResults = source.type === "WORKFLOW";
  // Spark is never scanned, and a workflow's results from the workflow only.
  const canScan = canRun && !isEngine && !isResults;
  const [purgeFindingsOpen, setPurgeFindingsOpen] = useState(false);
  const [purgeAssetsOpen, setPurgeAssetsOpen] = useState(false);
  const [deleteSourceOpen, setDeleteSourceOpen] = useState(false);
  const SourceTypeIcon = getSourceIcon(source.type);

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <DetailBackButton fallbackHref={backHref} />
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[4px] border border-border bg-background">
              <SourceTypeIcon className="h-5 w-5 text-muted-foreground" />
            </div>
            <div>
              <PageHeading record>{source.name}</PageHeading>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>
                  {isResults
                    ? t("sources.detail.workflowResults")
                    : t("sources.detail.kind", {
                        type: getSourceLabel(source.type),
                      })}
                </span>
              </div>
              {source.description && (
                <p className="mt-1 max-w-prose text-sm text-muted-foreground">
                  {source.description}
                </p>
              )}
              {isResults && <ResultsOfWorkflow sourceId={source.id} />}
            </div>
          </div>
        </div>
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {!isResults && (
              <>
                <IncidentButton type="source" id={source.id} name={source.name} />
                <FollowButton type="source" id={source.id} name={source.name} />
              </>
            )}
            {(isEngine ? canManage : isResults ? canPurge : hasActions) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={t("common.moreActions")}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {canManage && !isResults && (
                    <DropdownMenuItem
                      data-testid="source-edit"
                      onClick={() =>
                        router.push(nsPath(`/sources/${source.id}/edit`))
                      }
                    >
                      <Pencil className="h-4 w-4" />
                      {t("sources.editSource")}
                    </DropdownMenuItem>
                  )}
                  {canScan && (
                    <DropdownMenuItem
                      data-testid="source-full-rescan"
                      disabled={scan.busy}
                      onClick={() => void scan.start(true)}
                      className="max-w-[320px] items-start"
                    >
                      <RotateCcw className="mt-0.5 h-4 w-4" />
                      <span>
                        {t("sources.fullRescan")}
                        <span className="block text-xs text-muted-foreground">
                          {t("sources.fullRescanHint")}
                        </span>
                      </span>
                    </DropdownMenuItem>
                  )}
                  {canPurge && !isEngine && !isResults && (
                    <DropdownMenuSeparator />
                  )}
                  {canPurge && !isEngine && (
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => setPurgeFindingsOpen(true)}
                    >
                      <Eraser className="h-4 w-4" />
                      {t("sources.purgeFindings.button")}
                    </DropdownMenuItem>
                  )}
                  {canPurge && !isEngine && (
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => setPurgeAssetsOpen(true)}
                    >
                      <Eraser className="h-4 w-4" />
                      {t("sources.purgeAssets.button")}
                    </DropdownMenuItem>
                  )}
                  {canManage && !isResults && <DropdownMenuSeparator />}
                  {canManage && !isResults && (
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => setDeleteSourceOpen(true)}
                    >
                      <Trash2 className="h-4 w-4" />
                      {t("sources.deleteSource")}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {isEngine && canManage && <TestEngineButton sourceId={source.id} />}
            {canScan && (
              <Button
                size="sm"
                onClick={() => void scan.start()}
                disabled={scan.busy}
              >
                <Play className="h-4 w-4" />
                {scan.starting
                  ? t("common.starting")
                  : scan.busy
                    ? t("common.runningLabel")
                    : t("sources.runScan")}
              </Button>
            )}
          </div>
          {scan.error && (
            <p className="text-xs text-destructive">{scan.error}</p>
          )}
        </div>
      </div>

      <PurgeFindingsAction
        sourceId={source.id}
        hideTrigger
        open={purgeFindingsOpen}
        onOpenChange={setPurgeFindingsOpen}
        onPurged={onChanged}
      />
      <PurgeAssetsAction
        sourceId={source.id}
        hideTrigger
        open={purgeAssetsOpen}
        onOpenChange={setPurgeAssetsOpen}
        onPurged={onChanged}
      />
      <DeleteSourceAction
        sourceId={source.id}
        hideTrigger
        open={deleteSourceOpen}
        onOpenChange={setDeleteSourceOpen}
      />
    </>
  );
}
