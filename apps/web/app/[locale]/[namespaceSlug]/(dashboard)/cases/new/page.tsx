"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useNsPath } from "@/lib/ns-path";

/** `/cases/new` goes straight to the form, with whatever the link carries. */
export default function NewCasePage() {
  return (
    <React.Suspense>
      <ToNewCaseForm />
    </React.Suspense>
  );
}

function ToNewCaseForm() {
  const router = useRouter();
  const params = useSearchParams().toString();
  const href = useNsPath()(
    `/cases/new/investigation${params ? `?${params}` : ""}`,
  );
  React.useEffect(() => router.replace(href), [router, href]);
  return null;
}
