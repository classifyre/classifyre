"use client";

import * as React from "react";
import type {
  TenantWebhookCategoryDto,
  TenantWebhookDeliveryDtoStatusEnum,
  TenantWebhookDtoStatusEnum,
  TenantWebhookHealthDto,
} from "@workspace/api-client";
import { ToneBadge } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";

export const WEBHOOKS_PATH = "/tenant/webhooks/";
export const WEBHOOKS_DOCS_HREF = "/docs/webhooks/";

/** Where a webhook is made. */
export const WEBHOOK_NEW_PATH = `${WEBHOOKS_PATH}new/`;

/** The page of one webhook. */
export function webhookPath(id: string): string {
  return `${WEBHOOKS_PATH}${encodeURIComponent(id)}/`;
}

/** Where one webhook is changed. */
export function webhookEditPath(id: string): string {
  return `${webhookPath(id)}edit/`;
}

/** Whether a webhook sends: the shared status pill. */
type Translate = ReturnType<typeof useTranslation>["t"];

/** "1 workspace" / "3 workspaces". */
export function workspaceCountLabel(t: Translate, count: number): string {
  return count === 1
    ? t("webhooks.workspaceCountOne")
    : t("webhooks.workspaceCount", { count });
}

export function WebhookStatusBadge({
  status,
}: {
  status: TenantWebhookDtoStatusEnum;
}) {
  const { t } = useTranslation();
  const tone =
    status === "active" ? "active" : status === "paused" ? "idle" : "error";
  return (
    <ToneBadge tone={tone} dot data-testid="webhook-status">
      {t(`webhooks.status.${status}`)}
    </ToneBadge>
  );
}

/** Where one delivery stands. */
export function DeliveryStatusBadge({
  status,
}: {
  status: TenantWebhookDeliveryDtoStatusEnum;
}) {
  const { t } = useTranslation();
  const tone =
    status === "succeeded"
      ? "done"
      : status === "sending"
        ? "active"
        : status === "pending"
          ? "progress"
          : "error";
  return (
    <ToneBadge tone={tone} dot>
      {t(`webhooks.deliveryStatus.${status}`)}
    </ToneBadge>
  );
}

/** Percent of deliveries that succeeded over 7 days, or null without any. */
export function successRate(health: TenantWebhookHealthDto): number | null {
  const total = health.succeeded7d + health.failed7d;
  return total === 0 ? null : Math.round((health.succeeded7d / total) * 100);
}

/** "All cases events, scan.failed" — what a webhook takes, in a line. */
export function useEventSummary(
  categories: TenantWebhookCategoryDto[],
): (selectors: string[]) => string {
  const { t } = useTranslation();
  return React.useCallback(
    (selectors: string[]) =>
      selectors
        .map((selector) => {
          if (!selector.endsWith(".*")) return selector;
          const category = categories.find((c) => `${c.id}.*` === selector);
          return t("webhooks.allOfCategory", {
            category: category?.title ?? selector.slice(0, -2),
          });
        })
        .join(", "),
    [categories, t],
  );
}
