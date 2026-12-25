"use client";

import * as React from "react";
import Link from "next/link";
import {
  api,
  type TenantWebhookDto,
  type TenantWebhookOptionsDto,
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
import { ArrowLeft, BookOpen, Plus, ShieldAlert, Webhook } from "lucide-react";
import { ColumnHead } from "@/components/column-head";
import {
  successRate,
  useEventSummary,
  WEBHOOK_NEW_PATH,
  WEBHOOKS_DOCS_HREF,
  WebhookStatusBadge,
  webhookPath,
  workspaceCountLabel,
} from "@/components/webhooks/webhook-parts";
import { useWebhookBack } from "@/components/webhooks/use-webhook-back";
import { DestinationLine } from "@/components/webhooks/webhook-destinations";
import { useTenant } from "@/hooks/use-tenant";
import { useTranslation } from "@/hooks/use-translation";
import { useLocalePath } from "@/lib/app-path";
import { formatRelative } from "@/lib/date";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { PageHeading } from "@/components/page-title";

/**
 * `/tenant/webhooks`: the tenant's webhooks the person can see, and making
 * new ones. Opened from the account menu and from a workspace's settings.
 */
export function TenantWebhooksPage() {
  const { t } = useTranslation();
  const tenant = useTenant();
  const localePath = useLocalePath();
  const [options, setOptions] = React.useState<TenantWebhookOptionsDto | null>(
    null,
  );
  const [webhooks, setWebhooks] = React.useState<TenantWebhookDto[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const summary = useEventSummary(options?.categories ?? []);
  const back = useWebhookBack(options?.workspaces, {
    href: "/",
    label: t("access.allWorkspaces"),
  });

  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [nextOptions, nextWebhooks] = await Promise.all([
          api.webhooks.tenantWebhooksControllerOptions(),
          api.webhooks.tenantWebhooksControllerList(),
        ]);
        if (cancelled) return;
        setOptions(nextOptions);
        setWebhooks(nextWebhooks);
      } catch (loadError) {
        if (!cancelled) {
          setError(
            await extractApiErrorMessage(loadError, t("webhooks.failedToLoad")),
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [t]);

  const workspacesLabel = (webhook: TenantWebhookDto) => {
    if (webhook.workspaceIds === null) return t("webhooks.allWorkspaces");
    const names = webhook.workspaces.map((w) => w.name);
    return names.length > 0 && names.length <= 3
      ? names.join(", ")
      : workspaceCountLabel(t, webhook.workspaceIds.length);
  };

  return (
    <div
      className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-8"
      data-testid="tenant-webhooks-page"
    >
      <Button variant="ghost" size="sm" asChild className="-ml-2">
        <a href={back.href} data-testid="webhook-back">
          <ArrowLeft className="h-4 w-4" /> {back.label}
        </a>
      </Button>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Webhook className="h-6 w-6" />
          <div>
            <PageHeading>
              {t("webhooks.title")}
            </PageHeading>
            {tenant ? (
              <p className="text-sm text-muted-foreground">
                {t("account.tenant", { name: tenant.name })}
              </p>
            ) : null}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <a href={WEBHOOKS_DOCS_HREF}>
              <BookOpen className="h-3.5 w-3.5" />
              {t("webhooks.docs")}
            </a>
          </Button>
          {options?.canCreate ? (
            <Button size="sm" asChild>
              <Link
                href={back.link(localePath(WEBHOOK_NEW_PATH))}
                data-testid="webhook-create"
              >
                <Plus className="h-3.5 w-3.5" />
                {t("webhooks.create")}
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      <Card className="panel-card rounded-[6px]">
        <CardHeader>
          <CardTitle>{t("webhooks.listTitle")}</CardTitle>
          <CardDescription>{t("webhooks.listDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Spinner
              size="sm"
              label={t("webhooks.loading")}
              className="min-h-32 justify-center text-sm text-muted-foreground"
            />
          ) : error ? (
            <Alert variant="destructive" className="border-destructive/40">
              <ShieldAlert className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : webhooks.length === 0 ? (
            <EmptyState
              icon={Webhook}
              title={t("webhooks.emptyTitle")}
              description={
                options?.canCreate
                  ? t("webhooks.empty")
                  : t("webhooks.emptyNoRight")
              }
              className="rounded-[4px] border border-dashed border-border py-8"
            />
          ) : (
            <div className="overflow-x-auto rounded-[4px] border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <ColumnHead>{t("webhooks.columns.webhook")}</ColumnHead>
                    <ColumnHead>{t("webhooks.columns.workspaces")}</ColumnHead>
                    <ColumnHead>{t("webhooks.columns.events")}</ColumnHead>
                    <ColumnHead>{t("webhooks.columns.status")}</ColumnHead>
                    <ColumnHead>{t("webhooks.columns.success")}</ColumnHead>
                    <ColumnHead>
                      {t("webhooks.columns.lastDelivery")}
                    </ColumnHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {webhooks.map((webhook) => {
                    const rate = successRate(webhook.health);
                    return (
                      <TableRow
                        key={webhook.id}
                        data-testid="webhook-row"
                        data-webhook-name={webhook.name}
                      >
                        <TableCell className="max-w-[18rem]">
                          <Link
                            href={back.link(
                              localePath(webhookPath(webhook.id)),
                            )}
                            title={webhook.name}
                            className="block truncate text-sm font-semibold underline-offset-2 hover:underline"
                          >
                            {webhook.name}
                          </Link>
                          <DestinationLine
                            webhook={webhook}
                            className="text-[11px] text-muted-foreground"
                          />
                        </TableCell>
                        <TableCell className="text-xs">
                          {workspacesLabel(webhook)}
                        </TableCell>
                        <TableCell
                          className="max-w-[16rem] truncate text-xs"
                          title={summary(webhook.eventTypes)}
                        >
                          {summary(webhook.eventTypes)}
                        </TableCell>
                        <TableCell>
                          <WebhookStatusBadge status={webhook.status} />
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs">
                          {rate === null ? "—" : `${rate}%`}
                          {webhook.health.pending > 0 ? (
                            <span className="ml-2 text-muted-foreground">
                              {t("webhooks.pendingCount", {
                                count: webhook.health.pending,
                              })}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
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
    </div>
  );
}
