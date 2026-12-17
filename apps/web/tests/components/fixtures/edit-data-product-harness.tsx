"use client";

import * as React from "react";
import { TooltipProvider } from "@workspace/ui/components";
import { EditDataProduct } from "@/components/data-products/editor/edit-data-product";
import { NamespaceProvider } from "@/components/namespace-provider";

export function EditDataProductHarness() {
  return (
    <NamespaceProvider slug="shop">
      <TooltipProvider>
        <div style={{ width: 1280, padding: 16 }}>
          <EditDataProduct id="dp-1" portId="port-1" />
        </div>
      </TooltipProvider>
    </NamespaceProvider>
  );
}
