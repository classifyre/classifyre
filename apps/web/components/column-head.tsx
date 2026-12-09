"use client";

import * as React from "react";
import { TableHead } from "@workspace/ui/components";

/** A column title in the dense admin tables (MCP tokens, webhooks): small caps. */
export function ColumnHead({ children }: { children?: React.ReactNode }) {
  return (
    <TableHead>
      <span className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
        {children}
      </span>
    </TableHead>
  );
}
