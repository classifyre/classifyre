"use client";

import * as React from "react";
import { TooltipProvider } from "@workspace/ui/components";
import { CreateDataProduct } from "@/components/data-products/create/create-data-product";
import { DataProductDetail } from "@/components/data-products/data-product-detail";
import { MetricEditorPage } from "@/components/data-products/metrics/metric-editor-page";
import { DataProductStorefront } from "@/components/data-products/data-product-storefront";
import { ConsentRequestList } from "@/components/data-products/input-consent";
import { NamespaceProvider } from "@/components/namespace-provider";
import type { DataProductConsentRequestDto } from "@/lib/data-products";

function Page({ children }: { children: React.ReactNode }) {
  return (
    <NamespaceProvider slug="shop">
      <TooltipProvider>
        <div style={{ width: 1240, padding: 16 }}>{children}</div>
      </TooltipProvider>
    </NamespaceProvider>
  );
}

export function CreateDataProductHarness({
  productId,
  sql,
}: {
  productId?: string;
  /** Handed over from Query data. */
  sql?: string;
}) {
  const [startId] = React.useState(() => {
    if (!sql) return null;
    window.sessionStorage.setItem(
      "classifyre:data-product-start:ct",
      JSON.stringify({ sql }),
    );
    return "ct";
  });
  return (
    <Page>
      <CreateDataProduct productId={productId} startId={startId} />
    </Page>
  );
}

export function DataProductDetailHarness() {
  return (
    <Page>
      <DataProductDetail id="dp-1" />
    </Page>
  );
}

export function MetricEditorHarness({
  metricId = null,
}: {
  metricId?: string | null;
}) {
  return (
    <Page>
      <MetricEditorPage productId="dp-1" metricId={metricId} />
    </Page>
  );
}

export function DataProductStorefrontHarness() {
  return (
    <Page>
      <DataProductStorefront />
    </Page>
  );
}

export function ConsentRequestListHarness({
  requests,
}: {
  requests: DataProductConsentRequestDto[];
}) {
  return (
    <Page>
      <ConsentRequestList requests={requests} onDecided={() => undefined} />
    </Page>
  );
}
