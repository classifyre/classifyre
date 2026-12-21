"use client";

import { Suspense } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";

// React Flow measures the DOM: the canvas is client-only.
const CreateDataProduct = dynamic(
  () =>
    import("@/components/data-products/create/create-data-product").then(
      (m) => m.CreateDataProduct,
    ),
  { ssr: false },
);

function NewPage() {
  const params = useSearchParams();
  return (
    <CreateDataProduct
      productId={params.get("product")}
      startId={params.get("from")}
    />
  );
}

export default function NewDataProductPage() {
  return (
    <Suspense>
      <NewPage />
    </Suspense>
  );
}
