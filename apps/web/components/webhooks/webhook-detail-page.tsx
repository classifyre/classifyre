"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  api,
  type TenantWebhookDto,
  type TenantWebhookOptionsDto,
  type TenantWebhookSecretDto,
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
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Spinner,
} from "@workspace/ui/components";
import { STATUS_TONE } from "@workspace/ui/lib/status-tone";
import { cn } from "@workspace/ui/lib/utils";
import {
  ArrowLeft,
  History,
  Pause,
  Pencil,
  Play,
  RefreshCcw,
  Send,
  ShieldAlert,
  Trash2,
  Webhook,
} from "lucide-react";
import { toast } from "sonner";
import { WebhookDeliveries } from "@/components/webhooks/webhook-deliveries";
import {
  ReplayDialog,
  RotateSecretDialog,
  TestEventDialog,
} from "@/components/webhooks/webhook-dialogs";
import {
  WebhookHealth,
  WebhookScope,
  WebhookSecretCard,
} from "@/components/webhooks/webhook-overview";
import {
  useEventSummary,
  WEBHOOKS_PATH,
  WebhookStatusBadge,
  webhookEditPath,
} from "@/components/webhooks/webhook-parts";
import {
  DestinationLine,
  WebhookDestinationCard,
} from "@/components/webhooks/webhook-destinations";
import { SecretReveal } from "@/components/webhooks/webhook-secret";
import { useWebhookBack } from "@/components/webhooks/use-webhook-back";
import { useTranslation } from "@/hooks/use-translation";
import { useLocalePath } from "@/lib/app-path";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { useRouteId } from "@/lib/use-route-id";

/** The event types a webhook takes, its categories spelled out. */
function expand(
  selectors: string[],
  options: TenantWebhookOptionsDto | null,
): string[] {
  if (!options) return selectors.filter((s) => !s.endsWith(".*"));
  const types = selectors.flatMap((selector) =>
    selector.endsWith(".*")
      ? options.eventTypes
          .filter((event) => `${event.category}.*` === selector)
          .map((event) => event.type)
      : [selector],
  );
  return [...new Set(types)];
}

/** `/tenant/webhooks/<id>`: one webhook, its health, secret and delivery log. */
export function WebhookDetailPage() {
  const { t } = useTranslation();
  const id = useRouteId();
  const router = useRouter();
  const localePath = useLocalePath();
  const [webhook, setWebhook] = React.useState<TenantWebhookDto | null>(null);
  const [options, setOptions] = React.useState<TenantWebhookOptionsDto | null>(
    null,
  );
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [dialog, setDialog] = React.useState<
    "delete" | "rotate" | "test" | "replay" | null
  >(null);
  const [secret, setSecret] = React.useState<TenantWebhookSecretDto | null>(
    null,
  );
  const [refreshKey, setRefreshKey] = React.useState(0);
  const summary = useEventSummary(options?.categories ?? []);
  const back = useWebhookBack(options?.workspaces, {
    href: localePath(WEBHOOKS_PATH),
    label: t("webhooks.title"),
  });

  React.useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void (async () => {
      try {
        const [next, nextOptions] = await Promise.all([
          api.webhooks.tenantWebhooksControllerGet({ id }),
          api.webhooks.tenantWebhooksControllerOptions(),
        ]);
        if (cancelled) return;
        setWebhook(next);
        setOptions(nextOptions);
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
  }, [id, t]);

  const types = React.useMemo(
    () => (webhook ? expand(webhook.eventTypes, options) : []),
    [webhook, options],
  );

  const run = async <T,>(
    action: () => Promise<T>,
    done: (value: T) => void | Promise<void>,
  ) => {
    setBusy(true);
    try {
      await done(await action());
    } catch (actionError) {
      toast.error(
        await extractApiErrorMessage(actionError, t("webhooks.actionFailed")),
      );
    } finally {
      setBusy(false);
    }
  };

  const backLink = (
    <Button variant="ghost" size="sm" asChild className="-ml-2">
      <a href={back.href} data-testid="webhook-back">
        <ArrowLeft className="h-4 w-4" /> {back.label}
      </a>
    </Button>
  );

  if (error) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-8">
        {backLink}
        <Alert variant="destructive" className="border-destructive/40">
          <ShieldAlert className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      </div>
    );
  }
  if (!webhook) {
    return (
      <Spinner
        size="sm"
        label={t("webhooks.loading")}
        className="min-h-64 justify-center text-sm text-muted-foreground"
      />
    );
  }

  return (
    <div
      className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-8"
      data-testid="webhook-detail-page"
    >
      {backLink}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Webhook className="mt-1 h-6 w-6" />
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-serif text-3xl font-black uppercase tracking-[0.06em]">
                {webhook.name}
              </h1>
              <WebhookStatusBadge status={webhook.status} />
            </div>
            <DestinationLine
              kind={webhook.kind}
              url={webhook.url}
              className="text-xs text-muted-foreground"
            />
            {webhook.description ? (
              <p className="text-sm text-muted-foreground">
                {webhook.description}
              </p>
            ) : null}
          </div>
        </div>
        {webhook.canManage ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link
                href={back.link(localePath(webhookEditPath(webhook.id)))}
                data-testid="webhook-edit"
              >
                <Pencil className="h-3.5 w-3.5" />
                {t("webhooks.edit")}
              </Link>
            </Button>
            {webhook.status === "active" ? (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() =>
                  void run(
                    () =>
                      api.webhooks.tenantWebhooksControllerPause({
                        id: webhook.id,
                      }),
                    (next) => {
                      setWebhook(next);
                      toast.success(t("webhooks.paused"));
                    },
                  )
                }
                data-testid="webhook-pause"
              >
                <Pause className="h-3.5 w-3.5" />
                {t("webhooks.pause")}
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() =>
                  void run(
                    () =>
                      api.webhooks.tenantWebhooksControllerResume({
                        id: webhook.id,
                      }),
                    (next) => {
                      setWebhook(next);
                      toast.success(t("webhooks.resumed"));
                    },
                  )
                }
                data-testid="webhook-resume"
              >
                <Play className="h-3.5 w-3.5" />
                {webhook.status === "disabled"
                  ? t("webhooks.reenable")
                  : t("webhooks.resume")}
              </Button>
            )}
            <Button
              size="sm"
              disabled={busy || webhook.status !== "active"}
              title={
                webhook.status !== "active"
                  ? t("webhooks.test.needsActive")
                  : undefined
              }
              onClick={() => setDialog("test")}
              data-testid="webhook-test"
            >
              <Send className="h-3.5 w-3.5" />
              {t("webhooks.test.action")}
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label={t("webhooks.delete")}
              title={t("webhooks.delete")}
              disabled={busy}
              onClick={() => setDialog("delete")}
              data-testid="webhook-delete"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : null}
      </div>

      {webhook.status === "disabled" ? (
        <Alert
          variant="destructive"
          className="border-destructive/40"
          data-testid="webhook-disabled"
        >
          <ShieldAlert className="h-4 w-4" />
          <AlertDescription className="space-y-1">
            <p className="font-semibold">{t("webhooks.disabledTitle")}</p>
            <p className="text-xs">
              {webhook.disabledReason ?? t("webhooks.disabledNoReason")}
            </p>
            <p className="text-xs">{t("webhooks.disabledHint")}</p>
          </AlertDescription>
        </Alert>
      ) : webhook.status === "paused" ? (
        <Alert className={cn("border-2", STATUS_TONE.progress)}>
          <Pause className="h-4 w-4" />
          <AlertDescription className="text-xs">
            {t("webhooks.pausedHint")}
          </AlertDescription>
        </Alert>
      ) : null}

      <WebhookHealth webhook={webhook} />

      <div className="grid gap-6 lg:grid-cols-2">
        <WebhookScope webhook={webhook} summary={summary(webhook.eventTypes)} />
        {webhook.kind === "custom" ? (
          <WebhookSecretCard
            webhook={webhook}
            busy={busy}
            onReveal={() =>
              void run(
                () =>
                  api.webhooks.tenantWebhooksControllerRevealSecret({
                    id: webhook.id,
                  }),
                setSecret,
              )
            }
            onRotate={() => setDialog("rotate")}
          />
        ) : (
          <WebhookDestinationCard webhook={webhook} />
        )}
      </div>

      {secret ? (
        <SecretReveal
          title={t("webhooks.secret.revealedTitle", { name: webhook.name })}
          secret={secret.secret}
          previousSecret={secret.previousSecret}
          onDismiss={() => setSecret(null)}
        />
      ) : null}

      <Card className="panel-card rounded-[6px]">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4" />
                <CardTitle>{t("webhooks.log.title")}</CardTitle>
              </div>
              <CardDescription>{t("webhooks.log.desc")}</CardDescription>
            </div>
            {webhook.canManage ? (
              <Button
                variant="outline"
                size="sm"
                disabled={webhook.status !== "active"}
                title={
                  webhook.status !== "active"
                    ? t("webhooks.replay.needsActive")
                    : undefined
                }
                onClick={() => setDialog("replay")}
                data-testid="webhook-replay"
              >
                <RefreshCcw className="h-3.5 w-3.5" />
                {t("webhooks.replay.action")}
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          <WebhookDeliveries
            webhookId={webhook.id}
            eventTypes={types}
            canManage={webhook.canManage}
            refreshKey={refreshKey}
          />
        </CardContent>
      </Card>

      <RotateSecretDialog
        webhook={webhook}
        open={dialog === "rotate"}
        onOpenChange={(open) => setDialog(open ? "rotate" : null)}
        onRotated={async (next) => {
          setSecret(next);
          setWebhook(
            await api.webhooks.tenantWebhooksControllerGet({ id: webhook.id }),
          );
        }}
      />
      <TestEventDialog
        webhook={webhook}
        eventTypes={types}
        open={dialog === "test"}
        onOpenChange={(open) => setDialog(open ? "test" : null)}
        // The worker sends within a moment; then show the result.
        onSent={() =>
          window.setTimeout(() => setRefreshKey((key) => key + 1), 1500)
        }
      />
      <ReplayDialog
        webhook={webhook}
        open={dialog === "replay"}
        onOpenChange={(open) => setDialog(open ? "replay" : null)}
        onQueued={() => setRefreshKey((key) => key + 1)}
      />

      <AlertDialog
        open={dialog === "delete"}
        onOpenChange={(open) => setDialog(open ? "delete" : null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("webhooks.deleteTitle", { name: webhook.name })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("webhooks.deleteDesc")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("webhooks.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                void run(
                  () =>
                    api.webhooks.tenantWebhooksControllerRemove({
                      id: webhook.id,
                    }),
                  () => {
                    toast.success(t("webhooks.deleted"));
                    router.push(
                      back.workspaceSlug
                        ? back.href
                        : back.link(localePath(WEBHOOKS_PATH)),
                    );
                  },
                )
              }
              data-testid="webhook-delete-confirm"
            >
              {t("webhooks.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
