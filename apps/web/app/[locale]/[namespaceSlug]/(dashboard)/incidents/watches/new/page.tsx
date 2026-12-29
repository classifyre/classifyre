"use client";

import { Suspense } from "react";
import { InquiryForm } from "@/components/inquiry-form";

export default function NewInquiryPage() {
  // The form reads ?caseId= / ?returnTo= (useSearchParams needs a boundary).
  return (
    <Suspense>
      <InquiryForm mode="create" />
    </Suspense>
  );
}
