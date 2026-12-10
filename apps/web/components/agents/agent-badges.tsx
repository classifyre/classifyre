"use client";

import * as React from "react";
import Link from "next/link";
import type { AgentDto } from "@workspace/api-client";
import { Badge, Button } from "@workspace/ui/components";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Shield,
  Sparkles,
  Wrench,
} from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";

export const AGENT_CATEGORY_ICONS: Record<string, typeof Bot> = {
  GOVERNANCE: Shield,
  OPERATIONS: Wrench,
  SECURITY: AlertTriangle,
  CUSTOM: Sparkles,
};

export function AgentStatusBadge({ agent }: { agent: Pick<AgentDto, "status" | "owner"> }) {
  const { t } = useTranslation();

  if (!agent.owner.active) {
    return (
      <Badge variant="destructive" className="text-[11px]">
        {t("agents.status.ownerBlocked")}
      </Badge>
    );
  }
  if (agent.status === "ACTIVE") {
    return (
      <Badge className="border-accent/50 bg-accent/20 text-[11px] text-accent-ink dark:bg-accent/15 dark:text-accent">
        {t("agents.status.active")}
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="text-[11px]">
      {t("agents.status.paused")}
    </Badge>
  );
}

/**
 * High-contrast notice shown wherever automated agents require an AI provider
 * that has not been configured yet. Uses Classifyre's dark/accent surface
 * rather than atypical orange warning banners.
 */
export function AiProviderMissingBanner({
  compact = false,
}: {
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const nsPath = useNsPath();

  return (
    <div
      className={
        compact
          ? "flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-accent/35 bg-foreground px-3.5 py-2.5 text-accent dark:bg-muted/40 dark:text-foreground"
          : "flex flex-wrap items-center justify-between gap-4 rounded-[6px] border border-accent/35 bg-foreground px-4 py-3.5 text-accent dark:bg-muted/40 dark:text-foreground"
      }
      data-testid="ai-provider-missing-banner"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-medium leading-snug">
            {t("agents.aiProviderMissing.title")}
          </p>
          <p className="text-xs text-accent/80 dark:text-muted-foreground">
            {t("agents.aiProviderMissing.description")}
          </p>
        </div>
      </div>
      <Button
        size="sm"
        className="shrink-0 bg-accent text-accent-foreground hover:bg-accent/90"
        asChild
      >
        <Link href={nsPath("/settings?tab=ai")}>
          {t("agents.aiProviderMissing.action")}
          <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
        </Link>
      </Button>
    </div>
  );
}
