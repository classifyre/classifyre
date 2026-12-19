"use client";

import { useMemo } from "react";
import { AuditEventList, type AuditFilter } from "@/components/audit-history";

/** Reads of a table are filed under it, reads through a port under the port. */
export function assetResources(assetId: string): string[] {
  return [`asset:${assetId}`, `output_port:${assetId}`];
}

/** Who read, shared or changed a table: its part of the activity log. */
export function AssetActivity({
  assetIds,
  since,
  until,
}: {
  assetIds: readonly string[];
  since?: Date | string | null;
  until?: Date | string | null;
}) {
  const key = assetIds.join();
  const from = since ? new Date(since).toISOString() : undefined;
  const to = until ? new Date(until).toISOString() : undefined;
  const filter = useMemo<AuditFilter>(
    () => ({
      resource: key.split(",").flatMap(assetResources),
      since: from,
      until: to,
    }),
    [key, from, to],
  );
  return (
    <div data-testid="asset-activity">
      <AuditEventList filter={filter} />
    </div>
  );
}
