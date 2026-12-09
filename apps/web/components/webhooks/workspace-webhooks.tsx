"use client";

import * as React from "react";
import Link from "next/link";
import {
  api,
  getActiveNamespaceSlug,
  type TenantWebhookDto,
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
  EmptyState,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@workspace/ui/components";
import { Plus, ShieldAlert, Webhook } from "lucide-react";
import { ColumnHead } from "@/components/column-head";
import {
  successRate,
  WEBHOOK_NEW_PATH,
  WEBHOOKS_PATH,
  WebhookStatusBadge,
  webhookPath,
  workspaceCountLabel,
} from "@/components/webhooks/webhook-parts";
import { DestinationIcon } from "@/components/webhooks/webhook-destinations";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { useLocalePath } from "@/lib/app-path";
import { formatRelative } from "@/lib/date";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { currentPath, withReturnPath } from "@/lib/return-path";

/**
 * A workspace's Settings → Webhooks: the tenant webhooks that send this
 * workspace's events. Webhooks belong to the tenant, so they are made and
 * changed on `/tenant/webhooks`, which the button opens (and returns from).
 */
export function WorkspaceWebhooks() {
  const { t } = useTranslation();
  const localePath = useLocalePath();
  const canManage = useCan("webhook.manage");
  const [webhooks, setWebhooks] = React.useState<TenantWebhookDto[] | null>(
    null,
  );
  const [error, setError] = React.useState<string | null>(null);
  // Every link out carries this page, so "back" on the webhook pages comes
  // here: to this workspace, not to the tenant's list.
  const [here, setHere] = React.useState<string | null>(null);
  React.useEffect(() => setHere(currentPath()), []);
  const link = (path: string) => withReturnPath(localePath(path), here);

  React.useEffect(() => {
    const slug = getActiveNamespaceSlug();
    if (!slug) return;
    let cancelled = false;
    void (async () => {
      try {
        const next = await api.webhooks.tenantWebhooksControllerList({
          workspaceSlug: slug,
        });
        if (!cancelled) setWebhooks(next);
      } catch (loadError) {
        if (!cancelled) {
          setError(
            await extractApiErrorMessage(loadError, t("webhooks.failedToLoad")),
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [t]);

  return (
    <Card className="panel-card rounded-[6px]" data-testid="workspace-webhooks">
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Webhook className="h-4 w-4" />
              <p className="text-xs font-mono uppercase tracking-[0.14em]">
                {t("webhooks.title")}
              </p>
            </div>
            <CardTitle>{t("webhooks.workspaceTitle")}</CardTitle>
            <CardDescription>{t("webhooks.workspaceDesc")}</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <a
                href={link(WEBHOOKS_PATH)}
                data-testid="workspace-webhooks-manage"
              >
                {t("webhooks.openAll")}
              </a>
            </Button>
            {canManage ? (
              <Button size="sm" asChild>
                <a
                  href={link(WEBHOOK_NEW_PATH)}
                  data-testid="workspace-webhooks-create"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t("webhooks.create")}
                </a>
              </Button>
            ) : null}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {error ? (
          <Alert variant="destructive" className="border-destructive/40">
            <ShieldAlert className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : webhooks === null ? (
          <Spinner size="sm" className="min-h-24 justify-center" />
        ) : webhooks.length === 0 ? (
          <EmptyState
            icon={Webhook}
            title={t("webhooks.emptyTitle")}
            description={t("webhooks.workspaceEmpty")}
            className="rounded-[4px] border border-dashed border-border py-8"
          />
        ) : (
          <div className="overflow-x-auto rounded-[4px] border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <ColumnHead>{t("webhooks.columns.webhook")}</ColumnHead>
                  <ColumnHead>{t("webhooks.columns.status")}</ColumnHead>
                  <ColumnHead>{t("webhooks.columns.success")}</ColumnHead>
                  <ColumnHead>{t("webhooks.columns.lastDelivery")}</ColumnHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {webhooks.map((webhook) => {
                  const rate = successRate(webhook.health);
                  return (
                    <TableRow key={webhook.id}>
                      <TableCell>
                        <Link
                          href={link(webhookPath(webhook.id))}
                          className="inline-flex items-center gap-1.5 text-sm font-semibold underline-offset-2 hover:underline"
                        >
                          <DestinationIcon
                            provider={webhook.provider}
                            className="h-3.5 w-3.5"
                          />
                          {webhook.name}
                        </Link>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {webhook.workspaceIds === null
                            ? t("webhooks.allWorkspaces")
                            : workspaceCountLabel(
                                t,
                                webhook.workspaceIds.length,
                              )}
                        </p>
                      </TableCell>
                      <TableCell>
                        <WebhookStatusBadge status={webhook.status} />
                      </TableCell>
                      <TableCell className="text-xs">
                        {rate === null ? "—" : `${rate}%`}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {webhook.health.lastDeliveryAt
                          ? formatRelative(webhook.health.lastDeliveryAt)
                          : t("webhooks.never")}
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
  );
}
