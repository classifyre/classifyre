"use client";

import * as React from "react";
import { useStore } from "zustand";
import type { QueryCatalog } from "@/lib/data-query";
import { createQuerySchemaStore } from "@/components/data-query/query-schema-store";
import { useQuerySchemaAdapter } from "@/components/data-query/use-query-schema-adapter";
import { VisualSchemaWorkspace } from "@/components/visual-schema/visual-schema-workspace";

/** Deals and regions, with one column two tables share. */
const CATALOG: QueryCatalog = {
  canQueryAll: true,
  limits: { maxRows: 1000, timeoutSeconds: 60, exportMaxRows: 10000 },
  sources: [
    {
      id: "s-shop",
      name: "Shop",
      type: "POSTGRESQL",
      sqlName: "shop",
      queryable: true,
      tables: [
        {
          assetId: "a-deals",
          sourceId: "s-shop",
          name: "deals",
          schema: "crm",
          table: "deals",
          sqlName: "shop.crm.deals",
          queryable: true,
          canQuery: true,
          rowCount: 267,
          columns: [
            { name: "deal_id", type: "BIGINT", isPrimaryKey: true, nullable: false },
            { name: "region", type: "VARCHAR", nullable: true },
            { name: "stage", type: "VARCHAR", nullable: true },
            { name: "amount_eur", type: "NUMERIC", nullable: true },
          ],
        },
      ],
    },
  ],
  relations: [],
};

export function ResultTableHarness({
  mode = "promise",
  fillWithAi = false,
}: {
  mode?: "promise" | "sketch";
  fillWithAi?: boolean;
}) {
  const [store] = React.useState(() =>
    createQuerySchemaStore({ initialCatalog: CATALOG, prune: false }),
  );
  const [asked, setAsked] = React.useState(0);
  const sql = useStore(store, (s) => s.sql);
  const adapter = useQuerySchemaAdapter(store, CATALOG, {
    result: {
      mode,
      fillWithAi: fillWithAi ? () => setAsked((n) => n + 1) : undefined,
    },
  });
  return (
    <div style={{ width: 1400, height: 800, position: "relative" }}>
      <VisualSchemaWorkspace adapter={adapter} />
      <output data-testid="harness-sql" className="sr-only">
        {sql}
      </output>
      <output data-testid="harness-asked-ai" className="sr-only">
        {asked}
      </output>
    </div>
  );
}
