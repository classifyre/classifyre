"use client";

import { Suspense } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useRouteId } from "@/lib/use-route-id";

// React Flow measures the DOM: the canvas is client-only.
const EditDataProduct = dynamic(
  () =>
    import("@/components/data-products/editor/edit-data-product").then(
      (m) => m.EditDataProduct,
    ),
  { ssr: false },
);

function EditPage() {
  const id = useRouteId();
  const port = useSearchParams().get("port");
  return id ? <EditDataProduct id={id} portId={port} /> : null;
}

export default function EditDataProductPage() {
  return (
    <Suspense>
      <EditPage />
    </Suspense>
  );
}
