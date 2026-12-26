"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  api,
  type RunnerDto,
  type SourceResponseDto,
  type WorkflowDetailDto,
} from "@workspace/api-client";
import {
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components";
import { DetailBackButton } from "@/components/detail-back-button";
import { LoadFailed } from "@/components/load-failed";
import { PageHeading } from "@/components/page-title";
import { SourceHeader } from "@/components/sources/source-header";
import { SourceTabsList } from "@/components/sources/source-tabs";
import { useStartScan } from "@/components/sources/use-start-scan";
import { WorkflowFacts } from "@/components/workflows/workflow-facts";
import { useWorkflowTabs } from "@/components/workflows/workflow-tabs";
import { useTranslation } from "@/hooks/use-translation";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { useNsPath } from "@/lib/ns-path";
import { scanPath, workflowScanPath } from "@/lib/scan-path";
import { ScanDetail, ScanNotFound } from "./scan-detail";

/** What the scan belongs to: loaded once, and again when asked. */
function useOwner<T>(load: () => Promise<T>, failed: string) {
  const [owner, setOwner] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const reload = React.useCallback(async () => {
    setError(null);
    try {
      setOwner(await load());
    } catch (cause) {
      setError(await extractApiErrorMessage(cause, failed));
    }
  }, [load, failed]);
  React.useEffect(() => void reload(), [reload]);
  return { owner, error, reload };
}

function Waiting({
  error,
  onRetry,
  back,
}: {
  error: string | null;
  onRetry: () => void;
  back: string;
}) {
  return (
    <div className="space-y-6">
      {error ? (
        <>
          <DetailBackButton fallbackHref={back} />
          <LoadFailed message={error} onRetry={onRetry} />
        </>
      ) : (
        <>
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-72 w-full" />
        </>
      )}
    </div>
  );
}

/** `/sources/:id/scans/:scanId`: a scan in the page of its source. */
export function SourceScanPage({
  sourceId,
  scanId,
}: {
  sourceId: string;
  scanId: string;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const router = useRouter();
  const load = React.useCallback(
    () => api.sources.sourcesControllerGetSource({ id: sourceId }),
    [sourceId],
  );
  const {
    owner: source,
    error,
    reload,
  } = useOwner<SourceResponseDto>(load, t("sources.couldntLoad"));
  const [status, setStatus] = React.useState<string>();
  const start = useStartScan(sourceId, source?.runnerStatus);
  const onLoaded = (scan: RunnerDto) => {
    // An address put together by hand: to where the scan belongs.
    if (scan.sourceId !== sourceId) {
      router.replace(href(scanPath(scan.sourceId, scan.id)));
      return;
    }
    // The source is free again, or taken, once its scan has changed.
    if (status !== undefined && status !== scan.status) void reload();
    setStatus(scan.status);
  };
  const list = `/sources/${sourceId}?tab=scans`;
  if (!source) {
    return <Waiting error={error} onRetry={() => void reload()} back={list} />;
  }
  return (
    <div className="space-y-6">
      <SourceHeader
        source={source}
        scan={start}
        onChanged={() => void reload()}
        backHref={list}
      />
      <Tabs value="scans" className="space-y-4">
        <SourceTabsList linkTo={sourceId} />
        <TabsContent value="scans">
          <ScanDetail
            key={scanId}
            scanId={scanId}
            hrefOf={(id) => href(scanPath(sourceId, id))}
            onLoaded={onLoaded}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** `/workflows/:id/scans/:scanId`: a scan of what the workflow built. */
export function WorkflowScanPage({
  workflowId,
  scanId,
}: {
  workflowId: string;
  scanId: string;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const router = useRouter();
  const tabs = useWorkflowTabs();
  const load = React.useCallback(
    () => api.workflows.workflowsControllerGet({ id: workflowId }),
    [workflowId],
  );
  const {
    owner: workflow,
    error,
    reload,
  } = useOwner<WorkflowDetailDto>(load, t("workflows.loadFailed"));
  const list = `/workflows/${workflowId}?tab=scans`;
  if (!workflow) {
    return <Waiting error={error} onRetry={() => void reload()} back={list} />;
  }
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <DetailBackButton fallbackHref={list} />
        <div className="min-w-0 space-y-1.5">
          <PageHeading record>{workflow.name}</PageHeading>
          <WorkflowFacts workflow={workflow} />
        </div>
      </div>
      <Tabs value="scans" className="space-y-4">
        <TabsList className="max-w-full justify-start overflow-x-auto">
          {tabs.map((tab) => (
            <TabsTrigger key={tab} value={tab} className="flex-none" asChild>
              <Link
                href={href(
                  tab === "notebook"
                    ? `/workflows/${workflowId}`
                    : `/workflows/${workflowId}?tab=${tab}`,
                )}
              >
                {t(`workflows.tabs.${tab}`)}
              </Link>
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="scans">
          <ScanDetail
            key={scanId}
            scanId={scanId}
            hrefOf={(id) => href(workflowScanPath(workflowId, id))}
            onLoaded={(scan) => {
              if (scan.sourceId !== workflow.sourceId)
                router.replace(href(scanPath(scan.sourceId, scan.id)));
            }}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/**
 * `/scans/:id`, the address in notifications and webhooks: on to the page of
 * the scan inside its source, or inside the workflow whose results it read.
 */
export function ScanRedirect({ scanId }: { scanId: string }) {
  const { t } = useTranslation();
  const href = useNsPath();
  const router = useRouter();
  const query = useSearchParams().toString();
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    let alive = true;
    const find = async () => {
      const scan = await api.runners.cliRunnerControllerGetRunner({
        runnerId: scanId,
      });
      // People who may not see workflows still see their results.
      const [workflow] =
        scan.source?.type === "WORKFLOW"
          ? await api.workflows
              .workflowsControllerList({ sourceId: scan.sourceId })
              .catch(() => [])
          : [];
      const path = workflow
        ? workflowScanPath(workflow.id, scanId)
        : scanPath(scan.sourceId, scanId);
      if (alive) router.replace(href(path) + (query ? `?${query}` : ""));
    };
    find().catch(async (cause: unknown) => {
      const message = await extractApiErrorMessage(
        cause,
        t("scans.failedToLoad"),
      );
      if (alive) setError(message);
    });
    return () => {
      alive = false;
    };
  }, [scanId, href, query, router, t]);
  return error ? <ScanNotFound message={error} /> : null;
}
