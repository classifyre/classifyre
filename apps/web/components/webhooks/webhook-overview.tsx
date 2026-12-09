"use client";

import * as React from "react";
import type { TenantWebhookDto } from "@workspace/api-client";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  StatsCard,
} from "@workspace/ui/components";
import { Eye, KeyRound, RefreshCcw } from "lucide-react";
import { ActorChip } from "@/components/actor-chip";
import { successRate } from "@/components/webhooks/webhook-parts";
import { useTranslation } from "@/hooks/use-translation";
import { formatDate, formatRelative } from "@/lib/date";

/** How a webhook is doing: success over 7 days and 24 hours, backlog, failures. */
export function WebhookHealth({ webhook }: { webhook: TenantWebhookDto }) {
  const { t } = useTranslation();
  const health = webhook.health;
  const rate = successRate(health);
  return (
    <div
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
      data-testid="webhook-health"
    >
      <StatsCard
        title={t("webhooks.health.success7d")}
        value={rate === null ? "—" : `${rate}%`}
        description={t("webhooks.health.counts", {
          ok: health.succeeded7d,
          failed: health.failed7d,
        })}
      />
      <StatsCard
        title={t("webhooks.health.last24h")}
        value={`${health.succeeded24h} / ${health.succeeded24h + health.failed24h}`}
        description={t("webhooks.health.failed", { count: health.failed24h })}
      />
      <StatsCard
        title={t("webhooks.health.pending")}
        value={health.pending}
        description={
          health.lastDeliveryAt
            ? t("webhooks.health.lastDelivery", {
                when: formatRelative(health.lastDeliveryAt),
              })
            : t("webhooks.never")
        }
      />
      <StatsCard
        title={t("webhooks.health.failingSince")}
        value={
          webhook.failingSince ? formatRelative(webhook.failingSince) : "—"
        }
        description={t("webhooks.health.consecutive", {
          count: webhook.consecutiveFailures,
        })}
      />
    </div>
  );
}

/** What a webhook sends: from which workspaces, which events, made by whom. */
export function WebhookScope({
  webhook,
  summary,
}: {
  webhook: TenantWebhookDto;
  summary: string;
}) {
  const { t } = useTranslation();
  const label = (text: string) => (
    <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
      {text}
    </p>
  );
  return (
    <Card className="panel-card rounded-[6px]">
      <CardHeader>
        <CardTitle>{t("webhooks.sends")}</CardTitle>
        <CardDescription>{summary}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div>
          {label(t("webhooks.columns.workspaces"))}
          <div className="mt-1 flex flex-wrap gap-1.5">
            {webhook.workspaceIds === null ? (
              <Badge variant="outline">{t("webhooks.allWorkspaces")}</Badge>
            ) : (
              webhook.workspaces.map((workspace) => (
                <Badge key={workspace.id} variant="outline">
                  {workspace.name}
                </Badge>
              ))
            )}
          </div>
        </div>
        <div>
          {label(t("webhooks.columns.events"))}
          <div className="mt-1 flex flex-wrap gap-1.5">
            {webhook.eventTypes.map((selector) => (
              <Badge
                key={selector}
                variant="outline"
                className="font-mono text-[11px]"
              >
                {selector}
              </Badge>
            ))}
          </div>
        </div>
        <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
          {t("webhooks.createdByLabel")}
          <ActorChip actorRef={webhook.createdBy} />
          {" · "}
          {formatDate(webhook.createdAt)}
          {" · "}
          {t("webhooks.payloadVersion", { version: webhook.payloadVersion })}
        </p>
      </CardContent>
    </Card>
  );
}

/** The signing secret, as far as the person may see it. */
export function WebhookSecretCard({
  webhook,
  busy,
  onReveal,
  onRotate,
}: {
  webhook: TenantWebhookDto;
  busy: boolean;
  onReveal: () => void;
  onRotate: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Card className="panel-card rounded-[6px]" data-testid="webhook-secret">
      <CardHeader>
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4" />
          <CardTitle>{t("webhooks.secret.title")}</CardTitle>
        </div>
        <CardDescription>{t("webhooks.secret.desc")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <code className="block rounded-[4px] border border-border bg-muted/20 px-2 py-1 font-mono text-xs">
          {webhook.secretPreview}
        </code>
        {webhook.previousSecretExpiresAt ? (
          <p className="text-xs text-muted-foreground">
            {t("webhooks.secret.rotating", {
              when: formatDate(webhook.previousSecretExpiresAt),
            })}
          </p>
        ) : null}
        {webhook.canManage ? (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={onReveal}
              data-testid="webhook-reveal-secret"
            >
              <Eye className="h-3.5 w-3.5" />
              {t("webhooks.secret.reveal")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={onRotate}
              data-testid="webhook-rotate"
            >
              <RefreshCcw className="h-3.5 w-3.5" />
              {t("webhooks.secret.rotate")}
            </Button>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {t("webhooks.secret.manageOnly")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
