"use client";

import * as React from "react";
import Link from "next/link";
import { api, type AgentDto } from "@workspace/api-client";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Switch,
} from "@workspace/ui/components";
import { Bot, Plus } from "lucide-react";
import { toast } from "sonner";
import { ActorChip } from "@/components/actor-chip";
import { useInstanceSettings } from "@/components/instance-settings-provider";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { AgentStatusBadge, AiProviderMissingBanner } from "./agent-badges";
import { plainEventLabel } from "./agent-helpers";

/**
 * Shown on Asset Governance and Source Governance tabs: displays which
 * automated agents cover this resource, lets the user toggle their own
 * selected-scope agents on/off in 1 click, or jump straight to creating a
 * pre-scoped agent for this asset/source.
 */
export function GovernanceAgentsCard({
  assetId,
  sourceId,
  targetName,
}: {
  assetId?: string;
  sourceId?: string;
  targetName?: string;
}) {
  const { t } = useTranslation();
  const nsPath = useNsPath();
  const canView = useCan("agent.view");
  const canAutomate = useCan("agent.automate");
  const { settings } = useInstanceSettings();
  const aiConfigured = Boolean(
    settings.agentAiProviderConfigId || settings.aiProviderConfigId,
  );

  const [covering, setCovering] = React.useState<AgentDto[]>([]);
  const [mine, setMine] = React.useState<AgentDto[]>([]);
  const [togglingId, setTogglingId] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    if (!canView) return;
    try {
      const [cov, myAgents] = await Promise.all([
        api.agents.agentsControllerList({ assetId, sourceId }),
        canAutomate
          ? api.agents.agentsControllerList({ mine: true })
          : Promise.resolve([]),
      ]);
      setCovering(cov);
      setMine(myAgents);
    } catch {
      // Non-blocking enhancement card
    }
  }, [assetId, sourceId, canView, canAutomate]);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (!canView) return null;

  const myToggleable = mine.filter((a) => a.scopeType === "SELECTED");

  const isDirectlyAttached = (agent: AgentDto) =>
    assetId
      ? agent.scopeAssetIds.includes(assetId)
      : Boolean(sourceId && agent.scopeSourceIds.includes(sourceId));

  const isCoveredViaParentSource = (agent: AgentDto) =>
    Boolean(assetId && sourceId && agent.scopeSourceIds.includes(sourceId));

  const handleToggle = async (agent: AgentDto, enabled: boolean) => {
    setTogglingId(agent.id);
    try {
      await api.agents.agentsControllerUpdateScope({
        id: agent.id,
        updateAgentScopeDto: {
          ...(assetId ? { assetId } : {}),
          ...(sourceId && !assetId ? { sourceId } : {}),
          enabled,
        },
      });
      toast.success(
        enabled
          ? t("agents.governance.attached", { name: agent.name })
          : t("agents.governance.detached", { name: agent.name }),
      );
      await load();
    } catch (err) {
      toast.error(await extractApiErrorMessage(err, t("agents.actionFailed")));
    } finally {
      setTogglingId(null);
    }
  };

  const createQuery = assetId
    ? `?assetId=${encodeURIComponent(assetId)}&template=access-request-reviewer`
    : sourceId
      ? `?sourceId=${encodeURIComponent(sourceId)}&template=access-request-reviewer`
      : "";

  return (
    <Card className="panel-card rounded-[6px]">
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-primary" />
              <CardTitle className="text-base">
                {t("agents.governance.title")}
              </CardTitle>
            </div>
            <CardDescription>
              {t("agents.governance.description", {
                target: targetName ?? (assetId ? "this asset" : "this source"),
              })}
            </CardDescription>
          </div>
          {canAutomate && (
            <Button size="sm" variant="outline" asChild>
              <Link href={nsPath(`/settings/agents/new${createQuery}`)}>
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                {t("agents.governance.createForTarget")}
              </Link>
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {!aiConfigured && <AiProviderMissingBanner compact />}

        {covering.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {t("agents.governance.noneCovering")}
          </p>
        ) : (
          <ul className="divide-y rounded-[4px] border">
            {covering.map((agent) => (
              <li
                key={agent.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={nsPath(`/settings/agents/${agent.id}`)}
                      className="font-medium hover:underline"
                    >
                      {agent.name}
                    </Link>
                    <AgentStatusBadge agent={agent} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                    <ActorChip actorRef={agent.owner.ref} />
                    <span>
                      ·{" "}
                      {agent.eventTypes
                        .slice(0, 2)
                        .map(plainEventLabel)
                        .join(", ")}
                    </span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        {canAutomate && myToggleable.length > 0 && (
          <div className="space-y-2 border-t pt-3">
            <p className="text-xs font-medium text-muted-foreground">
              {t("agents.governance.allowMyAgents")}
            </p>
            <div className="space-y-2">
              {myToggleable.map((agent) => {
                const direct = isDirectlyAttached(agent);
                const inherited = isCoveredViaParentSource(agent);
                if (inherited && !direct && sourceId) {
                  return (
                    <div
                      key={agent.id}
                      className="flex items-center justify-between gap-3 rounded-[4px] border bg-muted/15 px-3 py-2 text-xs"
                    >
                      <span className="font-medium">{agent.name}</span>
                      <Link
                        href={nsPath(`/sources/${sourceId}?tab=governance`)}
                        className="hover:underline"
                      >
                        <Badge variant="outline" className="text-[10px]">
                          {t("agents.governance.viaSource")}
                        </Badge>
                      </Link>
                    </div>
                  );
                }
                return (
                  <label
                    key={agent.id}
                    className="flex items-center justify-between gap-3 rounded-[4px] border bg-muted/15 px-3 py-2 text-xs"
                  >
                    <span className="font-medium">{agent.name}</span>
                    <Switch
                      checked={direct}
                      disabled={togglingId === agent.id}
                      onCheckedChange={(checked) =>
                        void handleToggle(agent, checked)
                      }
                    />
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
