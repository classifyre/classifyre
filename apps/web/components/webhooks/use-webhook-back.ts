"use client";

import * as React from "react";
import { useReturnTarget } from "@/hooks/use-return-target";
import { useTranslation } from "@/hooks/use-translation";
import { withReturnPath } from "@/lib/return-path";

/**
 * "Back" on the webhook pages, which are outside any workspace: to the page
 * the person came from (`?from=`), named after its workspace when it is one,
 * else to `fallback` (the page above this one). `link` keeps that origin on
 * the way through the webhook pages, so back from a webhook opened in a
 * workspace's settings still goes to that workspace.
 */
export function useWebhookBack(
  workspaces: { slug: string; name: string }[] | undefined,
  fallback: { href: string; label: string },
): {
  href: string;
  label: string;
  /** The workspace the person came from, if they came from one. */
  workspaceSlug: string | null;
  link: (href: string) => string;
} {
  const { t } = useTranslation();
  const target = useReturnTarget();
  const link = React.useCallback(
    (href: string) => (target.from ? withReturnPath(href, target.from) : href),
    [target.from],
  );
  if (!target.from) {
    return { ...fallback, workspaceSlug: null, link };
  }
  const slug = target.workspaceSlug;
  const label = slug
    ? t("webhooks.backTo", {
        name: workspaces?.find((w) => w.slug === slug)?.name ?? slug,
      })
    : target.from === "/"
      ? t("access.allWorkspaces")
      : t("webhooks.back");
  return { href: target.from, label, workspaceSlug: slug, link };
}
