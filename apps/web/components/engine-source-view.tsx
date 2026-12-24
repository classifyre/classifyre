"use client";

import * as React from "react";
import Link from "next/link";
import { useWatch } from "react-hook-form";
import { Loader2, PlugZap, TriangleAlert } from "lucide-react";
import {
  api,
  type SourceResponseDto,
  type WorkflowDetailDto,
  type WorkflowDto,
} from "@workspace/api-client";
import {
  Alert,
  AlertDescription,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components";
import { AssetsTable } from "@/components/assets-table";
import { AuditEventTable } from "@/components/audit-history";
import {
  DataAccessSection,
  GiveDataAccessButton,
  useDataAccessGrants,
  type AccessScope,
} from "@/components/data-query/data-access";
import { ExploreWorkspace } from "@/components/explore/explore-workspace";
import { FindingsTable } from "@/components/findings-table";
import { LoadFailed } from "@/components/load-failed";
import { ScansView } from "@/components/scans-view";
import { TestConnectionDialog } from "@/components/test-connection-dialog";
import { WorkflowRunBadge } from "@/components/workflows/workflow-run-badge";
import { useCan } from "@/hooks/use-me";
import { useSourceConnectionTest } from "@/hooks/use-source-connection-test";
import { useTranslation } from "@/hooks/use-translation";
import { formatDate } from "@/lib/date";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { useNsPath } from "@/lib/ns-path";

interface EngineConfig {
  required?: { address?: string; spark_version?: string };
  optional?: {
    connection?: { use_tls?: boolean; databricks_cluster_id?: string };
  };
}

/**
 * The page of a source that runs the code of workflows (Spark): how it is
 * reached, which workflows run on it and who may use it. It holds no data
 * itself. Its assets, findings and scans are those of the tables the workflows
 * built on it; the API answers for them under this source.
 */
export function EngineSourceView({ source }: { source: SourceResponseDto }) {
  const { t } = useTranslation();
  const canManageAccess = useCan("access.manage");
  const canViewActivity = useCan("activity.view");
  const canViewWorkflows = useCan("workflow.view");
  const scope = React.useMemo<AccessScope>(
    () => ({ kind: "engine", sourceId: source.id, name: source.name ?? "" }),
    [source.id, source.name],
  );
  const access = useDataAccessGrants(scope);

  return (
    <Tabs defaultValue="overview" urlParam="tab" className="space-y-4">
      <TabsList className="h-auto rounded-[4px] border-2 border-border bg-background p-1">
        <TabsTrigger value="overview" className="rounded-[3px]">
          {t("sources.detail.tabOverview")}
        </TabsTrigger>
        <TabsTrigger value="scans" className="rounded-[3px]">
          {t("scans.title")}
        </TabsTrigger>
        <TabsTrigger value="findings" className="rounded-[3px]">
          {t("sources.detail.tabFindings")}
        </TabsTrigger>
        <TabsTrigger
          value="assets"
          className="rounded-[3px]"
          data-testid="engine-assets-tab"
        >
          {t("sources.detail.tabAssets")}
        </TabsTrigger>
        <TabsTrigger value="connections" className="rounded-[3px]">
          {t("sources.detail.tabConnections")}
        </TabsTrigger>
        {canViewActivity && (
          <TabsTrigger value="activity" className="rounded-[3px]">
            {t("dataQuery.access.activity")}
          </TabsTrigger>
        )}
      </TabsList>
      <TabsContent value="overview" className="space-y-4">
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Settings source={source} />
          {canViewWorkflows && <UsedBy sourceId={source.id} />}
        </div>
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5">
              <CardTitle className="text-base">
                {t("sources.engine.accessTitle")}
              </CardTitle>
              <CardDescription className="max-w-[80ch]">
                {t("sources.engine.accessHint")}
              </CardDescription>
            </div>
            {canManageAccess && (
              <GiveDataAccessButton scope={scope} access={access} />
            )}
          </CardHeader>
          <CardContent>
            <DataAccessSection scope={scope} access={access} />
          </CardContent>
        </Card>
      </TabsContent>
      <TabsContent value="scans">
        <React.Suspense>
          <ScansView sourceId={source.id} />
        </React.Suspense>
      </TabsContent>
      <TabsContent value="findings">
        <React.Suspense>
          <FindingsTable
            lockedFilters={{ sourceId: [source.id], includeResolved: true }}
          />
        </React.Suspense>
      </TabsContent>
      <TabsContent value="assets">
        <React.Suspense>
          <AssetsTable scope={{ sourceId: source.id }} />
        </React.Suspense>
      </TabsContent>
      <TabsContent value="connections">
        <ExploreWorkspace
          mode="source"
          sourceId={source.id}
          sourceName={source.name ?? undefined}
        />
      </TabsContent>
      {canViewActivity && (
        <TabsContent value="activity">
          <AuditEventTable
            filter={{ entityType: "sources", entityId: source.id }}
          />
        </TabsContent>
      )}
    </Tabs>
  );
}

function Settings({ source }: { source: SourceResponseDto }) {
  const { t } = useTranslation();
  const config = source.config as EngineConfig | undefined;
  // The API sends it only to the people who can change the source.
  const address = config?.required?.address;
  const connection = config?.optional?.connection;
  const rows: [string, string | undefined][] = [
    ...(address
      ? ([
          [t("sources.engine.address"), address],
          [t("sources.engine.version"), config?.required?.spark_version],
          [
            t("sources.engine.tls"),
            connection?.use_tls === false ? t("common.off") : t("common.on"),
          ],
          [t("sources.engine.cluster"), connection?.databricks_cluster_id],
        ] satisfies [string, string | undefined][])
      : []),
    [t("common.created"), formatDate(source.createdAt)],
  ];
  return (
    <Card data-testid="source-configuration">
      <CardHeader>
        <CardTitle className="text-base">
          {t("sources.engine.connection")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <dl className="space-y-2">
          {rows.map(
            ([label, value]) =>
              value && (
                <div
                  key={label}
                  className="flex items-baseline justify-between gap-4"
                >
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 break-all text-right font-mono text-sm">
                    {value}
                  </dd>
                </div>
              ),
          )}
        </dl>
        {!address && (
          <p className="text-sm text-muted-foreground">
            {t("sources.engine.connectionHidden")}
          </p>
        )}
        {connection?.use_tls === false && <PlainWarning />}
      </CardContent>
    </Card>
  );
}

function UsedBy({ sourceId }: { sourceId: string }) {
  const { t } = useTranslation();
  const href = useNsPath();
  const [workflows, setWorkflows] = React.useState<WorkflowDto[] | null>(null);
  const [failed, setFailed] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);
  React.useEffect(() => {
    let alive = true;
    setFailed(null);
    api.workflows
      .workflowsControllerList({ engineSourceId: sourceId })
      .then((next) => alive && setWorkflows(next))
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
  }, [sourceId, attempt, t]);
  return (
    <Card data-testid="engine-workflows">
      <CardHeader>
        <CardTitle className="text-base">
          {t("sources.engine.workflows")}
        </CardTitle>
        <CardDescription>{t("sources.engine.workflowsHint")}</CardDescription>
      </CardHeader>
      <CardContent>
        {failed ? (
          <LoadFailed
            message={failed}
            onRetry={() => setAttempt((count) => count + 1)}
          />
        ) : !workflows ? (
          <div className="space-y-2" data-testid="engine-workflows-loading">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : workflows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("sources.engine.noWorkflows")}
          </p>
        ) : (
          <ul className="divide-y">
            {workflows.map((workflow) => (
              <li
                key={workflow.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0"
              >
                <div className="min-w-0 flex-1">
                  <Link
                    href={href(`/workflows/${workflow.id}`)}
                    className="block truncate text-sm font-medium underline-offset-4 hover:underline"
                  >
                    {workflow.name}
                  </Link>
                  <span className="block truncate font-mono text-xs text-muted-foreground">
                    {workflow.outputs.map(({ name }) => name).join(", ")}
                  </span>
                </div>
                <Link
                  href={href(`/workflows/${workflow.id}?tab=scans`)}
                  className="text-sm underline underline-offset-4"
                  data-testid="engine-workflow-scans"
                >
                  {t("sources.engine.detectors")}
                </Link>
                {workflow.lastRun && (
                  <WorkflowRunBadge status={workflow.lastRun.status} />
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * On the page of a workflow's results, which looks like a source: the
 * workflow that builds them, and the Spark it runs on.
 */
export function ResultsOfWorkflow({ sourceId }: { sourceId: string }) {
  const { t } = useTranslation();
  const href = useNsPath();
  const [workflow, setWorkflow] = React.useState<WorkflowDetailDto | null>(
    null,
  );
  React.useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [mine] = await api.workflows.workflowsControllerList({
          sourceId,
        });
        if (!mine) return;
        const detail = await api.workflows.workflowsControllerGet({
          id: mine.id,
        });
        if (alive) setWorkflow(detail);
      } catch {
        // Somebody who may not see workflows still sees their results.
      }
    })();
    return () => {
      alive = false;
    };
  }, [sourceId]);
  if (!workflow) return null;
  return (
    <p
      className="mt-1 flex flex-wrap gap-x-4 text-sm"
      data-testid="results-of-workflow"
    >
      <Link
        href={href(`/workflows/${workflow.id}`)}
        className="underline underline-offset-4"
      >
        {t("sources.engine.openWorkflow")}
      </Link>
      <Link
        href={href(`/workflows/${workflow.id}?tab=scans`)}
        className="underline underline-offset-4"
      >
        {t("sources.engine.detectors")}
      </Link>
      {workflow.engineSourceId && (
        <Link
          href={href(`/sources/${workflow.engineSourceId}`)}
          className="underline underline-offset-4"
        >
          {t("sources.engine.runsOn", {
            name: workflow.engineName ?? t("workflows.runsOn.unknown"),
          })}
        </Link>
      )}
    </p>
  );
}

/** Whether the server answers with the sign-in that is saved. */
export function TestEngineButton({ sourceId }: { sourceId: string }) {
  const { t } = useTranslation();
  const { isTesting, dialog, runTest, cancelTest, handleOpenChange } =
    useSourceConnectionTest();
  return (
    <>
      <Button
        size="sm"
        disabled={isTesting}
        data-testid="btn-test-source"
        onClick={() => void runTest(async () => sourceId)}
      >
        {isTesting ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <PlugZap className="size-4" aria-hidden />
        )}
        {t("forms.testConnection")}
      </Button>
      <TestConnectionDialog
        {...dialog}
        onCancel={cancelTest}
        onOpenChange={handleOpenChange}
      />
    </>
  );
}

function PlainWarning() {
  const { t } = useTranslation();
  return (
    <Alert data-testid="spark-without-tls">
      <TriangleAlert className="size-4" aria-hidden />
      <AlertDescription>{t("sources.engine.withoutTls")}</AlertDescription>
    </Alert>
  );
}

/** In the source's form, as soon as TLS is switched off. */
export function EngineFormNotice() {
  const tls: unknown = useWatch({ name: "optional.connection.use_tls" });
  return tls === false ? <PlainWarning /> : null;
}
