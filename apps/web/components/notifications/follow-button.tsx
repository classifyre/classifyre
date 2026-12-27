"use client";

import * as React from "react";
import { Bell, BellOff, BellRing } from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type FollowableType,
  type NotificationFollowStateDto,
} from "@workspace/api-client";
import { Button } from "@workspace/ui/components";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { nextFollowLevel } from "@/lib/notification-follow";

/**
 * The bell of a Data Product, asset, source or workflow: whether its reader is
 * told about it, and one click to change that. Whoever has a part in it is
 * told from the start, and can mute it.
 */
export function FollowButton({
  type,
  id,
  name,
}: {
  type: FollowableType;
  id: string;
  name: string;
}) {
  const { t } = useTranslation();
  const canNotify = useCan("notification.view");
  const [state, setState] = React.useState<NotificationFollowStateDto | null>(
    null,
  );
  const [busy, setBusy] = React.useState(false);

  /** The record on screen: an answer about the one before it comes too late. */
  const shown = React.useRef("");

  React.useEffect(() => {
    shown.current = `${type}/${id}`;
    if (!canNotify) return;
    let active = true;
    setState(null);
    api.notifications.notificationsControllerGetFollow({ type, id }).then(
      (next) => active && setState(next),
      // The page works without it.
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [canNotify, type, id]);

  if (!state) return null;

  const muted = state.level === "mute";
  const look = state.receiving ? "following" : muted ? "muted" : "follow";
  const Icon = { following: BellRing, muted: BellOff, follow: Bell }[look];
  const hint = state.receiving
    ? t("notifications.follow.followingHint", {
        reason: t(`notifications.reasons.${state.reason ?? "follower"}`),
      })
    : muted
      ? t("notifications.follow.mutedHint")
      : t("notifications.follow.followHint", { name });

  const toggle = async () => {
    setBusy(true);
    try {
      const next = await api.notifications.notificationsControllerSetFollow({
        type,
        id,
        updateNotificationFollowDto: { level: nextFollowLevel(state) },
      });
      if (shown.current === `${type}/${id}`) setState(next);
    } catch (error) {
      toast.error(
        await extractApiErrorMessage(error, t("notifications.follow.failed")),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      aria-pressed={state.receiving}
      title={hint}
      aria-description={hint}
      disabled={busy}
      onClick={() => void toggle()}
      data-testid="follow-button"
      data-state={look}
    >
      <Icon className="size-4" aria-hidden />
      {t(`notifications.follow.${look}`)}
    </Button>
  );
}
