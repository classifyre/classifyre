"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { editPath } from "@/lib/data-product-paths";
import { useNsPath } from "@/lib/ns-path";
import { useRouteId } from "@/lib/use-route-id";

/** The builder is the edit page now; links to it from mails still work. */
function ToEditPage() {
  const id = useRouteId();
  const port = useSearchParams().get("port");
  const router = useRouter();
  const href = useNsPath();
  useEffect(() => {
    if (id) router.replace(href(editPath({ id }, port ? { id: port } : undefined)));
  }, [id, port, router, href]);
  return null;
}

export default function DataProductBuildPage() {
  return (
    <Suspense>
      <ToEditPage />
    </Suspense>
  );
}
