"use client";

import * as React from "react";
import {
  api,
  type TenantWebhookDeliveryDetailDto,
  type TenantWebhookDeliveryDto,
  type TenantWebhookDeliveryDtoStatusEnum,
} from "@workspace/api-client";
import {
  Button,
  EmptyState,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@workspace/ui/components";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  History,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { ColumnHead } from "@/components/column-head";
import { DeliveryStatusBadge } from "@/components/webhooks/webhook-parts";
import { useTranslation } from "@/hooks/use-translation";
import { copyText } from "@workspace/ui/lib/copy-text";
import { formatDate, formatRelative } from "@/lib/date";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";

const STATUSES: TenantWebhookDeliveryDtoStatusEnum[] = [
  "succeeded",
  "pending",
  "sending",
  "failed",
  "gave_up",
];
const PAGE = 50;

/**
 * A webhook's delivery log: every event sent or still to send, newest first.
 * A row opens to the body and every try with what the endpoint answered;
 * people who manage the webhook can send a delivery again.
 */
export function WebhookDeliveries({
  webhookId,
  eventTypes,
  canManage,
  refreshKey,
}: {
  webhookId: string;
  /** The event types this webhook takes, for the filter. */
  eventTypes: string[];
  canManage: boolean;
  /** Changes when the page sent something (a test, a replay): load again. */
  refreshKey: number;
}) {
  const { t } = useTranslation();
  const [deliveries, setDeliveries] = React.useState<
    TenantWebhookDeliveryDto[]
  >([]);
  const [cursor, setCursor] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [status, setStatus] = React.useState("ALL");
  const [eventType, setEventType] = React.useState("ALL");
  const [open, setOpen] = React.useState<string | null>(null);
  const [details, setDetails] = React.useState<
    Record<string, TenantWebhookDeliveryDetailDto>
  >({});
  const [resending, setResending] = React.useState<string | null>(null);

  const load = React.useCallback(
    async (before?: string) => {
      setLoading(true);
      try {
        const page = await api.webhooks.tenantWebhooksControllerDeliveries({
          id: webhookId,
          status:
            status === "ALL"
              ? undefined
              : (status as TenantWebhookDeliveryDtoStatusEnum),
          eventType: eventType === "ALL" ? undefined : eventType,
          before,
          limit: String(PAGE),
        });
        setDeliveries((current) =>
          before ? [...current, ...page.deliveries] : page.deliveries,
        );
        setCursor(page.nextCursor ?? null);
      } catch (error) {
        toast.error(
          await extractApiErrorMessage(error, t("webhooks.log.failedToLoad")),
        );
      } finally {
        setLoading(false);
      }
    },
    [webhookId, status, eventType, t],
  );

  React.useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const expand = async (id: string) => {
    if (open === id) {
      setOpen(null);
      return;
    }
    setOpen(id);
    try {
      const detail = await api.webhooks.tenantWebhooksControllerDelivery({
        id: webhookId,
        deliveryId: id,
      });
      setDetails((current) => ({ ...current, [id]: detail }));
    } catch (error) {
      toast.error(
        await extractApiErrorMessage(error, t("webhooks.log.failedToLoad")),
      );
    }
  };

  const resend = async (delivery: TenantWebhookDeliveryDto) => {
    setResending(delivery.id);
    try {
      const next = await api.webhooks.tenantWebhooksControllerResend({
        id: webhookId,
        deliveryId: delivery.id,
      });
      setDeliveries((current) => [next, ...current]);
      toast.success(t("webhooks.log.resent"));
    } catch (error) {
      toast.error(
        await extractApiErrorMessage(error, t("webhooks.log.resendFailed")),
      );
    } finally {
      setResending(null);
    }
  };

  const types = React.useMemo(
    () => [...new Set(eventTypes)].sort(),
    [eventTypes],
  );

  return (
    <div className="space-y-3" data-testid="webhook-deliveries">
      <div className="flex flex-wrap items-center gap-2 rounded-[4px] border-2 border-border bg-muted/20 p-2">
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="h-8 w-44 rounded-[4px] border-2 text-xs">
            <SelectValue placeholder={t("webhooks.log.status")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">{t("webhooks.log.allStatuses")}</SelectItem>
            {STATUSES.map((value) => (
              <SelectItem key={value} value={value}>
                {t(`webhooks.deliveryStatus.${value}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={eventType} onValueChange={setEventType}>
          <SelectTrigger className="h-8 w-56 rounded-[4px] border-2 text-xs">
            <SelectValue placeholder={t("webhooks.log.eventType")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">{t("webhooks.log.allEvents")}</SelectItem>
            {types.map((value) => (
              <SelectItem key={value} value={value}>
                <span className="font-mono">{value}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="sm"
          className="ml-auto h-8"
          onClick={() => void load()}
          disabled={loading}
        >
          <RefreshCw
            className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"}
          />
          {t("webhooks.log.refresh")}
        </Button>
      </div>

      {deliveries.length === 0 && !loading ? (
        <EmptyState
          icon={History}
          title={t("webhooks.log.emptyTitle")}
          description={t("webhooks.log.empty")}
          className="rounded-[4px] border border-dashed border-border py-8"
        />
      ) : (
        <div className="overflow-x-auto rounded-[4px] border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <ColumnHead />
                <ColumnHead>{t("webhooks.log.when")}</ColumnHead>
                <ColumnHead>{t("webhooks.log.event")}</ColumnHead>
                <ColumnHead>{t("webhooks.log.workspace")}</ColumnHead>
                <ColumnHead>{t("webhooks.log.status")}</ColumnHead>
                <ColumnHead>{t("webhooks.log.tries")}</ColumnHead>
                <ColumnHead>{t("webhooks.log.answer")}</ColumnHead>
                <ColumnHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {deliveries.map((delivery) => {
                const isOpen = open === delivery.id;
                const detail = details[delivery.id];
                return (
                  <React.Fragment key={delivery.id}>
                    <TableRow
                      data-testid="webhook-delivery-row"
                      data-event-type={delivery.eventType}
                    >
                      <TableCell className="w-8">
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          aria-label={t("webhooks.log.details")}
                          onClick={() => void expand(delivery.id)}
                        >
                          {isOpen ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </TableCell>
                      <TableCell
                        className="whitespace-nowrap text-xs text-muted-foreground"
                        title={formatDate(delivery.createdAt)}
                      >
                        {formatRelative(delivery.createdAt)}
                      </TableCell>
                      <TableCell className="font-mono text-[11px]">
                        {delivery.eventType}
                        {delivery.manual ? (
                          <span className="ml-2 text-muted-foreground">
                            {delivery.eventId
                              ? t("webhooks.log.resend")
                              : t("webhooks.log.test")}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-xs">
                        {delivery.workspaceSlug ?? "—"}
                      </TableCell>
                      <TableCell>
                        <DeliveryStatusBadge status={delivery.status} />
                        {delivery.status === "pending" &&
                        delivery.attempts > 0 ? (
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            {t("webhooks.log.nextTry", {
                              when: formatRelative(delivery.nextAttemptAt),
                            })}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-xs">
                        {delivery.attempts}
                      </TableCell>
                      <TableCell
                        className="max-w-[16rem] truncate text-xs"
                        title={delivery.lastError ?? ""}
                      >
                        {delivery.lastStatus
                          ? `HTTP ${delivery.lastStatus}`
                          : (delivery.lastError ?? "—")}
                      </TableCell>
                      <TableCell>
                        {canManage &&
                        (delivery.status === "failed" ||
                          delivery.status === "gave_up" ||
                          delivery.status === "succeeded") ? (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7"
                            disabled={resending === delivery.id}
                            onClick={() => void resend(delivery)}
                            data-testid="webhook-delivery-resend"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            {t("webhooks.log.resendAction")}
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                    {isOpen ? (
                      <TableRow>
                        <TableCell colSpan={8} className="bg-muted/20">
                          {detail ? (
                            <DeliveryDetail detail={detail} />
                          ) : (
                            <Spinner size="sm" className="py-4" />
                          )}
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </React.Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {cursor ? (
        <div className="flex justify-center">
          <Button
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => void load(cursor)}
          >
            {t("webhooks.log.more")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function DeliveryDetail({
  detail,
}: {
  detail: TenantWebhookDeliveryDetailDto;
}) {
  const { t } = useTranslation();
  // The body as it was sent: receivers care about the exact JSON.
  const body = JSON.stringify(detail.payload, null, 2);
  const copyBody = async () => {
    if (await copyText(body)) toast.success(t("webhooks.log.bodyCopied"));
    else toast.error(t("webhooks.secret.copyFailed"));
  };
  return (
    <div className="grid gap-4 py-2 lg:grid-cols-2">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            {t("webhooks.log.body")}
          </p>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t("webhooks.log.copyBody")}
            title={t("webhooks.log.copyBody")}
            onClick={() => void copyBody()}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
        </div>
        <pre
          className="max-h-96 overflow-auto rounded-[4px] border border-border bg-background p-3 font-mono text-[11px]"
          data-testid="webhook-delivery-body"
        >
          {body}
        </pre>
      </div>
      <div className="space-y-2">
        <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          {t("webhooks.log.tryLog")}
        </p>
        {detail.attemptLog.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {t("webhooks.log.noTries")}
          </p>
        ) : (
          detail.attemptLog.map((attempt) => (
            <details
              key={attempt.attempt}
              className="rounded-[4px] border border-border bg-background p-2 text-xs"
              open={attempt.attempt === detail.attemptLog.length}
            >
              <summary className="cursor-pointer font-mono">
                #{attempt.attempt} · {formatDate(attempt.startedAt)} ·{" "}
                {attempt.responseStatus
                  ? `HTTP ${attempt.responseStatus}`
                  : (attempt.error ?? "—")}
                {attempt.durationMs !== null && attempt.durationMs !== undefined
                  ? ` · ${attempt.durationMs} ms`
                  : ""}
              </summary>
              <div className="mt-2 space-y-2">
                <p className="break-all font-mono text-[11px] text-muted-foreground">
                  POST {attempt.url}
                </p>
                {attempt.error ? (
                  <p className="text-destructive">{attempt.error}</p>
                ) : null}
                <HeaderBlock
                  label={t("webhooks.log.requestHeaders")}
                  headers={attempt.requestHeaders}
                />
                {attempt.responseHeaders ? (
                  <HeaderBlock
                    label={t("webhooks.log.responseHeaders")}
                    headers={attempt.responseHeaders}
                  />
                ) : null}
                {attempt.responseBody ? (
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                      {t("webhooks.log.responseBody")}
                    </p>
                    <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px]">
                      {attempt.responseBody}
                    </pre>
                  </div>
                ) : null}
              </div>
            </details>
          ))
        )}
      </div>
    </div>
  );
}

function HeaderBlock({ label, headers }: { label: string; headers: object }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </p>
      <pre className="overflow-auto whitespace-pre-wrap break-all font-mono text-[11px]">
        {Object.entries(headers as Record<string, unknown>)
          .map(([name, value]) => `${name}: ${String(value)}`)
          .join("\n")}
      </pre>
    </div>
  );
}
