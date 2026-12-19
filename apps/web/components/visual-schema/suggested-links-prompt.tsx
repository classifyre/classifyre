"use client";

import * as React from "react";
import { GitCompareArrows, Link2 } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { useTranslation } from "@/hooks/use-translation";
import type { SuggestedLink } from "./lib/find-links";

/**
 * Asks whether tables that look connected should be linked. After a "no" only
 * a badge stays, so the links are not forgotten: it opens the Relations tab,
 * where each can still be added.
 */
export function SuggestedLinksPrompt({
  open,
  total,
  nameOf,
  onAccept,
  onDismiss,
  onReview,
}: {
  /** Links nobody has answered yet. */
  open: SuggestedLink[];
  /** Every possible link that is not drawn, turned down or not. */
  total: number;
  nameOf: (tableId: string) => string;
  onAccept: () => void;
  onDismiss: () => void;
  onReview: () => void;
}) {
  const { t } = useTranslation();
  if (total === 0) return null;
  if (open.length === 0) {
    return (
      <button
        type="button"
        onClick={onReview}
        className="flex cursor-pointer items-center gap-1.5 rounded-[4px] border-2 border-dashed border-border bg-card px-2.5 py-1 font-mono text-[11px] font-semibold hover:bg-muted"
        data-testid="schema-links-badge"
      >
        <GitCompareArrows className="size-3.5" aria-hidden />
        {t("visualSchema.suggested.badge", { count: total })}
      </button>
    );
  }
  const first = open[0]!;
  return (
    <div
      role="status"
      className="flex w-72 max-w-full flex-col gap-2 rounded-[6px] border-2 border-border bg-card p-3"
      data-testid="schema-links-prompt"
    >
      <div className="flex items-start gap-2">
        <Link2 className="mt-0.5 size-4 shrink-0" aria-hidden />
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-semibold">
            {t("visualSchema.suggested.title")}
          </p>
          <p className="break-words font-mono text-[11px] text-muted-foreground">
            {nameOf(first.left.tableId)}.{first.left.column} ={" "}
            {nameOf(first.right.tableId)}.{first.right.column}
            {open.length > 1 &&
              ` ${t("visualSchema.suggested.more", { count: open.length - 1 })}`}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button
          type="button"
          size="sm"
          className="h-7 text-xs"
          onClick={onAccept}
          data-testid="schema-links-accept"
        >
          {open.length === 1
            ? t("visualSchema.suggested.accept")
            : t("visualSchema.suggested.acceptAll", { count: open.length })}
        </Button>
        {open.length > 1 && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            onClick={onReview}
          >
            {t("visualSchema.suggested.review")}
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-7 text-xs"
          onClick={onDismiss}
          data-testid="schema-links-dismiss"
        >
          {t("visualSchema.suggested.dismiss")}
        </Button>
      </div>
    </div>
  );
}
