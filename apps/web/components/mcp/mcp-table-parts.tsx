"use client";

import * as React from "react";
import { ToneBadge } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";

/** Whether a token works: the shared status pill. */
export function TokenStatusBadge({ isActive }: { isActive: boolean }) {
  const { t } = useTranslation();
  return (
    <ToneBadge tone={isActive ? "active" : "idle"} dot>
      {isActive ? t("mcp.active") : t("mcp.revoked")}
    </ToneBadge>
  );
}
