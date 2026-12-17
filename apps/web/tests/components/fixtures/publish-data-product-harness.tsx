"use client";

import * as React from "react";
import { NamespaceProvider } from "@/components/namespace-provider";
import { PublishDataProductSheet } from "@/components/data-products/publish-data-product-sheet";

export function PublishDataProductHarness({
  sql = "SELECT id, email, amount FROM shop.public.orders",
}: {
  sql?: string;
}) {
  const [published, setPublished] = React.useState<string | null>(null);
  return (
    <NamespaceProvider slug="default">
      <div className="p-4">
        {published && (
          <div data-testid="published-sql-name">{published}</div>
        )}
        <PublishDataProductSheet
          open
          onOpenChange={() => undefined}
          sql={sql}
          onPublished={(_product, port) => setPublished(port?.sqlName ?? null)}
        />
      </div>
    </NamespaceProvider>
  );
}
