"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, type AgentDetailDto } from "@workspace/api-client";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
} from "@workspace/ui/components";
import {
  ArrowLeft,
  Bot,
  Pause,
  Pencil,
  Play,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ActorChip } from "@/components/actor-chip";
import { useInstanceSettings } from "@/components/instance-settings-provider";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";
import { useRouteId } from "@/lib/use-route-id";
import { formatRelative } from "@/lib/date";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { AgentStatusBadge, AiProviderMissingBanner } from "./agent-badges";
import {
  formatCostUsd,
  formatTokens,
  plainEventLabel,
  scopeSummary,
} from "./agent-helpers";
import { AgentTestDialog } from "./agent-test-dialog";
import { PageHeading } from "@/components/page-title";
import { useEntityDocumentTitle } from "@/components/document-title-updater";

export function AgentDetailPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const nsPath = useNsPath();
  const routeId = useRouteId();
  const { settings } = useInstanceSettings();

  const [agent, setAgent] = React.useState<AgentDetailDto | null>(null);
  useEntityDocumentTitle(agent?.name);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [testOpen, setTestOpen] = React.useState(false);

  const load = React.useCallback(async () => {
    if (!routeId) return;
    try {
      setLoading(true);
      setError(null);
      setAgent(await api.agents.agentsControllerGet({ id: routeId }));
    } catch (err) {
      setError(await extractApiErrorMessage(err, t("agents.failedToLoad")));
    } finally {
      setLoading(false);
    }
  }, [routeId, t]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const toggleStatus = async () => {
    if (!agent) return;
    setBusy(true);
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
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!agent) return;
    setBusy(true);
    try {
      await api.agents.agentsControllerRemove({ id: agent.id });
      toast.success(t("agents.deletedToast", { name: agent.name }));
      router.push(nsPath("/settings?tab=agents"));
    } catch (err) {
      toast.error(await extractApiErrorMessage(err, t("agents.actionFailed")));
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <Button variant="ghost" size="sm" className="-ml-3" asChild>
        <Link href={nsPath("/settings?tab=agents")}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          {t("agents.editor.backToAgents")}
        </Link>
      </Button>

      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : error || !agent ? (
        <Alert variant="destructive">
          <AlertDescription>{error ?? t("agents.failedToLoad")}</AlertDescription>
        </Alert>
      ) : (
        <>
          {!agent.aiProviderConfigId &&
            !settings.agentAiProviderConfigId &&
            !settings.aiProviderConfigId && <AiProviderMissingBanner compact />}

          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <Bot className="h-5 w-5 text-primary" />
                <PageHeading record>
                  {agent.name}
                </PageHeading>
                <AgentStatusBadge agent={agent} />
                <Badge variant="outline">
                  {t(`agents.categories.${agent.category}` as never)}
                </Badge>
              </div>
              {agent.description && (
                <p className="text-sm text-muted-foreground">
                  {agent.description}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span>{t("agents.actsFor")}:</span>
                  <ActorChip actorRef={agent.owner.ref} />
                </span>
                <span>· {scopeSummary(agent)}</span>
                <span>· Max {agent.maxRunsPerHour}/hr</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {agent.canEdit && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setTestOpen(true)}
                  >
                    <Play className="mr-1.5 h-3.5 w-3.5" />
                    {t("agents.testButton")}
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <Link href={nsPath(`/settings/agents/${agent.id}/edit`)}>
                      <Pencil className="mr-1.5 h-3.5 w-3.5" />
                      {t("common.edit")}
                    </Link>
                  </Button>
                </>
              )}
              {agent.canControl && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void toggleStatus()}
                  >
                    {agent.status === "ACTIVE" ? (
                      <>
                        <Pause className="mr-1.5 h-3.5 w-3.5" />
                        {t("agents.pause")}
                      </>
                    ) : (
                      <>
                        <Play className="mr-1.5 h-3.5 w-3.5" />
                        {t("agents.resume")}
                      </>
                    )}
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleDelete()}
                  >
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                    {t("common.delete")}
                  </Button>
                </>
              )}
            </div>
          </div>

          {!agent.owner.active && agent.owner.inactiveReason && (
            <Alert variant="destructive">
              <AlertDescription>{agent.owner.inactiveReason}</AlertDescription>
            </Alert>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <Card className="rounded-[6px] border-2">
              <CardHeader>
                <CardTitle className="text-base">
                  {t("agents.editor.steps.triggers")}
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-1.5">
                {agent.eventTypes.map((ev) => (
                  <Badge key={ev} variant="secondary" className="font-normal">
                    {plainEventLabel(ev)}
                  </Badge>
                ))}
              </CardContent>
            </Card>

            <Card className="rounded-[6px] border-2">
              <CardHeader>
                <CardTitle className="text-base">
                  {t("agents.editor.steps.actions")}
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-1.5">
                {agent.toolGroups.map((g) => (
                  <Badge key={g} variant="outline" className="font-mono text-xs">
                    {g}
                  </Badge>
                ))}
                {agent.extraToolNames.map((tool) => (
                  <Badge
                    key={tool}
                    variant="outline"
                    className="font-mono text-xs"
                  >
                    {tool}
                  </Badge>
                ))}
                <Badge variant="secondary" className="text-xs font-normal">
                  flag_for_human_review
                </Badge>
              </CardContent>
            </Card>
          </div>

          <Card className="rounded-[6px] border-2">
            <CardHeader>
              <CardTitle className="text-base">
                {t("agents.editor.steps.instructions")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <pre className="whitespace-pre-wrap rounded-[4px] bg-muted/30 p-3 font-sans text-sm">
                {agent.instructions}
              </pre>
            </CardContent>
          </Card>

          <Card className="rounded-[6px] border-2">
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  {t("agents.detail.recentRunsTitle")}
                </CardTitle>
                <CardDescription>
                  {t("agents.detail.recentRunsDesc")}
                </CardDescription>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link href={nsPath("/settings?tab=activity")}>
                  {t("agents.detail.viewInActivity")}
                </Link>
              </Button>
            </CardHeader>
            <CardContent>
              {agent.recentRuns.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t("agents.detail.noRuns")}
                </p>
              ) : (
                <div className="divide-y rounded-[4px] border">
                  {agent.recentRuns.map((run) => (
                    <div key={run.id} className="space-y-1 p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant={
                              run.status === "COMPLETED"
                                ? "outline"
                                : "destructive"
                            }
                          >
                            {run.status}
                          </Badge>
                          <span className="font-medium">
                            {plainEventLabel(run.eventType.replace(/^test:/, ""))}
                          </span>
                          {run.eventType.startsWith("test:") && (
                            <Badge variant="secondary" className="text-[10px]">
                              Test
                            </Badge>
                          )}
                        </div>
                        <span className="font-mono text-muted-foreground">
                          {formatRelative(run.startedAt)} · {run.durationMs}ms ·{" "}
                          {formatTokens(run.inputTokens + run.outputTokens)} tok ·{" "}
                          {formatCostUsd(run.costUsd)}
                        </span>
                      </div>
                      {run.summary && (
                        <p className="text-muted-foreground">{run.summary}</p>
                      )}
                      {run.error && (
                        <p className="text-destructive">{run.error}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <AgentTestDialog
            agent={agent}
            open={testOpen}
            onOpenChange={(open) => {
              setTestOpen(open);
              if (!open) void load();
            }}
          />
        </>
      )}
    </div>
  );
}
