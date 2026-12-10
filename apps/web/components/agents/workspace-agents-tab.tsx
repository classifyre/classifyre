"use client";

import * as React from "react";
import Link from "next/link";
import type * as echarts from "echarts";
import {
  api,
  type AgentDto,
  type AgentUsageResponseDto,
} from "@workspace/api-client";
import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components";
import {
  Bot,
  Coins,
  Eye,
  Pause,
  Pencil,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ActorChip } from "@/components/actor-chip";
import { EChartBox } from "@/components/echart-box";
import { useInstanceSettings } from "@/components/instance-settings-provider";
import { useChartTheme } from "@/hooks/use-chart-theme";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";
import { formatRelative } from "@/lib/date";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import {
  AGENT_CATEGORY_ICONS,
  AgentStatusBadge,
  AiProviderMissingBanner,
} from "./agent-badges";
import {
  AGENT_CATEGORY_ORDER,
  formatCostUsd,
  formatTokens,
  plainEventLabel,
  scopeSummary,
} from "./agent-helpers";
import { AgentTestDialog } from "./agent-test-dialog";

type FilterMode = "all" | "mine" | "active" | "paused";

export function WorkspaceAgentsTab() {
  const { t } = useTranslation();
  const nsPath = useNsPath();
  const canAutomate = useCan("agent.automate");
  const { settings } = useInstanceSettings();
  const theme = useChartTheme();

  const aiConfigured = Boolean(
    settings.agentAiProviderConfigId || settings.aiProviderConfigId,
  );

  const [agents, setAgents] = React.useState<AgentDto[]>([]);
  const [usage, setUsage] = React.useState<AgentUsageResponseDto | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState<FilterMode>("all");
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [testTarget, setTestTarget] = React.useState<AgentDto | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<AgentDto | null>(null);

  const load = React.useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [listRes, usageRes] = await Promise.all([
        api.agents.agentsControllerList({}),
        api.agents.agentsControllerUsage({ days: 30 }).catch(() => null),
      ]);
      setAgents(listRes);
      setUsage(usageRes);
    } catch (err) {
      setError(await extractApiErrorMessage(err, t("agents.failedToLoad")));
    } finally {
      setLoading(false);
    }
  }, [t]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const filtered = React.useMemo(() => {
    return agents.filter((a) => {
      if (filter === "mine") return a.isMine;
      if (filter === "active") return a.status === "ACTIVE" && a.owner.active;
      if (filter === "paused") return a.status === "PAUSED" || !a.owner.active;
      return true;
    });
  }, [agents, filter]);

  const grouped = React.useMemo(() => {
    return AGENT_CATEGORY_ORDER.map((category) => ({
      category,
      items: filtered.filter((a) => a.category === category),
    })).filter((g) => g.items.length > 0);
  }, [filtered]);

  const dailyUsageOption = React.useMemo<echarts.EChartsCoreOption>(() => {
    const rows = usage?.byDay ?? [];
    return {
      grid: { left: 8, right: 8, top: 14, bottom: 4, containLabel: true },
      tooltip: { trigger: "axis" },
      xAxis: {
        type: "category",
        data: rows.map((row) => row.date.slice(5)),
        axisLabel: { color: theme.mutedForeground, fontSize: 10 },
        axisLine: { lineStyle: { color: theme.border } },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        minInterval: 1,
        axisLabel: { color: theme.mutedForeground, fontSize: 10 },
        splitLine: {
          lineStyle: { color: theme.border, type: "dashed", opacity: 0.25 },
        },
      },
      series: [
        {
          name: t("agents.usage.runs"),
          type: "bar",
          barMaxWidth: 28,
          itemStyle: {
            color: theme.accent,
            borderColor: theme.positive,
            borderWidth: 1,
            borderRadius: [3, 3, 0, 0],
          },
          data: rows.map((row) => row.runs),
        },
      ],
    };
  }, [usage?.byDay, theme, t]);

  const handleToggleStatus = async (agent: AgentDto) => {
    setBusyId(agent.id);
    try {
      if (agent.status === "ACTIVE") {
        await api.agents.agentsControllerPause({ id: agent.id });
        toast.success(t("agents.pausedToast", { name: agent.name }));
      } else {
        await api.agents.agentsControllerResume({ id: agent.id });
        toast.success(t("agents.resumedToast", { name: agent.name }));
      }
      await load();
    } catch (err) {
      toast.error(await extractApiErrorMessage(err, t("agents.actionFailed")));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      await api.agents.agentsControllerRemove({ id: deleteTarget.id });
      toast.success(t("agents.deletedToast", { name: deleteTarget.name }));
      setDeleteTarget(null);
      await load();
    } catch (err) {
      toast.error(await extractApiErrorMessage(err, t("agents.actionFailed")));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {!aiConfigured && <AiProviderMissingBanner />}

      <Card className="panel-card rounded-[6px]">
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-primary" />
                <p className="text-xs font-mono uppercase tracking-[0.14em]">
                  {t("agents.eyebrow")}
                </p>
              </div>
              <CardTitle>{t("agents.title")}</CardTitle>
              <CardDescription className="max-w-2xl">
                {t("agents.description")}
              </CardDescription>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              {canAutomate ? (
                <Button asChild size="sm">
                  <Link href={nsPath("/settings/agents/new")}>
                    <Plus className="mr-2 h-4 w-4" />
                    {t("agents.createButton")}
                  </Link>
                </Button>
              ) : (
                <Badge variant="outline" className="text-xs font-normal">
                  {t("agents.roleRequiredHint")}
                </Badge>
              )}
            </div>
          </div>

          <div className="pt-2">
            <Tabs
              value={filter}
              onValueChange={(value) => setFilter(value as FilterMode)}
            >
              <TabsList>
                {(["all", "mine", "active", "paused"] as const).map((mode) => (
                  <TabsTrigger key={mode} value={mode}>
                    {t(`agents.filters.${mode}`)}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : grouped.length === 0 ? (
            <div className="rounded-[6px] border border-dashed border-border bg-muted/20 px-6 py-10 text-center">
              <Bot className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium">{t("agents.emptyTitle")}</p>
              <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                {t("agents.emptyDescription")}
              </p>
              {canAutomate && (
                <Button asChild size="sm" className="mt-4">
                  <Link href={nsPath("/settings/agents/new")}>
                    <Plus className="mr-2 h-4 w-4" />
                    {t("agents.createFirstButton")}
                  </Link>
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              {grouped.map(({ category, items }) => {
                const Icon = AGENT_CATEGORY_ICONS[category] ?? Bot;
                return (
                  <div key={category} className="space-y-3">
                    <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.12em] text-muted-foreground">
                      <Icon className="h-3.5 w-3.5" />
                      <span>{t(`agents.categories.${category}`)}</span>
                      <span className="text-[11px] opacity-70">
                        ({items.length})
                      </span>
                    </div>

                    <div className="grid gap-3">
                      {items.map((agent) => {
                        const isBusy = busyId === agent.id;
                        const blocked =
                          !agent.owner.active ||
                          agent.lastRunStatus === "BLOCKED";
                        return (
                          <div
                            key={agent.id}
                            className="flex flex-col justify-between gap-4 rounded-[6px] border-2 border-border bg-muted/15 p-4 md:flex-row md:items-start"
                          >
                            <div className="min-w-0 flex-1 space-y-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <Link
                                  href={nsPath(`/settings/agents/${agent.id}`)}
                                  className="text-sm font-semibold hover:underline"
                                >
                                  {agent.name}
                                </Link>
                                <AgentStatusBadge agent={agent} />
                                {agent.isMine && (
                                  <Badge variant="outline" className="text-[11px]">
                                    {t("agents.mineBadge")}
                                  </Badge>
                                )}
                              </div>

                              {agent.description && (
                                <p className="text-xs text-muted-foreground">
                                  {agent.description}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                                <span className="inline-flex items-center gap-1.5">
                                  <span>{t("agents.actsFor")}:</span>
                                  <ActorChip actorRef={agent.owner.ref} />
                                </span>
                                <span>· {scopeSummary(agent)}</span>
                                {agent.lastTriggeredAt && (
                                  <span>
                                    · {t("agents.lastActive")}{" "}
                                    {formatRelative(agent.lastTriggeredAt)}
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {agent.eventTypes.slice(0, 4).map((ev) => (
                                  <Badge
                                    key={ev}
                                    variant="outline"
                                    className="text-[11px] font-normal"
                                  >
                                    {plainEventLabel(ev)}
                                  </Badge>
                                ))}
                                {agent.eventTypes.length > 4 && (
                                  <Badge
                                    variant="outline"
                                    className="text-[11px] font-normal"
                                  >
                                    +{agent.eventTypes.length - 4}
                                  </Badge>
                                )}
                              </div>

                              {blocked && (agent.owner.inactiveReason || agent.lastError) && (
                                <p className="text-xs text-destructive">
                                  {agent.owner.inactiveReason ?? agent.lastError}
                                </p>
                              )}
                              {!blocked && agent.lastRunSummary && (
                                <p className="line-clamp-2 text-xs text-muted-foreground">
                                  {t("agents.lastSummary")}: {agent.lastRunSummary}
                                </p>
                              )}
                            </div>

                            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                              <Button variant="ghost" size="sm" asChild>
                                <Link href={nsPath(`/settings/agents/${agent.id}`)}>
                                  <Eye className="mr-1.5 h-3.5 w-3.5" />
                                  {t("agents.inspect")}
                                </Link>
                              </Button>
                              {agent.canEdit && (
                                <>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={!aiConfigured && !agent.aiProviderConfigId}
                                    onClick={() => setTestTarget(agent)}
                                  >
                                    <Play className="mr-1.5 h-3.5 w-3.5" />
                                    {t("agents.testButton")}
                                  </Button>
                                  <Button variant="ghost" size="icon" asChild>
                                    <Link
                                      href={nsPath(
                                        `/settings/agents/${agent.id}/edit`,
                                      )}
                                      title={t("common.edit")}
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </Link>
                                  </Button>
                                </>
                              )}
                              {agent.canControl && (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    disabled={
                                      isBusy ||
                                      (agent.status === "PAUSED" && !agent.owner.active)
                                    }
                                    onClick={() => void handleToggleStatus(agent)}
                                    title={
                                      agent.status === "ACTIVE"
                                        ? t("agents.pause")
                                        : t("agents.resume")
                                    }
                                  >
                                    {agent.status === "ACTIVE" ? (
                                      <Pause className="h-3.5 w-3.5" />
                                    ) : (
                                      <Play className="h-3.5 w-3.5" />
                                    )}
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    disabled={isBusy}
                                    onClick={() => setDeleteTarget(agent)}
                                    title={t("common.delete")}
                                  >
                                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Usage & token cost summary (30d) */}
      {usage && (
        <Card className="panel-card rounded-[6px]">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Coins className="h-4 w-4 text-muted-foreground" />
              <CardTitle className="text-base">
                {t("agents.usage.title")}
              </CardTitle>
            </div>
            <CardDescription>{t("agents.usage.description")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-[4px] border bg-muted/20 p-3">
                <p className="text-xs text-muted-foreground">
                  {t("agents.usage.runs")}
                </p>
                <p className="mt-1 font-mono text-xl font-semibold">
                  {usage.totalRuns}
                </p>
              </div>
              <div className="rounded-[4px] border bg-muted/20 p-3">
                <p className="text-xs text-muted-foreground">
                  {t("agents.usage.tokens")}
                </p>
                <p className="mt-1 font-mono text-xl font-semibold">
                  {formatTokens(usage.totalInputTokens + usage.totalOutputTokens)}
                </p>
              </div>
              <div className="rounded-[4px] border border-accent/30 bg-foreground p-3 text-accent dark:bg-muted/30 dark:text-accent">
                <p className="text-xs text-accent/75 dark:text-muted-foreground">
                  {t("agents.usage.estimatedCost")}
                </p>
                <p className="mt-1 font-mono text-xl font-semibold">
                  {formatCostUsd(usage.totalCostUsd)}
                </p>
              </div>
            </div>

            {usage.byDay.length > 0 && (
              <div className="rounded-[4px] border bg-muted/10 p-3">
                <p className="mb-2 text-xs font-medium text-muted-foreground">
                  {t("agents.usage.dailyRuns")}
                </p>
                <EChartBox
                  option={dailyUsageOption}
                  className="h-40 w-full"
                />
              </div>
            )}

            {usage.byAgent.length > 0 && (
              <div className="divide-y rounded-[4px] border">
                {usage.byAgent.map((row) => (
                  <div
                    key={row.agentId}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <span className="font-medium">{row.agentName}</span>
                    <div className="flex items-center gap-4 font-mono text-muted-foreground">
                      <span>{row.runs} runs</span>
                      {row.blockedRuns > 0 && (
                        <span className="text-destructive">
                          {row.blockedRuns} blocked
                        </span>
                      )}
                      {row.failedRuns > 0 && (
                        <span className="text-destructive">
                          {row.failedRuns} failed
                        </span>
                      )}
                      <span>
                        {formatTokens(row.inputTokens + row.outputTokens)} tok
                      </span>
                      <span className="text-foreground">
                        {formatCostUsd(row.costUsd)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <AgentTestDialog
        agent={testTarget}
        open={testTarget !== null}
        onOpenChange={(open) => {
          if (!open) setTestTarget(null);
        }}
      />

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent className="rounded-[6px] border-2">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("agents.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("agents.deleteConfirm", { name: deleteTarget?.name ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={(e) => {
                e.preventDefault();
                void handleDelete();
              }}
            >
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
