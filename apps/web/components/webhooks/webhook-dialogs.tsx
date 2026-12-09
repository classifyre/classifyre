"use client";

import * as React from "react";
import {
  api,
  type TenantWebhookDto,
  type TenantWebhookSecretDto,
} from "@workspace/api-client";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { useTranslation } from "@/hooks/use-translation";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";

const GRACE_HOURS = [0, 1, 24, 72, 168] as const;

/** Runs one API call with a busy flag; a failure is a toast. */
function useAction() {
  const [busy, setBusy] = React.useState(false);
  const run = React.useCallback(
    async <T,>(
      action: () => Promise<T>,
      failed: string,
      done: (value: T) => void | Promise<void>,
    ) => {
      setBusy(true);
      try {
        await done(await action());
      } catch (error) {
        toast.error(await extractApiErrorMessage(error, failed));
      } finally {
        setBusy(false);
      }
    },
    [],
  );
  return { busy, run };
}

/** A new signing secret; the old one keeps signing for the grace chosen. */
export function RotateSecretDialog({
  webhook,
  open,
  onOpenChange,
  onRotated,
}: {
  webhook: TenantWebhookDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRotated: (secret: TenantWebhookSecretDto) => void | Promise<void>;
}) {
  const { t } = useTranslation();
  const { busy, run } = useAction();
  const [grace, setGrace] = React.useState("24");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("webhooks.secret.rotateTitle")}</DialogTitle>
          <DialogDescription>
            {t("webhooks.secret.rotateDesc")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label>{t("webhooks.secret.grace")}</Label>
          <Select value={grace} onValueChange={setGrace}>
            <SelectTrigger className="rounded-[4px] border-2">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {GRACE_HOURS.map((hours) => (
                <SelectItem key={hours} value={String(hours)}>
                  {hours === 0
                    ? t("webhooks.secret.graceNone")
                    : t("webhooks.secret.graceHours", { count: hours })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("webhooks.cancel")}
          </Button>
          <Button
            disabled={busy}
            onClick={() =>
              void run(
                () =>
                  api.webhooks.tenantWebhooksControllerRotateSecret({
                    id: webhook.id,
                    rotateTenantWebhookSecretDto: { graceHours: Number(grace) },
                  }),
                t("webhooks.actionFailed"),
                async (secret) => {
                  onOpenChange(false);
                  await onRotated(secret);
                  toast.success(t("webhooks.secret.rotated"));
                },
              )
            }
            data-testid="webhook-rotate-confirm"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            {t("webhooks.secret.rotate")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** An example of one event type, from one covered workspace, marked a test. */
export function TestEventDialog({
  webhook,
  eventTypes,
  open,
  onOpenChange,
  onSent,
}: {
  webhook: TenantWebhookDto;
  /** The event types the webhook takes, categories spelled out. */
  eventTypes: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSent: () => void;
}) {
  const { t } = useTranslation();
  const { busy, run } = useAction();
  const [type, setType] = React.useState("");
  const [workspace, setWorkspace] = React.useState("");
  React.useEffect(() => {
    if (!open) return;
    setType(eventTypes[0] ?? "");
    setWorkspace(webhook.workspaces[0]?.id ?? "");
  }, [open, eventTypes, webhook.workspaces]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("webhooks.test.title")}</DialogTitle>
          <DialogDescription>{t("webhooks.test.desc")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>{t("webhooks.log.eventType")}</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger className="rounded-[4px] border-2">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {eventTypes.map((eventType) => (
                  <SelectItem key={eventType} value={eventType}>
                    <span className="font-mono">{eventType}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{t("webhooks.log.workspace")}</Label>
            <Select value={workspace} onValueChange={setWorkspace}>
              <SelectTrigger className="rounded-[4px] border-2">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {webhook.workspaces.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("webhooks.cancel")}
          </Button>
          <Button
            disabled={busy || !type || !workspace}
            onClick={() =>
              void run(
                () =>
                  api.webhooks.tenantWebhooksControllerTest({
                    id: webhook.id,
                    sendTenantWebhookTestDto: {
                      eventType: type,
                      workspaceId: workspace,
                    },
                  }),
                t("webhooks.actionFailed"),
                () => {
                  onOpenChange(false);
                  toast.success(t("webhooks.test.sent"));
                  onSent();
                },
              )
            }
            data-testid="webhook-test-send"
          >
            <Send className="h-3.5 w-3.5" />
            {t("webhooks.test.send")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** `datetime-local` value for a moment, in the browser's time zone. */
function localInputValue(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

/** Resend, once each, what did not arrive since a moment. */
export function ReplayDialog({
  webhook,
  open,
  onOpenChange,
  onQueued,
}: {
  webhook: TenantWebhookDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onQueued: () => void;
}) {
  const { t } = useTranslation();
  const { busy, run } = useAction();
  const [since, setSince] = React.useState("");
  React.useEffect(() => {
    if (!open) return;
    const day = new Date(Date.now() - 24 * 3_600_000);
    day.setSeconds(0, 0);
    setSince(localInputValue(day));
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("webhooks.replay.title")}</DialogTitle>
          <DialogDescription>{t("webhooks.replay.desc")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="webhook-replay-since">
            {t("webhooks.replay.since")}
          </Label>
          <Input
            id="webhook-replay-since"
            type="datetime-local"
            value={since}
            onChange={(event) => setSince(event.target.value)}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("webhooks.cancel")}
          </Button>
          <Button
            disabled={busy || !since}
            onClick={() =>
              void run(
                () =>
                  api.webhooks.tenantWebhooksControllerReplay({
                    id: webhook.id,
                    replayTenantWebhookDto: {
                      since: new Date(since).toISOString(),
                    },
                  }),
                t("webhooks.actionFailed"),
                (result) => {
                  onOpenChange(false);
                  toast.success(
                    t("webhooks.replay.queued", { count: result.queued }),
                  );
                  onQueued();
                },
              )
            }
            data-testid="webhook-replay-confirm"
          >
            {t("webhooks.replay.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
