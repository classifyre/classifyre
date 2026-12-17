"use client";

import * as React from "react";
import { TooltipProvider } from "@workspace/ui/components";
import { DataProductBuilder } from "@/components/data-products/builder/data-product-builder";
import { NamespaceProvider } from "@/components/namespace-provider";

export function DataProductBuilderHarness() {
  return (
    <NamespaceProvider slug="shop">
      <TooltipProvider>
        <div style={{ width: 1280, height: 720, padding: 16 }}>
          <DataProductBuilder id="dp-1" portId="port-1" />
        </div>
      </TooltipProvider>
    </NamespaceProvider>
  );
}
