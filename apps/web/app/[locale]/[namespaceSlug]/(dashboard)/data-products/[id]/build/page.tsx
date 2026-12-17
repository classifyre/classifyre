"use client";

import { Suspense } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useRouteId } from "@/lib/use-route-id";

// React Flow measures the DOM: the canvas is client-only.
const DataProductBuilder = dynamic(
  () =>
    import("@/components/data-products/builder/data-product-builder").then(
      (m) => m.DataProductBuilder,
    ),
  { ssr: false },
);

function BuildPage() {
  const id = useRouteId();
  const port = useSearchParams().get("port");
  return id ? <DataProductBuilder id={id} portId={port} /> : null;
}

export default function DataProductBuildPage() {
  return (
    <Suspense>
      <BuildPage />
    </Suspense>
  );
}
