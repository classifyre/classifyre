"use client";

import * as React from "react";
import { TableHead, ToneBadge } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";

/** A column title in the MCP token tables: small caps, like the other dense tables. */
export function ColumnHead({ children }: { children?: React.ReactNode }) {
  return (
    <TableHead>
      <span className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
        {children}
      </span>
    </TableHead>
  );
}

/** Whether a token works: the shared status pill. */
export function TokenStatusBadge({ isActive }: { isActive: boolean }) {
  const { t } = useTranslation();
  return (
    <ToneBadge tone={isActive ? "active" : "idle"} dot>
      {isActive ? t("mcp.active") : t("mcp.revoked")}
    </ToneBadge>
  );
}
